import User from '#models/user'
import { purgeCandidate } from '#services/candidate_data_service'
import { reportError } from '#services/error_tracking_service'
import { InactivityMailService } from '#services/mail/inactivity_mail_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { PAYMENT_STATUSES } from '#shared/constants/billing'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { EXPERT_REQUEST_STATUSES } from '#shared/constants/expert_request'
import {
  INACTIVE_ACCOUNT_RETENTION_YEARS,
  INACTIVITY_WARNING_NOTICE_DAYS,
  INACTIVITY_WARNING_RETRY_HOURS,
  INACTIVITY_WARNING_VALIDITY_DAYS,
  RETENTION_SWEEP,
} from '#shared/constants/retention'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type { InactiveAccountsSweepResult } from '#shared/types/retention/inactive_accounts'
import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import type { ModelQueryBuilderContract } from '@adonisjs/lucid/types/model'
import { DateTime } from 'luxon'

type UserQuery = ModelQueryBuilderContract<typeof User>

/** Statuts d'une fiche dont l'accompagnement par un expert est terminé. */
const ENDED_SUPPORT_STATUSES = [EMPLOYEES_STATUS.COMPLETED, EMPLOYEES_STATUS.ARCHIVED]

const FEATURE = 'inactive_accounts'

/**
 * Effacement des comptes particuliers inactifs (#195), appelé chaque nuit par
 * `SweepInactiveAccountsJob`. Règles et exclusions : `docs/RGPD.md` §3.
 *
 * Un compte n'est effacé que si, relu sous verrou :
 * - c'est un candidat `b2c` de l'organisation plateforme ;
 * - sa dernière activité a plus de `INACTIVE_ACCOUNT_RETENTION_YEARS` ans ;
 * - l'avertissement est réellement parti depuis `INACTIVITY_WARNING_NOTICE_DAYS`
 *   jours au moins, sans activité depuis ;
 * - ni paiement en attente, ni accompagnement en cours, ni compte désactivé.
 *
 * Les paiements restent en base, anonymisés (`purgeCandidate`).
 */
@inject()
export class InactiveAccountsService {
  constructor(private mails: InactivityMailService) {}

  /** `clock` : heure courante, relue après chaque envoi. */
  public async sweep(
    clock: () => DateTime = () => DateTime.now()
  ): Promise<InactiveAccountsSweepResult> {
    const erasure = await this.eraseExpired(clock())
    const blocked = await this.reportBlocked(clock())
    const warning = await this.warnUpcoming(clock)
    return { ...erasure, blocked, ...warning }
  }

  private async eraseExpired(now: DateTime) {
    const users = await this.erasable(now)
      .preload('employeeProfile')
      .orderBy('lastActivityAt', 'asc')
      .orderBy('id', 'asc')
      .limit(RETENTION_SWEEP.ACCOUNTS)

    const result = { erased: 0, skipped: 0, eraseFailed: 0 }
    for (const user of users) {
      const employeeId = user.employeeProfile.id
      try {
        const summary = await purgeCandidate(employeeId, {
          confirm: (trx) => this.isStillErasable(user.id, now, trx),
        })
        if (!summary) {
          result.skipped += 1
          continue
        }
        result.erased += 1
        logger.info(
          { userId: user.id, employeeId, paymentsAnonymized: summary.paymentsAnonymized },
          'Inactive account erased'
        )
      } catch (error) {
        result.eraseFailed += 1
        reportError(error, {
          tags: { feature: FEATURE, step: 'erase' },
          extra: { userId: user.id, employeeId },
        })
      }
    }
    return result
  }

  /**
   * Dernier contrôle, dans la transaction d'effacement. La ligne du compte est
   * verrouillée puis relue : une connexion simultanée est soit déjà écrite, et
   * l'effacement s'arrête, soit en attente derrière lui. `purgeCandidate` tient
   * déjà la fiche : ni paiement ni demande ne peut s'y rattacher entre-temps.
   */
  private async isStillErasable(
    userId: number,
    now: DateTime,
    trx: TransactionClientContract
  ): Promise<boolean> {
    await User.query({ client: trx }).where('id', userId).forUpdate().first()
    return (await this.erasable(now, trx).where('id', userId).first()) !== null
  }

  /** Comptes à l'échéance que l'automatisme laisse à l'équipe : un seul signalement par passage. */
  private async reportBlocked(now: DateTime): Promise<number> {
    const users = await this.inactiveSince(this.expiryCutoff(now))
      .whereNotIn('id', this.withoutBlocker(User.query()).select('id'))
      .orderBy('id', 'asc')
      .select('id')
    if (users.length === 0) return 0

    reportError(new Error('Inactive accounts past retention need a manual review'), {
      tags: { feature: FEATURE, step: 'blocked' },
      extra: { count: users.length, userIds: users.slice(0, 50).map((user) => user.id) },
    })
    return users.length
  }

  private async warnUpcoming(clock: () => DateTime) {
    const result = { warned: 0, warnFailed: 0 }
    const now = clock()
    const users = await this.warnable(now)
      .orderByRaw('inactivity_warning_attempted_at ASC NULLS FIRST')
      .orderBy('lastActivityAt', 'asc')
      .orderBy('id', 'asc')
      .limit(RETENTION_SWEEP.ACCOUNTS)
    if (users.length === 0) return result

    if (!this.mails.canDeliver) {
      reportError(new Error('Inactivity warnings not sent: no mail provider configured'), {
        tags: { feature: FEATURE, step: 'warn' },
        extra: { count: users.length },
      })
      return { ...result, warnFailed: users.length }
    }

    let consecutiveErrors = 0
    for (const user of users) {
      if (!(await this.claimWarning(user, now))) continue
      try {
        await this.mails.sendErasureWarning(user, this.erasureDate(user, clock()))
        await this.markWarned(user, now, clock())
        result.warned += 1
        consecutiveErrors = 0
      } catch (error) {
        // Rien n'est marqué : pas d'avertissement, donc pas d'effacement. Nouvel essai la nuit suivante.
        reportError(error, {
          tags: { feature: FEATURE, step: 'warn' },
          extra: { userId: user.id },
        })
        result.warnFailed += 1
        consecutiveErrors += 1
        if (consecutiveErrors >= RETENTION_SWEEP.MAX_CONSECUTIVE_MAIL_ERRORS) break
      }
    }
    return result
  }

  /** `false` si une autre instance a pris ce compte, ou s'il a changé depuis la lecture. */
  private async claimWarning(user: User, now: DateTime): Promise<boolean> {
    const [claimed] = await this.warnable(now)
      .where('id', user.id)
      .update({ inactivityWarningAttemptedAt: now.toSQL() })
    return Number(claimed) > 0
  }

  /** Date posée après l'envoi. Sans effet si la personne s'est connectée pendant celui-ci. */
  private async markWarned(user: User, now: DateTime, sentAt: DateTime): Promise<void> {
    await User.query()
      .where('id', user.id)
      .where('lastActivityAt', '<', this.warningCutoff(now).toSQL()!)
      .update({ inactivityWarnedAt: sentAt.toSQL() })
  }

  /** Premier instant possible d'effacement : les deux délais doivent être écoulés. */
  private erasureDate(user: User, now: DateTime): DateTime {
    return DateTime.max(
      user.lastActivityAt.plus({ years: INACTIVE_ACCOUNT_RETENTION_YEARS }),
      now.plus({ days: INACTIVITY_WARNING_NOTICE_DAYS })
    )
  }

  private expiryCutoff(now: DateTime): DateTime {
    return now.minus({ years: INACTIVE_ACCOUNT_RETENTION_YEARS })
  }

  private warningCutoff(now: DateTime): DateTime {
    return this.expiryCutoff(now).plus({ days: INACTIVITY_WARNING_NOTICE_DAYS })
  }

  private erasable(now: DateTime, trx?: TransactionClientContract): UserQuery {
    return this.withoutBlocker(this.inactiveSince(this.expiryCutoff(now), trx))
      .where('inactivityWarnedAt', '<', this.daysAgo(now, INACTIVITY_WARNING_NOTICE_DAYS))
      .where('inactivityWarnedAt', '>=', this.daysAgo(now, INACTIVITY_WARNING_VALIDITY_DAYS))
      .whereColumn('inactivity_warned_at', '>', 'last_activity_at')
  }

  private warnable(now: DateTime): UserQuery {
    const retryBefore = now.minus({ hours: INACTIVITY_WARNING_RETRY_HOURS }).toSQL()!
    return this.withoutBlocker(this.inactiveSince(this.warningCutoff(now)))
      .where((query) =>
        query
          .whereNull('inactivityWarnedAt')
          .orWhere('inactivityWarnedAt', '<', this.daysAgo(now, INACTIVITY_WARNING_VALIDITY_DAYS))
      )
      .where((query) =>
        query
          .whereNull('inactivityWarningAttemptedAt')
          .orWhere('inactivityWarningAttemptedAt', '<', retryBefore)
      )
  }

  private daysAgo(now: DateTime, days: number): string {
    return now.minus({ days }).toSQL()!
  }

  /** Seul périmètre concerné : les particuliers de l'organisation plateforme. */
  private inactiveSince(cutoff: DateTime, trx?: TransactionClientContract): UserQuery {
    return User.query({ client: trx })
      .where('role', USERS_ROLES.EMPLOYEE)
      .where('lastActivityAt', '<', cutoff.toSQL()!)
      .whereHas('organization', (organization) => organization.where('isPlatform', true))
      .whereHas('employeeProfile', (employee) =>
        employee
          .where('accountType', ACCOUNT_TYPES.B2C)
          .whereHas('organization', (organization) => organization.where('isPlatform', true))
      )
  }

  /** Écarte ce qui demande une décision humaine. */
  private withoutBlocker(query: UserQuery): UserQuery {
    return query
      .whereNull('disabledAt')
      .whereNull('deletedAt')
      .whereHas('employeeProfile', (employee) =>
        employee
          .whereNull('deletedAt')
          .where((support) =>
            support.whereNull('advisorId').orWhereIn('status', ENDED_SUPPORT_STATUSES)
          )
          .whereDoesntHave('payments', (payment) =>
            payment.where('status', PAYMENT_STATUSES.PENDING)
          )
          .whereDoesntHave('expertRequests', (request) =>
            request.where('status', EXPERT_REQUEST_STATUSES.PENDING)
          )
      )
  }
}
