import User from '#models/user'
import { InactivityMailService } from '#services/mail/inactivity_mail_service'
import { MailService } from '#services/mail/mail_service'
import type { MailMessage } from '#services/mail/types'
import { withEnv } from '#tests/utils/env'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('InactivityMailService (#195)', () => {
  test('annonce la date (heure de Paris), le moyen de garder le compte et le contact', async ({
    assert,
  }) => {
    const sent: MailMessage[] = []
    const service = new InactivityMailService(
      MailService.withProvider({
        async send(message) {
          sent.push(message)
        },
      })
    )
    const user = new User()
    user.merge({ id: 12, email: 'claire@example.com', name: 'Claire Martin' })

    await withEnv({ APP_URL: 'https://app.example.test/' }, () =>
      service.sendErasureWarning(user, DateTime.fromISO('2030-01-31T23:30:00Z'))
    )

    assert.lengthOf(sent, 1)
    const [mail] = sent
    assert.deepEqual(mail.to, { email: 'claire@example.com', name: 'Claire Martin' })
    assert.equal(mail.subject, 'Votre compte sera effacé à partir du 1 février 2030')
    assert.include(mail.text!, 'https://app.example.test/auth/login')
    assert.include(mail.text!, '3 ans')
    assert.include(mail.text!, 'contact@jumpujob.fr')
    assert.deepEqual(mail.metadata, { kind: 'inactivity_warning', userId: 12 })
  })

  test('canDeliver suit le fournisseur', ({ assert }) => {
    const send = async () => {}
    const service = (simulated?: boolean) =>
      new InactivityMailService(MailService.withProvider({ simulated, send }))
    assert.isTrue(service().canDeliver)
    assert.isFalse(service(true).canDeliver)
  })
})
