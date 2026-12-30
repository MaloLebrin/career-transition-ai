import { redactEmployeePayload, redactExerciseResult } from '#mappers/results_access_mapper'
import Employee from '#models/employee'
import { mapNoteForTeam } from '#mappers/note_mapper'
import { EmployeesService } from '#services/employees_service'
import { ExerciseAccessService } from '#services/exercise_access_service'
import { ExerciseResultsService } from '#services/exercise_results_service'
import { NotesService } from '#services/notes_service'
import { EXERCISE_LOCK_REASONS } from '#shared/constants/b2c'
import {
  EXERCICE_RESULTS_TYPES,
  EXERCISE_LIST,
  exerciceResultStatusValues,
  exerciceResultTypesValues,
  type ExerciceResultType,
} from '#shared/constants/exercises'
import { isB2cAccount, orderExercisesForB2c } from '#shared/helpers/b2c_access'
import { canAccessExercise } from '#shared/helpers/exercise_access'
import { candidateExerciseResultPath, getExerciseTitle } from '#shared/helpers/exercises'
import type { ExerciseAccess } from '#shared/types/exercise/access'
import EmployeeTransformer, { employeeToObject } from '#transformers/employee_transformer'
import { saveExerciseDraftValidator } from '#validators/exercise/exercise_draft_validator'
import { saveExerciseResultValidator } from '#validators/exercise/exercise_result_save_validator'
import { targetActionsValidator } from '#validators/exercise/target_actions_validator'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import type User from '#models/user'
import { inject } from '@adonisjs/core'
import { errors, type HttpContext } from '@adonisjs/core/http'

/** L'analyse IA n'est annoncée que si elle est vraiment lancée (#221). */
function savedExerciseFlash(type: string, { analysisQueued }: { analysisQueued: boolean }) {
  const saved = `Exercice « ${getExerciseTitle(type)} » enregistré.`
  return analysisQueued ? `${saved} L'analyse IA se prépare en arrière-plan.` : saved
}

/** Map exercise type (slug) to dedicated Inertia page. Unknown type falls back to dashboard/Exercise. */
const EXERCISE_TYPE_TO_PAGE: Record<string, string> = {
  [EXERCICE_RESULTS_TYPES.MOTIVATION]: 'dashboard/shared/exercises/Motivation',
  [EXERCICE_RESULTS_TYPES.VALUES]: 'dashboard/shared/exercises/Values',
  [EXERCICE_RESULTS_TYPES.LIFE_CURVE]: 'dashboard/shared/exercises/LifeCurve',
  [EXERCICE_RESULTS_TYPES.PERSONALITY]: 'dashboard/shared/exercises/Personality',
  [EXERCICE_RESULTS_TYPES.TARGETING]: 'dashboard/shared/exercises/Targeting',
  [EXERCICE_RESULTS_TYPES.DISC]: 'dashboard/shared/exercises/DISC',
  [EXERCICE_RESULTS_TYPES.SKILL_MAPPING]: 'dashboard/shared/exercises/SkillMapping',
  [EXERCICE_RESULTS_TYPES.CIRCLE_OF_CONTROL]: 'dashboard/shared/exercises/CircleOfControl',
}

/** Messages affichés quand l'exercice demandé n'est pas accessible (#100). */
export const EXERCISE_LOCKED_MESSAGES = {
  [EXERCISE_LOCK_REASONS.PLAN]:
    'Cette étape est verrouillée. Contactez votre conseiller pour la débloquer.',
  [EXERCISE_LOCK_REASONS.PAYMENT]:
    'Cet exercice fait partie du forfait. Débloquez vos résultats pour y accéder.',
} as const

function isExerciseType(value: string): value is ExerciceResultType {
  return (exerciceResultTypesValues as string[]).includes(value)
}

/** Types dont l'outil reprend un brouillon ou un résultat (ceux qui ont une page dédiée). */
function isDraftableType(value: string): value is ExerciceResultType {
  return isExerciseType(value) && value in EXERCISE_TYPE_TO_PAGE
}

/** Flash court après un POST refusé : l'étape (B2B) ou le forfait (B2C). */
function lockedFlashMessage(access: ExerciseAccess): string {
  return access.lockedReason === EXERCISE_LOCK_REASONS.PAYMENT
    ? 'Cet exercice fait partie du forfait.'
    : 'Cette étape est verrouillée.'
}

@inject()
export default class ExerciseResultsController {
  constructor(
    private service: ExerciseResultsService,
    private employeesService: EmployeesService,
    private access: ExerciseAccessService,
    private notes: NotesService
  ) {}

  /**
   * L'id du candidat vient de l'URL : il doit être dans le périmètre du
   * conseiller connecté (`teamEmployeeScope`), sinon 404. Sans ce filtre, un
   * conseiller écrivait des résultats (et déclenchait l'analyse IA et les
   * notifications) sur le candidat d'un collègue ou d'une autre organisation.
   */
  private async employeeIdInScope(user: User, id: string) {
    const employee = await Employee.query()
      .select('id')
      .where('id', Number(id))
      .where(teamEmployeeScope(user))
      .firstOrFail()
    return employee.id
  }

  /**
   * Inertia form: save draft then redirect back.
   */
  public async saveDraftFromDashboard({ auth, params, request, response }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }

    const employeeId = await this.employeeIdInScope(auth.user, params.id)
    const payload = await request.validateUsing(saveExerciseDraftValidator)

    await this.service.saveDraft({
      employeeId,
      type: payload.type,
      data: payload.data,
      newAttempt: payload.newAttempt,
    })

    return response.redirect().back()
  }

  /**
   * Inertia form: save exercise result then redirect to employee detail.
   */
  public async storeFromDashboard({ auth, params, request, response, session }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }

    const employeeId = await this.employeeIdInScope(auth.user, params.id)
    const payload = await request.validateUsing(saveExerciseResultValidator)

    const saved = await this.service.saveResult({
      employeeId,
      type: payload.type,
      status: payload.status,
      date: payload.date,
      duration: payload.duration,
      data: payload.data,
      plan: payload.plan,
    })

    session.flash('success', savedExerciseFlash(payload.type, saved))
    return response.redirect(`/dashboard/conseiller/employees/${employeeId}`)
  }
  /**
   * Candidat: Inertia page listing all exercises (no :type).
   */
  public async exerciseListCandidat({ auth, inertia, response }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }

    const employee = await this.employeesService.getEmployeeForUser(auth.user)
    const access = await this.access.resolve(employee)

    const latestStatusByType = new Map<string, { status: string; date: string }>()
    for (const r of employee.exerciseResults || []) {
      const type = String(r.type)
      const date = r.date ? r.date.toISO()! : (r.updatedAt?.toISO() ?? '')
      const current = latestStatusByType.get(type)

      if (!current || date > current.date) {
        latestStatusByType.set(type, { status: String(r.status), date })
      }
    }

    const completedExerciseSlugs: string[] = []
    for (const [type, latest] of latestStatusByType.entries()) {
      if (latest.status === 'completed') {
        completedExerciseSlugs.push(type)
      }
    }

    // B2C (#100) : exercices gratuits d'abord, le reste du catalogue ensuite.
    const exercises = isB2cAccount(access.accountType)
      ? orderExercisesForB2c(EXERCISE_LIST, access.freeExerciseTypes)
      : EXERCISE_LIST

    return (inertia as any).render('dashboard/employee/exercises/List', {
      exercises,
      unlockedExerciseSlugs: access.unlockedExerciseSlugs,
      completedExerciseSlugs,
      lockedReason: access.lockedReason,
      accountType: access.accountType,
      exerciseAccess: access,
    })
  }

  /**
   * Conseiller: Inertia page listing exercise results for an employee (only realized exercises).
   */
  public async exerciseListConseiller({ auth, params, inertia, response }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }
    const employeeId = Number(params.id)
    const employee = await Employee.query()
      .where('id', employeeId)
      .where(teamEmployeeScope(auth.user))
      .preload('exerciseResults')
      .firstOrFail()
    const titleBySlug: Record<string, string> = {}
    for (const entry of EXERCISE_LIST) {
      titleBySlug[entry.slug] = entry.title
    }
    const byType = new Map<string, { date: string; status: string }>()
    for (const r of employee.exerciseResults || []) {
      const slug = String(r.type)
      const existing = byType.get(slug)
      const dateStr = r.date ? r.date.toISO()! : (r.updatedAt?.toISO() ?? '')
      if (!existing || dateStr > existing.date) {
        byType.set(slug, { date: dateStr, status: r.status })
      }
    }
    const results = Array.from(byType.entries())
      .map(([slug, { date, status }]) => ({
        slug,
        title: titleBySlug[slug] ?? slug,
        date,
        status,
      }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    return (inertia as any).render('dashboard/conseiller/exercises/List', {
      employeeId: String(employeeId),
      results,
    })
  }

  /**
   * Inertia form: reset an exercise (deletes the results of that type).
   * DELETE /dashboard/conseiller/employees/:id/exercises/results/:type
   */
  public async resetConseiller({ auth, params, response, session }: HttpContext) {
    const user = auth.user
    if (!user) return response.unauthorized()

    await this.service.resetForEmployee(user, Number(params.id), String(params.type))

    session.flash('success', 'Exercice réinitialisé.')
    return response.redirect(`/dashboard/conseiller/employees/${params.id}/exercises`)
  }

  /**
   * Inertia form: lance une analyse IA en échec ou indisponible (#171, #225).
   * POST /dashboard/conseiller/employees/:id/exercises/results/:type/analysis/retry
   */
  public async retryAnalysisConseiller({ auth, params, response, session }: HttpContext) {
    const user = auth.user
    if (!user) return response.unauthorized()

    await this.service.retryFailedAnalysis(user, Number(params.id), String(params.type))

    session.flash('success', 'Analyse IA lancée.')
    return response.redirect().back()
  }

  /**
   * Conseiller: Inertia page showing one exercise result (read-only) for an employee.
   */
  public async showExerciseResultConseiller({ auth, params, inertia, response }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }
    const typeParam = String(params.type).toLowerCase()
    const employee = await this.service.findTeamEmployeeOrFail(auth.user, Number(params.id))
    // Même ligne que la relance d'analyse (#171) : `findLatestResult`.
    const latest = await this.service.findLatestResult(employee.id, typeParam)
    const exerciseTitle = EXERCISE_LIST.find((e) => e.slug === typeParam)?.title ?? typeParam
    const resultPayload = latest
      ? {
          id: latest.id,
          type: typeParam,
          date: latest.date ? latest.date.toISO()! : latest.updatedAt.toISO()!,
          duration: latest.duration ?? 0,
          data: latest.data ?? {},
          qualitativeAnalysis: latest.qualitativeAnalysis ?? undefined,
          analysis: await this.service.analysisViewForTeam(employee, latest),
        }
      : null
    const notes = latest
      ? await this.notes.listForTeam(auth.user, employee.id, { exerciseResultIds: [latest.id] })
      : []
    return (inertia as any).render('dashboard/conseiller/exercises/ResultDetail', {
      employeeId: String(employee.id),
      employeeName: employee.name,
      result: resultPayload,
      exerciseType: typeParam,
      exerciseTitle,
      notes: notes.map((note) => mapNoteForTeam(note, auth.user!.id)),
    })
  }

  /**
   * Inertia page: exercise with initial draft/result for supported types.
   */
  public async showDashboard({ auth, params, inertia, response }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }

    const employeeId = Number(params.id)
    const typeParam = String(params.type).toLowerCase()

    const employeeRecord = await Employee.query()
      .where('id', employeeId)
      .where(teamEmployeeScope(auth.user))
      .preload('skills', (q) => q.pivotColumns(['level']))
      .preload('exerciseResults')
      .preload('supportPlanSteps', (q) => q.preload('exercises'))
      .preload('experiences')
      .preload('educations')
      .firstOrFail()

    const initialDraftsByType: Record<string, any> = {}
    if (isDraftableType(typeParam)) {
      const state = await this.service.findSavedState(employeeRecord.id, typeParam)
      initialDraftsByType[typeParam] = state.initialDraft
    }

    const pageName = EXERCISE_TYPE_TO_PAGE[typeParam] ?? 'dashboard/conseiller/exercises/Home'
    const employeePayload = EmployeeTransformer.transform(employeeRecord)
    // Fiche transmise à toutes les pages : sans elle, `useExercises` n'a ni
    // candidat ni plan, et ni brouillon ni résultat n'est enregistré (#170).
    const props =
      pageName === 'dashboard/conseiller/exercises/Home'
        ? {
            type: params.type,
            employeeId: String(employeeRecord.id),
            employee: employeePayload,
            initialDraftsByType,
          }
        : { employeeId: String(employeeRecord.id), employee: employeePayload, initialDraftsByType }
    return (inertia as any).render(pageName, props)
  }

  /**
   * Conseiller: Inertia page for exercise without employee context (same as candidat: use current user's employee).
   */
  public async showDashboardConseillerExerciseSelf({
    auth,
    params,
    inertia,
    response,
  }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }
    const typeParam = String(params.type).toLowerCase()
    const employee = await this.employeesService.findEmployeeForUser(auth.user)
    if (!employee) {
      // Conseiller sans fiche candidat (cas normal) : l'exercice s'affiche en
      // découverte, sans brouillon à reprendre ni employé à qui l'enregistrer.
      const exercisePage = EXERCISE_TYPE_TO_PAGE[typeParam]
      if (!exercisePage) {
        return response.notFound()
      }
      return (inertia as any).render(exercisePage, { initialDraftsByType: {} })
    }
    const initialDraftsByType: Record<string, any> = {}
    if (isDraftableType(typeParam)) {
      const state = await this.service.findSavedState(employee.id, typeParam)
      initialDraftsByType[typeParam] = state.initialDraft
    }
    const pageName = EXERCISE_TYPE_TO_PAGE[typeParam] ?? 'dashboard/employee/exercises/Home'
    const employeePayload = employeeToObject(employee)
    const props =
      pageName === 'dashboard/employee/exercises/Home'
        ? { type: params.type, employee: employeePayload, initialDraftsByType }
        : { initialDraftsByType }
    return (inertia as any).render(pageName, props)
  }

  /**
   * Candidat: Inertia page for exercise (no employeeId; employee resolved from auth.user).
   */
  public async showDashboardCandidat({ auth, params, inertia, response, session }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }

    const employee = await this.employeesService.getEmployeeForUser(auth.user)
    const typeParam = String(params.type).toLowerCase()
    const access = await this.access.resolve(employee)

    if (!isExerciseType(typeParam) || !canAccessExercise(access, typeParam)) {
      const blockedMessage = EXERCISE_LOCKED_MESSAGES[access.lockedReason]
      session.flash('error', blockedMessage)
      return (inertia as any).render('dashboard/employee/exercises/Home', {
        type: params.type,
        employee: redactEmployeePayload(employeeToObject(employee), access),
        initialDraftsByType: {},
        accessGranted: false,
        blockedMessage,
        lockedReason: access.lockedReason,
        exerciseAccess: access,
      })
    }

    const initialDraftsByType: Record<string, any> = {}
    let exerciseProgressPercent = 0
    if (isDraftableType(typeParam)) {
      const state = await this.service.findSavedState(employee.id, typeParam)
      initialDraftsByType[typeParam] = state.initialDraft
      exerciseProgressPercent = state.exerciseProgressPercent
    }

    return (inertia as any).render('dashboard/employee/exercises/Home', {
      type: params.type,
      // #101 : les autres résultats du candidat suivent la même règle de verrouillage.
      employee: redactEmployeePayload(employeeToObject(employee), access),
      initialDraftsByType,
      accessGranted: true,
      exerciseProgressPercent,
      exerciseAccess: access,
      analysis: await this.service.analysisViewForCandidate(employee, typeParam),
    })
  }

  /**
   * Candidat : page de résultat d'un exercice terminé (#236).
   *
   * Seulement ses propres résultats terminés, sinon 404. Cabinet : l'exercice
   * doit être ouvert par une étape déverrouillée, comme sur la page d'étape.
   * Particulier : exercice réservé au forfait → carte verrouillée, sans contenu.
   */
  public async showResultCandidat({ auth, params, request, inertia, response }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }

    const employee = await this.employeesService.getEmployeeForUser(auth.user)
    const type = String(params.type).toLowerCase()
    const access = await this.access.resolve(employee)
    const lockedByPlan =
      access.lockedReason === EXERCISE_LOCK_REASONS.PLAN &&
      isExerciseType(type) &&
      !canAccessExercise(access, type)
    if (!isExerciseType(type) || lockedByPlan) {
      throw new errors.E_ROUTE_NOT_FOUND([request.method(), request.url()])
    }

    const latest = await this.service.findCompletedResultOrFail(employee.id, type)
    const result = redactExerciseResult(
      {
        id: latest.id,
        type,
        date: (latest.date ?? latest.updatedAt).toISO()!,
        duration: latest.duration ?? 0,
        data: latest.data ?? {},
        qualitativeAnalysis: latest.qualitativeAnalysis ?? undefined,
      },
      access
    )

    return (inertia as any).render('dashboard/candidat/ExerciseResult', {
      result,
      exerciseTitle: getExerciseTitle(type),
      analysis: result.locked ? null : await this.service.analysisViewForCandidate(employee, type),
    })
  }

  /**
   * Candidat : remplace les actions d'une cible de son ciblage (#236).
   * PUT /dashboard/candidat/exercises/targeting/actions
   */
  public async updateTargetActionsCandidat({ auth, request, response, session }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }

    const employee = await this.employeesService.getEmployeeForUser(auth.user)
    const access = await this.access.resolve(employee)
    if (!canAccessExercise(access, EXERCICE_RESULTS_TYPES.TARGETING)) {
      session.flash('error', lockedFlashMessage(access))
      return response.redirect().back()
    }

    const payload = await request.validateUsing(targetActionsValidator)
    await this.service.updateTargetActions({ employeeId: employee.id, ...payload })

    return response.redirect().back()
  }

  /**
   * Candidat : lance une analyse IA en échec ou indisponible (#225).
   * POST /dashboard/candidat/exercises/:type/analysis/retry
   */
  public async retryAnalysisCandidat({ auth, params, response, session }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }

    const employee = await this.employeesService.getEmployeeForUser(auth.user)
    await this.service.retryAnalysisForCandidate(employee, String(params.type))

    session.flash('success', 'Analyse IA lancée.')
    return response.redirect().back()
  }

  /**
   * Candidat: save draft for current user's employee.
   */
  public async saveDraftFromDashboardCandidat({ auth, request, response, session }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }

    const employee = await this.employeesService.getEmployeeForUser(auth.user)
    const payload = await request.validateUsing(saveExerciseDraftValidator)
    const access = await this.access.resolve(employee)

    if (!canAccessExercise(access, payload.type)) {
      session.flash('error', lockedFlashMessage(access))
      return response.redirect().toPath(`/dashboard/candidat/exercises/${payload.type}`)
    }

    await this.service.saveDraft({
      employeeId: employee.id,
      type: payload.type,
      data: payload.data,
      newAttempt: payload.newAttempt,
    })

    return response.redirect().back()
  }

  /**
   * Candidat: save exercise result for current user's employee.
   */
  public async storeFromDashboardCandidat({ auth, request, response, session }: HttpContext) {
    if (!auth.user) {
      return response.unauthorized()
    }

    const employee = await this.employeesService.getEmployeeForUser(auth.user)
    const payload = await request.validateUsing(saveExerciseResultValidator)
    const access = await this.access.resolve(employee)

    if (!canAccessExercise(access, payload.type)) {
      session.flash('error', lockedFlashMessage(access))
      return response.redirect().toPath(`/dashboard/candidat/exercises/${payload.type}`)
    }

    const saved = await this.service.saveResult({
      employeeId: employee.id,
      type: payload.type,
      status: payload.status,
      date: payload.date,
      duration: payload.duration,
      data: payload.data,
      plan: payload.plan,
    })

    session.flash('success', savedExerciseFlash(payload.type, saved))
    // Exercice terminé : son résultat, tout de suite (#236).
    return response.redirect(
      payload.status === exerciceResultStatusValues.COMPLETED
        ? candidateExerciseResultPath(payload.type)
        : '/dashboard/candidat'
    )
  }
}
