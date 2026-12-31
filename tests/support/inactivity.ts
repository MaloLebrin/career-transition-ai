import User from '#models/user'
import { setErrorReporter, type ErrorContext } from '#services/error_tracking_service'
import { InactiveAccountsService } from '#services/inactive_accounts_service'
import { InactivityMailService } from '#services/mail/inactivity_mail_service'
import { MailService } from '#services/mail/mail_service'
import type { MailMessage, MailProvider } from '#services/mail/types'
import type { DateTime } from 'luxon'

/** Pose directement les dates de rétention d'un compte (#195). */
export async function setActivity(
  user: User,
  dates: {
    lastActivityAt?: DateTime
    inactivityWarnedAt?: DateTime | null
    inactivityWarningAttemptedAt?: DateTime | null
  }
): Promise<void> {
  const values = Object.fromEntries(
    Object.entries(dates).map(([column, date]) => [column, date?.toSQL() ?? null])
  )
  await User.query().where('id', user.id).update(values)
}

/** `InactiveAccountsService` avec un fournisseur d'e-mail en mémoire ; `onSend` s'exécute à chaque envoi. */
export function fakeInactiveAccounts(
  options: { onSend?: (message: MailMessage) => Promise<void> | void; simulated?: boolean } = {}
) {
  const sent: MailMessage[] = []
  const provider: MailProvider = {
    simulated: options.simulated,
    async send(message) {
      await options.onSend?.(message)
      sent.push(message)
    },
  }
  const mails = new InactivityMailService(MailService.withProvider(provider))
  return { service: new InactiveAccountsService(mails), sent }
}

/** Capture les erreurs signalées ; `restore` remet le rapporteur précédent. */
export function captureErrors() {
  const reports: Array<{ error: unknown; context: ErrorContext }> = []
  const previous = setErrorReporter({
    capture: (error, context) => {
      reports.push({ error, context })
    },
  } as never)
  return { reports, restore: () => setErrorReporter(previous) }
}
