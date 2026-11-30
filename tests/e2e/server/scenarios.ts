import BlockedContactEmail from '#models/blocked_contact_email'
import type User from '#models/user'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
  createSuperAdmin,
} from '#tests/support/actors'
import { DateTime } from 'luxon'

/** Mot de passe de tous les comptes créés par les scénarios (`UserFactory`). */
export const E2E_PASSWORD = 'password'

/** Compte rendu à Playwright : de quoi se connecter et viser les bonnes URL. */
export interface E2eAccount {
  id: number
  email: string
  name: string | null
  role: string
  organizationId: number
  password: string
  employeeId?: number
}

function account(user: User, employeeId?: number): E2eAccount {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organizationId: user.organizationId,
    password: E2E_PASSWORD,
    ...(employeeId === undefined ? {} : { employeeId }),
  }
}

type Scenario = (params: Record<string, unknown>) => Promise<Record<string, unknown>>

/**
 * Jeux de données nommés, créés à la demande par `POST /__e2e/scenarios/:name`.
 * Chaque appel crée des comptes neufs (e-mails Faker uniques) : les specs
 * tournent en parallèle sans se marcher dessus ni vider la base.
 */
export const SCENARIOS: Record<string, Scenario> = {
  /** Un compte par rôle : candidat B2B (suivi par le conseiller), conseiller, admin, super admin, particulier. */
  async 'one-per-role'() {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const admin = await createAdmin(organization)
    const candidate = await createCandidate({ organization, advisor })
    const superAdmin = await createSuperAdmin()
    const b2c = await createB2cCandidate({ emailVerified: true })
    return {
      organizationId: organization.id,
      candidate: account(candidate.user, candidate.employee.id),
      advisor: account(advisor),
      admin: account(admin),
      superAdmin: account(superAdmin),
      b2c: account(b2c.user, b2c.employee.id),
    }
  },

  /** Conseiller d'un cabinet neuf, sans candidat (`{ disabled: true }` : compte désactivé). */
  async 'advisor'(params) {
    const advisor = await createAdvisor()
    if (params.disabled === true) {
      advisor.disabledAt = DateTime.now()
      await advisor.save()
    }
    return { advisor: account(advisor) }
  },

  /** Adresse bloquée depuis la boîte des demandes de contact (`{ email }`). */
  async 'blocked-contact'(params) {
    const email = String(params.email ?? '').toLowerCase()
    if (!email) throw new Error('blocked-contact : `email` requis')
    await BlockedContactEmail.create({ email, blockedByUserId: null })
    return { email }
  },

  /** Candidat B2B onboardé (ou non : `{ onboarded: false }`) et son conseiller. */
  async 'b2b-candidate'(params) {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const candidate = await createCandidate({
      organization,
      advisor,
      onboarded: params.onboarded !== false,
    })
    return {
      advisor: account(advisor),
      candidate: account(candidate.user, candidate.employee.id),
    }
  },

  /** Particulier B2C (`paid`, `emailVerified` en option) et un expert interne. */
  async 'b2c-candidate'(params) {
    const expert = await createInHouseExpert()
    const candidate = await createB2cCandidate({
      paid: params.paid === true,
      emailVerified: params.emailVerified !== false,
    })
    return {
      expert: account(expert),
      candidate: account(candidate.user, candidate.employee.id),
    }
  },

  async 'super-admin'() {
    return { superAdmin: account(await createSuperAdmin()) }
  },
}

export const SCENARIO_NAMES = Object.keys(SCENARIOS)

/** Rôles acceptés par la connexion rapide, pour un message d'erreur lisible. */
export const KNOWN_ROLES = Object.values(USERS_ROLES)
