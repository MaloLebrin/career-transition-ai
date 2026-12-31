import type User from '#models/user'
import { resolveFromAddress } from '#services/mail/from_address'
import { MailService } from '#services/mail/mail_service'
import { PRIVACY_CONTACT_EMAIL } from '#shared/constants/legal'
import { INACTIVE_ACCOUNT_RETENTION_YEARS } from '#shared/constants/retention'
import { formatInAppTimeZone } from '#shared/helpers/date'
import { appUrl } from '#utils/app_url'
import { inject } from '@adonisjs/core'
import type { DateTime } from 'luxon'

/** Avertissement avant l'effacement d'un compte particulier inactif (#195). */
@inject()
export class InactivityMailService {
  constructor(private mail: MailService) {}

  /** Faux si les e-mails sont seulement journalisés : personne ne serait averti. */
  public get canDeliver(): boolean {
    return this.mail.canDeliver
  }

  /** `erasureFrom` : premier instant où l'effacement devient possible. */
  public async sendErasureWarning(user: User, erasureFrom: DateTime): Promise<void> {
    const date = formatInAppTimeZone(erasureFrom.toJSDate(), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    await this.mail.send({
      from: resolveFromAddress(),
      to: { email: user.email, name: user.name },
      subject: `Votre compte sera effacé à partir du ${date}`,
      text: [
        `Bonjour ${user.name},`,
        '',
        `Vous ne vous êtes pas connecté à votre compte jumpUjob depuis longtemps. Nous ne gardons pas un compte inactif plus de ${INACTIVE_ACCOUNT_RETENTION_YEARS} ans : le vôtre sera effacé à partir du ${date}, avec votre profil, vos exercices, vos résultats, vos documents et, si vous l’avez acheté, votre forfait.`,
        '',
        'Pour le garder, connectez-vous avant cette date. Il n’y a rien d’autre à faire :',
        appUrl('/auth/login'),
        '',
        'Une fois connecté, vous pouvez aussi télécharger vos données depuis votre profil.',
        '',
        'Si vous ne souhaitez pas garder ce compte, ignorez cet e-mail. L’effacement est définitif.',
        `Une question ? Écrivez-nous à ${PRIVACY_CONTACT_EMAIL}.`,
      ].join('\n'),
      tags: ['inactivity_warning'],
      metadata: { kind: 'inactivity_warning', userId: user.id },
    })
  }
}
