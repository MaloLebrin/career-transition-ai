import CandidatePayment from '#models/candidate_payment'
import ContactRequest from '#models/contact_request'
import Employee from '#models/employee'
import ExpertRequest from '#models/expert_request'
import Organization from '#models/organization'
import User from '#models/user'
import { clientAccountsScope, clientOrganizationsScope } from '#services/client_scope_service'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import {
  ADMIN_LIST_PAGE_SIZE,
  BILLING_CURRENCY,
  DUPLICATE_PAYMENT_REVOKE_REASON,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
} from '#shared/constants/billing'
import { CONTACT_REQUEST_STATUSES } from '#shared/constants/contact_request'
import { EXPERT_REQUEST_STATUSES } from '#shared/constants/expert_request'
import type {
  B2cCandidateRow,
  B2cCandidatesListResult,
  B2cStats,
  SuperAdminHomeStats,
} from '#shared/types/billing/admin'
import { startOfAppMonth } from '#utils/app_month'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'

/**
 * Particuliers (B2C) vus du super admin (#107). Les listes « organisations »
 * et « utilisateurs » du back-office continuent d'exclure l'organisation
 * plateforme : c'est ici que les particuliers apparaissent.
 */
@inject()
export class SuperAdminB2cService {
  constructor(private platformOrganization: PlatformOrganizationService) {}

  /** Numéro de page lu depuis la query string : entier ≥ 1. */
  public parsePage(raw: Record<string, unknown>): number {
    const page = Number.parseInt(String(raw.page ?? '1'), 10)
    return Number.isInteger(page) && page > 0 ? page : 1
  }

  public async listCandidates(
    page = 1,
    pageSize = ADMIN_LIST_PAGE_SIZE
  ): Promise<B2cCandidatesListResult> {
    const platformId = await this.platformOrganization.getId()
    const paginator = await Employee.query()
      .where('organizationId', platformId)
      .where('accountType', ACCOUNT_TYPES.B2C)
      .whereNull('deletedAt')
      .preload('user', (q) => q.select('id', 'emailVerifiedAt'))
      .preload('advisor', (q) => q.select('id', 'name'))
      .orderBy([
        { column: 'createdAt', order: 'desc' },
        { column: 'id', order: 'desc' },
      ])
      .paginate(page, pageSize)

    const employees = paginator.all()
    const result = (items: B2cCandidateRow[]): B2cCandidatesListResult => ({
      items,
      page,
      total: paginator.total,
      lastPage: paginator.lastPage,
    })
    if (employees.length === 0) return result([])
    const ids = employees.map((e) => e.id)
    const pending = await ExpertRequest.query()
      .whereIn('employeeId', ids)
      .where('status', EXPERT_REQUEST_STATUSES.PENDING)
      .select('employeeId')
    const pendingIds = new Set(pending.map((r) => r.employeeId))

    // Une seule requête pour tous les droits actifs (plus récent par candidat).
    const activePayments = await CandidatePayment.query()
      .whereIn('employeeId', ids)
      .where('status', PAYMENT_STATUSES.PAID)
      .whereNull('revokedAt')
      .orderBy('paidAt', 'asc')
    const activeByEmployee = new Map<number, CandidatePayment>()
    for (const active of activePayments) activeByEmployee.set(active.employeeId!, active)

    const rows: B2cCandidateRow[] = []
    for (const employee of employees) {
      const payment = activeByEmployee.get(employee.id) ?? null
      rows.push({
        id: employee.id,
        name: employee.name,
        email: employee.email,
        emailVerified: Boolean(employee.user?.emailVerifiedAt),
        createdAt: employee.createdAt?.toISO() ?? null,
        hasPaidAccess: payment !== null,
        activePaymentId: payment?.id ?? null,
        expert: employee.advisor ? { id: employee.advisor.id, name: employee.advisor.name } : null,
        pendingExpertRequest: pendingIds.has(employee.id),
      })
    }
    return result(rows)
  }

  public async stats(): Promise<B2cStats> {
    const platformId = await this.platformOrganization.getId()
    const startOfMonth = startOfAppMonth()

    const [candidates] = await db
      .from('employees')
      .where('organization_id', platformId)
      .where('account_type', ACCOUNT_TYPES.B2C)
      .whereNull('deleted_at')
      .count('* as total')
    const [paid] = await db
      .from('candidate_payments')
      .where('status', PAYMENT_STATUSES.PAID)
      .whereNull('revoked_at')
      .whereNotNull('employee_id')
      .countDistinct('employee_id as total')
    const [revenue] = await db
      .from('candidate_payments')
      .where('status', PAYMENT_STATUSES.PAID)
      .where('provider', PAYMENT_PROVIDERS.STRIPE)
      .where('paid_at', '>=', startOfMonth)
      // Un doublon est encaissé mais à rembourser (#212) : ce n'est pas un revenu.
      .where((query) =>
        query
          .whereNull('revoke_reason')
          .orWhereNot('revoke_reason', DUPLICATE_PAYMENT_REVOKE_REASON)
      )
      .sum('amount_cents as total')
    const [pendingRequests] = await db
      .from('expert_requests')
      .where('status', EXPERT_REQUEST_STATUSES.PENDING)
      .count('* as total')

    return {
      candidates: Number(candidates.total),
      paid: Number(paid.total),
      monthRevenueCents: Number(revenue.total ?? 0),
      currency: BILLING_CURRENCY,
      pendingExpertRequests: Number(pendingRequests.total),
    }
  }

  /** Compteurs de l'accueil super admin : définitions dans `SuperAdminHomeStats` (#220). */
  public async homeStats(): Promise<SuperAdminHomeStats> {
    const platformId = await this.platformOrganization.getId()
    const [organizations] = await Organization.query()
      .where(clientOrganizationsScope(platformId))
      .count('* as total')
    const [users] = await User.query().where(clientAccountsScope(platformId)).count('* as total')
    return {
      organizations: Number(organizations.$extras.total || 0),
      users: Number(users.$extras.total || 0),
      pendingContactRequests: await this.countPendingContactRequests(),
      b2c: await this.stats(),
    }
  }

  /** Demandes de contact / démo à traiter (carte de l'accueil, remplace l'ancien « Instances » en dur). */
  private async countPendingContactRequests(): Promise<number> {
    const [row] = await ContactRequest.query()
      .where('status', CONTACT_REQUEST_STATUSES.PENDING)
      .count('* as total')
    return Number(row.$extras.total || 0)
  }
}
