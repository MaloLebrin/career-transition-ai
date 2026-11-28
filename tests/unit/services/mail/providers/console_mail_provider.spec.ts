import {
  ConsoleMailProvider,
  REDACTED_LINK,
  redactAddress,
  redactLinks,
} from '#services/mail/providers/console_mail_provider'
import type { MailMessage } from '#services/mail/types'
import { test } from '@japa/runner'
import { format } from 'node:util'

/**
 * Le fournisseur écrit via `console.info` : on le capture (sans bruit dans la
 * sortie des tests) en formatant les arguments comme le ferait la console.
 */
function captureConsoleInfo(cleanup: (fn: () => void) => void): string[] {
  const lines: string[] = []
  const original = console.info
  console.info = (...args: unknown[]) => {
    lines.push(format(...args))
  }
  cleanup(() => {
    console.info = original
  })
  return lines
}

const base: MailMessage = {
  from: { email: 'noreply@example.com' },
  to: { email: 'claire@example.com', name: 'Claire' },
  subject: 'Bienvenue',
}

test.group('ConsoleMailProvider — sortie brute (développement)', () => {
  test('journalise destinataire (nom + e-mail) et sujet, puis le texte', async ({
    assert,
    cleanup,
  }) => {
    const lines = captureConsoleInfo(cleanup)

    await new ConsoleMailProvider({ redact: false }).send({ ...base, text: 'Bonjour' })

    assert.deepEqual(lines, [
      '[Mail] to=Claire <claire@example.com> subject=Bienvenue',
      '[Mail] text=Bonjour',
    ])
  })

  test('plusieurs destinataires, avec ou sans nom, séparés par des virgules', async ({
    assert,
    cleanup,
  }) => {
    const lines = captureConsoleInfo(cleanup)

    await new ConsoleMailProvider({ redact: false }).send({
      ...base,
      to: [{ email: 'a@example.com', name: 'A' }, { email: 'b@example.com' }],
    })

    assert.deepEqual(lines, ['[Mail] to=A <a@example.com>, b@example.com subject=Bienvenue'])
  })

  test("sans texte, seule la ligne d'en-tête est écrite (le HTML n'est pas journalisé)", async ({
    assert,
    cleanup,
  }) => {
    const lines = captureConsoleInfo(cleanup)

    await new ConsoleMailProvider({ redact: false }).send({ ...base, html: '<p>secret</p>' })

    assert.lengthOf(lines, 1)
    assert.notInclude(lines[0], 'secret')
  })
})

/**
 * Hors développement (#177) : ni adresse, ni nom, ni lien dans les journaux —
 * les liens portent des jetons de réinitialisation, d'onboarding, de
 * vérification d'e-mail.
 */
test.group('ConsoleMailProvider — sortie masquée (#177)', () => {
  const resetLink = 'https://app.example.com/auth/password-reset/abc123secret?x=1'

  test('par défaut hors développement (ici NODE_ENV=test), la sortie est masquée', async ({
    assert,
    cleanup,
  }) => {
    const lines = captureConsoleInfo(cleanup)

    await new ConsoleMailProvider().send({
      ...base,
      text: `Réinitialisez votre mot de passe : ${resetLink}\nÀ bientôt`,
    })

    const output = lines.join('\n')
    assert.notInclude(output, 'claire@example.com')
    assert.notInclude(output, 'Claire <')
    assert.notInclude(output, 'abc123secret')
    assert.deepEqual(lines, [
      '[Mail] to=c***@example.com subject=Bienvenue',
      `[Mail] text=Réinitialisez votre mot de passe : ${REDACTED_LINK}\nÀ bientôt`,
    ])
  })

  test('plusieurs destinataires masqués', async ({ assert, cleanup }) => {
    const lines = captureConsoleInfo(cleanup)

    await new ConsoleMailProvider({ redact: true }).send({
      ...base,
      to: [{ email: 'a@example.com', name: 'A' }, { email: 'bob@test.fr' }],
    })

    assert.deepEqual(lines, ['[Mail] to=a***@example.com, b***@test.fr subject=Bienvenue'])
  })

  test('redactAddress : adresse sans @ entièrement masquée', ({ assert }) => {
    assert.equal(redactAddress({ email: 'pas-une-adresse' }), '***')
    assert.equal(redactAddress({ email: 'jeanne@example.com', name: 'Jeanne' }), 'j***@example.com')
  })

  test('redactLinks : http et https, plusieurs liens', ({ assert }) => {
    assert.equal(
      redactLinks('a http://x.test/t/1 b https://y.test/v?tok=2 c'),
      `a ${REDACTED_LINK} b ${REDACTED_LINK} c`
    )
    assert.equal(redactLinks('aucun lien'), 'aucun lien')
  })
})
