import { ConsoleMailProvider, redactAddress } from '#services/mail/providers/console_mail_provider'
import type { MailMessage } from '#services/mail/types'
import logger from '@adonisjs/core/services/logger'
import { test } from '@japa/runner'
import { format } from 'node:util'

/**
 * Le fournisseur écrit via le logger Adonis : on remplace `logger.info` le
 * temps du test et on formate les arguments comme le ferait pino.
 */
function captureLoggerInfo(cleanup: (fn: () => void) => void): string[] {
  const lines: string[] = []
  const original = logger.info
  logger.info = ((...args: unknown[]) => {
    lines.push(format(...args))
  }) as typeof logger.info
  cleanup(() => {
    logger.info = original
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
    const lines = captureLoggerInfo(cleanup)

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
    const lines = captureLoggerInfo(cleanup)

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
    const lines = captureLoggerInfo(cleanup)

    await new ConsoleMailProvider({ redact: false }).send({ ...base, html: '<p>secret</p>' })

    assert.lengthOf(lines, 1)
    assert.notInclude(lines[0], 'secret')
  })
})

/**
 * Hors développement (#177) : ni adresse complète, ni nom, ni sujet, ni corps —
 * le corps porte le nom (« Bonjour … »), les coordonnées d'une demande de
 * contact et des liens à jeton ; le sujet d'une demande de contact, le nom.
 */
test.group('ConsoleMailProvider — sortie masquée (#177)', () => {
  const contactRequest: MailMessage = {
    from: { email: 'noreply@example.com' },
    to: { email: 'contact@cabinet.fr', name: 'jumpUjob' },
    subject: '[Demande de démo] Jean Dupont — jean@x.fr',
    text:
      'Nom : Jean Dupont\nEmail : jean@x.fr\nTéléphone : 0612345678\nMessage : bonjour\n' +
      'https://app.example.com/auth/password-reset/abc123secret',
    metadata: { kind: 'contact_request_admin' },
  }

  test('par défaut hors développement (ici NODE_ENV=test), aucun contenu journalisé', async ({
    assert,
    cleanup,
  }) => {
    const lines = captureLoggerInfo(cleanup)

    await new ConsoleMailProvider().send(contactRequest)

    const output = lines.join('\n')
    for (const secret of [
      'contact@cabinet.fr',
      'jumpUjob',
      'Jean Dupont',
      'jean@x.fr',
      '0612345678',
      'bonjour',
      'abc123secret',
      'Demande de démo',
    ]) {
      assert.notInclude(output, secret)
    }
    assert.deepEqual(lines, [
      `[Mail] to=c***@cabinet.fr kind=contact_request_admin textLength=${contactRequest.text!.length} (contenu masqué)`,
    ])
  })

  test('plusieurs destinataires masqués, type inconnu sans metadata', async ({
    assert,
    cleanup,
  }) => {
    const lines = captureLoggerInfo(cleanup)

    await new ConsoleMailProvider({ redact: true }).send({
      ...base,
      to: [{ email: 'a@example.com', name: 'A' }, { email: 'bob@test.fr' }],
    })

    assert.deepEqual(lines, [
      '[Mail] to=a***@example.com, b***@test.fr kind=inconnu textLength=0 (contenu masqué)',
    ])
  })

  test('redactAddress : adresse sans @ entièrement masquée, nom omis', ({ assert }) => {
    assert.equal(redactAddress({ email: 'pas-une-adresse' }), '***')
    assert.equal(redactAddress({ email: 'jeanne@example.com', name: 'Jeanne' }), 'j***@example.com')
  })
})
