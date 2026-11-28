import Employee from '#models/employee'
import SupportPlanStep from '#models/support_plan_step'
import type User from '#models/user'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { ADVISOR_HOME_LIMITS } from '#shared/constants/advisor_home'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { EMPLOYEES_STATUS, type EmployeeStatus } from '#shared/constants/employee'
import { isConseillerDashboardRole } from '#shared/helpers/roles'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type {
  AccompanimentProgress,
  AdvisorHomeProps,
  AdvisorHomeStats,
  SidebarEmployees,
  UpcomingAppointment,
} from '#shared/types/advisor_home/advisor_home'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

type Scoped = Pick<User, 'id' | 'role' | 'organizationId'>

interface EmployeeStatsRow {
  total: number
  total_active: number
  pending_onboarding: number
}

interface StepStatsRow {
  upcoming_count: number
  completed_this_month: number
}

interface AccompanimentRow {
  id: number
  name: string
  email: string
  status: EmployeeStatus
  onboarded: boolean
  target_role: string | null
  total_steps: number
  completed_steps: number
  next_step_id: number | null
  next_step_title: string | null
  next_step_scheduled_at: Date | null
}

interface UpcomingRow {
  id: number
  employee_id: number
  employee_name: string
  title: string | null
  scheduled_at: Date
  location_or_link: string | null
}

interface SidebarRow {
  id: number
  name: string
  onboarded: boolean
  total: number
}

const iso = (date: Date) => DateTime.fromJSDate(date).toISO()!

/**
 * Accueil et barre latérale de l'espace conseiller (#176).
 *
 * Tout est calculé en SQL et borné (`ADVISOR_HOME_LIMITS`) : l'accueil ne
 * charge plus toutes les fiches du cabinet et leurs étapes pour compter en
 * mémoire — quatre requêtes, quel que soit le nombre de candidats.
 */
export class AdvisorHomeService {
  /**
   * Fiches suivies : un conseiller voit les siennes, un admin ou un expert le
   * périmètre de son équipe (`teamEmployeeScope`). Fiches supprimées exclues.
   */
  private scopedEmployees(user: Scoped) {
    const query = Employee.query().whereNull('deletedAt')
    return user.role === USERS_ROLES.ADVISOR
      ? query.where('advisorId', user.id)
      : query.where(teamEmployeeScope(user))
  }

  public async home(user: Scoped): Promise<AdvisorHomeProps> {
    const now = DateTime.now()
    const [employeeStats, stepStats, accompaniments, upcomingAppointments] = await Promise.all([
      this.employeeStats(user),
      this.stepStats(user, now),
      this.accompaniments(user, now),
      this.upcomingAppointments(user, now),
    ])

    const stats: AdvisorHomeStats = {
      totalActive: employeeStats.total_active,
      pendingOnboarding: employeeStats.pending_onboarding,
      upcomingCount: stepStats.upcoming_count,
      completedStepsThisMonth: stepStats.completed_this_month,
    }
    return {
      stats,
      accompaniments,
      accompanimentsTotal: employeeStats.total,
      upcomingAppointments,
    }
  }

  private async employeeStats(user: Scoped): Promise<EmployeeStatsRow> {
    const [row] = await this.scopedEmployees(user)
      .pojo<EmployeeStatsRow>()
      .select(
        db.raw('count(*)::int AS total'),
        db.raw('count(*) FILTER (WHERE status = ?)::int AS total_active', [
          EMPLOYEES_STATUS.ACTIVE,
        ]),
        db.raw('count(*) FILTER (WHERE NOT onboarded)::int AS pending_onboarding')
      )
    return row
  }

  private async stepStats(user: Scoped, now: DateTime): Promise<StepStatsRow> {
    const [row] = await SupportPlanStep.query()
      .pojo<StepStatsRow>()
      .whereIn('employeeId', this.scopedEmployees(user).select('id'))
      .select(
        db.raw('count(*) FILTER (WHERE status = ? AND scheduled_at > ?)::int AS upcoming_count', [
          APPOINTMENTS_STATUSES.SCHEDULED,
          now.toJSDate(),
        ]),
        db.raw(
          'count(*) FILTER (WHERE completed AND updated_at >= ?)::int AS completed_this_month',
          [now.startOf('month').toJSDate()]
        )
      )
    return row
  }

  /**
   * Fiches de « Vue des accompagnements » : actives d'abord, puis par nom.
   * Progression et prochain rendez-vous en sous-requêtes (index
   * `support_plan_steps (employee_id, scheduled_at)`).
   */
  private async accompaniments(user: Scoped, now: DateTime): Promise<AccompanimentProgress[]> {
    const rows = await this.scopedEmployees(user)
      .pojo<AccompanimentRow>()
      .select('employees.id', 'name', 'email', 'employees.status', 'onboarded', 'target_role')
      .select(
        db.raw(
          '(SELECT count(*) FROM support_plan_steps s WHERE s.employee_id = employees.id)::int AS total_steps'
        ),
        db.raw(
          '(SELECT count(*) FROM support_plan_steps s WHERE s.employee_id = employees.id AND s.completed)::int AS completed_steps'
        ),
        db.raw('next_step.id AS next_step_id'),
        db.raw('next_step.title AS next_step_title'),
        db.raw('next_step.scheduled_at AS next_step_scheduled_at')
      )
      .joinRaw(
        `LEFT JOIN LATERAL (
           SELECT s.id, s.title, s.scheduled_at FROM support_plan_steps s
           WHERE s.employee_id = employees.id AND s.status = ? AND s.scheduled_at > ?
           ORDER BY s.scheduled_at ASC LIMIT 1
         ) next_step ON true`,
        [APPOINTMENTS_STATUSES.SCHEDULED, now.toJSDate()]
      )
      .orderByRaw('(employees.status = ?) DESC', [EMPLOYEES_STATUS.ACTIVE])
      .orderBy('name', 'asc')
      .orderBy('employees.id', 'asc')
      .limit(ADVISOR_HOME_LIMITS.ACCOMPANIMENTS)

    return rows.map((row) => ({
      employeeId: row.id,
      name: row.name,
      email: row.email,
      status: row.status,
      onboarded: row.onboarded,
      targetRole: row.target_role,
      completedSteps: row.completed_steps,
      totalSteps: row.total_steps,
      progressPercent:
        row.total_steps > 0 ? Math.round((row.completed_steps / row.total_steps) * 100) : 0,
      nextAppointment:
        row.next_step_id !== null && row.next_step_scheduled_at
          ? {
              stepId: row.next_step_id,
              title: row.next_step_title,
              scheduledAt: iso(row.next_step_scheduled_at),
            }
          : null,
    }))
  }

  private async upcomingAppointments(user: Scoped, now: DateTime): Promise<UpcomingAppointment[]> {
    const rows = await SupportPlanStep.query()
      .pojo<UpcomingRow>()
      .join('employees', 'employees.id', 'support_plan_steps.employee_id')
      .whereIn('support_plan_steps.employee_id', this.scopedEmployees(user).select('id'))
      .where('support_plan_steps.status', APPOINTMENTS_STATUSES.SCHEDULED)
      .where('support_plan_steps.scheduled_at', '>', now.toJSDate())
      .select(
        'support_plan_steps.id',
        'support_plan_steps.employee_id',
        'employees.name as employee_name',
        'support_plan_steps.title',
        'support_plan_steps.scheduled_at',
        'support_plan_steps.location_or_link'
      )
      .orderBy('support_plan_steps.scheduled_at', 'asc')
      .orderBy('support_plan_steps.id', 'asc')
      .limit(ADVISOR_HOME_LIMITS.UPCOMING_APPOINTMENTS)

    return rows.map((row) => ({
      stepId: row.id,
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      title: row.title,
      scheduledAt: iso(row.scheduled_at),
      locationOrLink: row.location_or_link,
    }))
  }

  /**
   * Barre latérale de l'espace conseiller (ex-prop partagée `employees`) : les
   * candidats suivis (conseiller, expert) ou ceux du cabinet hors particuliers
   * B2C (admin). Trois colonnes, bornée, total par fonction de fenêtre — une
   * seule requête. `null` hors espace conseiller (candidat, super admin).
   */
  public async sidebarFor(user: Scoped): Promise<SidebarEmployees | null> {
    if (!isConseillerDashboardRole(user.role)) return null

    const query = Employee.query()
      .pojo<SidebarRow>()
      .where('organizationId', user.organizationId)
      .whereNull('deletedAt')
    if (user.role === USERS_ROLES.ADMIN) {
      query.whereNot('accountType', ACCOUNT_TYPES.B2C)
    } else {
      query.where('advisorId', user.id)
    }

    const rows = await query
      .select('id', 'name', 'onboarded', db.raw('count(*) OVER ()::int AS total'))
      .orderBy('name', 'asc')
      .orderBy('id', 'asc')
      .limit(ADVISOR_HOME_LIMITS.SIDEBAR_EMPLOYEES)

    return {
      items: rows.map(({ id, name, onboarded }) => ({ id, name, onboarded })),
      total: rows[0]?.total ?? 0,
    }
  }
}
