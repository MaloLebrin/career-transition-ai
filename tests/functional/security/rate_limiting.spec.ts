import ContactRequest from '#models/contact_request'
import User from '#models/user'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { RATE_LIMIT_ERROR_KEY, rateLimitMessage } from '#shared/helpers/rate_limit'
import ExerciseResult from '#models/exercise_result'
import {
  ANALYSIS_RETRY_LIMIT,
  DOCUMENT_UPLOAD_LIMIT,
  DOSSIER_DOWNLOAD_LIMIT,
  EXERCISE_DRAFT_LIMIT,
  EXERCISE_RESULT_LIMIT,
  PDF_EXPORT_LIMIT,
} from '#start/limiter'
import { EXERCICE_RESULTS_TYPES, exerciceResultStatusValues } from '#shared/constants/exercises'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import { PASSWORD, SESSION_KEY, withPassword } from '#tests/functional/auth/helpers'
import { createAdvisor, createCandidate } from '#tests/support/actors'
import { truncateDb } from '#tests/utils/db'
import hash from '@adonisjs/core/services/hash'
import { RATE_LIMITS_TABLE } from '#shared/constants/runtime_stores'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

/**
 * Rate limiting des endpoints publics (`start/limiter.ts`, issue #23) : au-delà
 * du quota, 429 avec `Retry-After` ; une requête Inertia reçoit un flash +
 * redirect back (`app/exceptions/handler.ts`).
 *
 * Les compteurs sont remis à zéro avant chaque test (`tests/bootstrap.ts`).
 * Chaque test pose sa propre IP via `X-Forwarded-For` (entrée la plus à
 * droite, cf. `clientIp()`).
 */

const LOGIN_LIMIT = 5
const REGISTER_LIMIT = 3
const CONTACT_LIMIT = 3
const ONBOARDING_LIMIT = 10

function contactPayload() {
  return {
    name: 'Jeanne Martin',
    email: 'jeanne.martin@example.com',
    message: 'Bonjour, je souhaite une démonstration de la plateforme.',
    type: 'demo',
  }
}

test.group('Rate limiting — POST /auth/login (functional)', (group) => {
  group.each.setup(() => truncateDb())

  test(`la ${LOGIN_LIMIT + 1}ᵉ tentative en une minute renvoie 429, même avec le bon mot de passe`, async ({
    assert,
    client,
  }) => {
    const advisor = await withPassword(await createAdvisor())

    for (let i = 0; i < LOGIN_LIMIT; i++) {
      const attempt = await client
        .post('/auth/login')
        .header('X-Forwarded-For', '203.0.113.10')
        .form({ email: advisor.email, password: 'mauvais-mot-de-passe' })
        .redirects(0)
      assert.notEqual(attempt.status(), 429)
    }

    const response = await client
      .post('/auth/login')
      .header('X-Forwarded-For', '203.0.113.10')
      .form({ email: advisor.email, password: PASSWORD })
      .redirects(0)

    response.assertStatus(429)
    assert.exists(response.header('retry-after'))
    response.assertHeader('x-ratelimit-limit', String(LOGIN_LIMIT))
    assert.isUndefined(response.session(SESSION_KEY))
  })

  test('e-mail très long : pas de 500, la clé stockée reste bornée et sans l’adresse (#172)', async ({
    assert,
    client,
  }) => {
    const longEmail = `${'a'.repeat(300)}@example.com`

    const response = await client
      .post('/auth/login')
      .header('X-Forwarded-For', '203.0.113.40')
      .form({ email: longEmail, password: 'mauvais-mot-de-passe' })
      .redirects(0)

    assert.notEqual(response.status(), 500)
    const rows = await db.from(RATE_LIMITS_TABLE).select('key')
    assert.lengthOf(rows, 1)
    assert.isAtMost(rows[0].key.length, 255)
    assert.notInclude(rows[0].key, 'example.com')
  })

  test('le quota est par IP et par e-mail : un autre compte ou une autre IP passe', async ({
    assert,
    client,
  }) => {
    const advisor = await withPassword(await createAdvisor())
    const other = await withPassword(await createAdvisor())

    for (let i = 0; i <= LOGIN_LIMIT; i++) {
      await client
        .post('/auth/login')
        .header('X-Forwarded-For', '203.0.113.11')
        .form({ email: advisor.email, password: 'mauvais-mot-de-passe' })
        .redirects(0)
    }

    const otherAccount = await client
      .post('/auth/login')
      .header('X-Forwarded-For', '203.0.113.11')
      .form({ email: other.email, password: PASSWORD })
      .redirects(0)
    otherAccount.assertStatus(303)
    assert.equal(otherAccount.session(SESSION_KEY), other.id)

    const otherIp = await client
      .post('/auth/login')
      .header('X-Forwarded-For', '203.0.113.12')
      .form({ email: advisor.email, password: PASSWORD })
      .redirects(0)
    otherIp.assertStatus(303)
    assert.equal(otherIp.session(SESSION_KEY), advisor.id)
  })

  test('l’e-mail est normalisé : changer la casse ne remet pas le compteur à zéro', async ({
    client,
  }) => {
    const advisor = await withPassword(await createAdvisor())

    for (let i = 0; i < LOGIN_LIMIT; i++) {
      await client
        .post('/auth/login')
        .header('X-Forwarded-For', '203.0.113.13')
        .form({ email: advisor.email, password: 'mauvais-mot-de-passe' })
        .redirects(0)
    }

    const response = await client
      .post('/auth/login')
      .header('X-Forwarded-For', '203.0.113.13')
      .form({ email: ` ${advisor.email.toUpperCase()} `, password: PASSWORD })
      .redirects(0)

    response.assertStatus(429)
  })

  test('falsifier le début de X-Forwarded-For ne contourne pas la limite', async ({ client }) => {
    const advisor = await withPassword(await createAdvisor())

    // Le client écrit l'entrée de gauche ; le proxy ajoute l'IP vue à droite.
    for (let i = 0; i < LOGIN_LIMIT; i++) {
      await client
        .post('/auth/login')
        .header('X-Forwarded-For', `198.51.100.${i}, 203.0.113.14`)
        .form({ email: advisor.email, password: 'mauvais-mot-de-passe' })
        .redirects(0)
    }

    const response = await client
      .post('/auth/login')
      .header('X-Forwarded-For', '198.51.100.99, 203.0.113.14')
      .form({ email: advisor.email, password: PASSWORD })
      .redirects(0)

    response.assertStatus(429)
  })

  test('requête Inertia : flash + erreur de formulaire, redirect back au lieu d’un 429 brut', async ({
    assert,
    client,
  }) => {
    const advisor = await withPassword(await createAdvisor())

    for (let i = 0; i < LOGIN_LIMIT; i++) {
      await client
        .post('/auth/login')
        .header('X-Forwarded-For', '203.0.113.15')
        .withInertia()
        .form({ email: advisor.email, password: 'mauvais-mot-de-passe' })
        .redirects(0)
    }

    const response = await client
      .post('/auth/login')
      .header('X-Forwarded-For', '203.0.113.15')
      .header('Referer', '/auth/login')
      .withInertia()
      .form({ email: advisor.email, password: PASSWORD })
      .redirects(0)

    response.assertStatus(303)
    response.assertHeader('location', '/auth/login')
    assert.exists(response.header('retry-after'))
    const message = rateLimitMessage(60)
    response.assertFlashMessage('error', message)
    response.assertFlashMessage('inputErrorsBag', { [RATE_LIMIT_ERROR_KEY]: message })
    assert.isUndefined(response.session(SESSION_KEY))
  })
})

test.group('Rate limiting — POST /auth/register (functional)', (group) => {
  group.each.setup(() => truncateDb())

  test(`la ${REGISTER_LIMIT + 1}ᵉ inscription en une heure renvoie 429 sans créer de compte`, async ({
    assert,
    client,
  }) => {
    for (let i = 0; i < REGISTER_LIMIT; i++) {
      const response = await client
        .post('/auth/register')
        .header('X-Forwarded-For', '203.0.113.20')
        .form({
          email: `conseiller${i}@example.com`,
          password: 'secret123',
          name: `Conseiller ${i}`,
          organizationName: `Cabinet ${i}`,
          role: USERS_ROLES.ADVISOR,
          acceptTerms: 'on',
        })
        .redirects(0)
      response.assertStatus(303)
    }

    const response = await client
      .post('/auth/register')
      .header('X-Forwarded-For', '203.0.113.20')
      .form({
        email: 'de.trop@example.com',
        password: 'secret123',
        name: 'De Trop',
        organizationName: 'Cabinet De Trop',
        role: USERS_ROLES.ADVISOR,
        acceptTerms: 'on',
      })
      .redirects(0)

    response.assertStatus(429)
    assert.isNull(await User.findBy('email', 'de.trop@example.com'))
  })
})

test.group('Rate limiting — POST /contact-requests (functional)', (group) => {
  group.each.setup(() => truncateDb())

  test(`la ${CONTACT_LIMIT + 1}ᵉ demande en une heure renvoie 429 sans rien enregistrer`, async ({
    assert,
    client,
  }) => {
    for (let i = 0; i < CONTACT_LIMIT; i++) {
      const response = await client
        .post('/contact-requests')
        .header('X-Forwarded-For', '203.0.113.30')
        .header('Accept', 'application/json')
        .json(contactPayload())
        .redirects(0)
      response.assertStatus(302)
    }

    const response = await client
      .post('/contact-requests')
      .header('X-Forwarded-For', '203.0.113.30')
      .header('Accept', 'application/json')
      .json(contactPayload())

    response.assertStatus(429)
    assert.exists(response.header('retry-after'))
    assert.equal(response.body().errors[0].message, rateLimitMessage(3600))
    assert.lengthOf(await ContactRequest.all(), CONTACT_LIMIT)
  })

  test('la liste d’attente partage le même compteur (#227)', async ({ assert, client }) => {
    const join = (email: string) =>
      client
        .post('/contact-requests/waitlist')
        .header('X-Forwarded-For', '203.0.113.34')
        .header('Accept', 'application/json')
        .json({ email })
        .redirects(0)

    for (let i = 0; i < CONTACT_LIMIT; i++) {
      const accepted = await join(`attente${i}@exemple.test`)
      accepted.assertStatus(302)
    }

    const refused = await join('attente-de-trop@exemple.test')
    refused.assertStatus(429)

    const contact = await client
      .post('/contact-requests')
      .header('X-Forwarded-For', '203.0.113.34')
      .header('Accept', 'application/json')
      .json(contactPayload())
    contact.assertStatus(429)
    assert.lengthOf(await ContactRequest.all(), CONTACT_LIMIT)
  })

  test('utilisateur connecté : même quota', async ({ assert, client }) => {
    const advisor = await createAdvisor()
    const send = () =>
      client
        .post('/contact-requests')
        .loginAs(advisor)
        .header('X-Forwarded-For', '203.0.113.33')
        .header('Accept', 'application/json')
        .json(contactPayload())
        .redirects(0)

    for (let i = 0; i < CONTACT_LIMIT; i++) {
      const accepted = await send()
      accepted.assertStatus(302)
    }

    const refused = await send()
    refused.assertStatus(429)
    assert.lengthOf(await ContactRequest.all(), CONTACT_LIMIT)
  })

  test('une autre IP garde son propre quota', async ({ client }) => {
    for (let i = 0; i <= CONTACT_LIMIT; i++) {
      await client
        .post('/contact-requests')
        .header('X-Forwarded-For', '203.0.113.31')
        .header('Accept', 'application/json')
        .json(contactPayload())
    }

    const response = await client
      .post('/contact-requests')
      .header('X-Forwarded-For', '203.0.113.32')
      .header('Accept', 'application/json')
      .json(contactPayload())
      .redirects(0)

    response.assertStatus(302)
  })
})

test.group('Rate limiting — POST /onboarding/:token (functional)', (group) => {
  group.each.setup(() => truncateDb())

  test(`le ${ONBOARDING_LIMIT + 1}ᵉ essai de jeton en une minute renvoie 429`, async ({
    client,
  }) => {
    for (let i = 0; i < ONBOARDING_LIMIT; i++) {
      const response = await client
        .post(`/onboarding/jeton-invente-${i}`)
        .header('X-Forwarded-For', '203.0.113.40')
        .form({ password: 'nouveau-mot-de-passe', password_confirmation: 'nouveau-mot-de-passe' })
        .redirects(0)
      response.assertStatus(302)
    }

    const response = await client
      .post('/onboarding/jeton-invente-final')
      .header('X-Forwarded-For', '203.0.113.40')
      .form({ password: 'nouveau-mot-de-passe', password_confirmation: 'nouveau-mot-de-passe' })
      .redirects(0)

    response.assertStatus(429)
  })

  /** Régression #65 : le GET, qui dit aussi si un jeton existe, n'avait aucune limite. */
  test(`GET : le ${ONBOARDING_LIMIT + 1}ᵉ jeton consulté en une minute renvoie 429`, async ({
    client,
  }) => {
    for (let i = 0; i < ONBOARDING_LIMIT; i++) {
      const response = await client
        .get(`/onboarding/jeton-invente-${i}`)
        .header('X-Forwarded-For', '203.0.113.41')
        .redirects(0)
      response.assertStatus(200)
    }

    const response = await client
      .get('/onboarding/jeton-invente-final')
      .header('X-Forwarded-For', '203.0.113.41')
      .redirects(0)

    response.assertStatus(429)
  })

  test('GET et POST partagent le même quota', async ({ client }) => {
    for (let i = 0; i < ONBOARDING_LIMIT; i++) {
      await client
        .get(`/onboarding/jeton-invente-${i}`)
        .header('X-Forwarded-For', '203.0.113.42')
        .redirects(0)
    }

    const response = await client
      .post('/onboarding/jeton-invente-final')
      .header('X-Forwarded-For', '203.0.113.42')
      .form({ password: 'nouveau-mot-de-passe', password_confirmation: 'nouveau-mot-de-passe' })
      .redirects(0)

    response.assertStatus(429)
  })
})

const FORGOT_PASSWORD_LIMIT = 5
const PASSWORD_RESET_LIMIT = 10
const CHANGE_PASSWORD_LIMIT = 5

test.group('Rate limiting — mots de passe, #68 (functional)', (group) => {
  group.each.setup(() => truncateDb())

  test(`POST /auth/forgot-password : la ${FORGOT_PASSWORD_LIMIT + 1}ᵉ demande renvoie 429`, async ({
    client,
  }) => {
    for (let i = 0; i < FORGOT_PASSWORD_LIMIT; i++) {
      const response = await client
        .post('/auth/forgot-password')
        .header('X-Forwarded-For', '203.0.113.50')
        .form({ email: `personne-${i}@example.com` })
        .redirects(0)
      response.assertStatus(302)
    }

    const response = await client
      .post('/auth/forgot-password')
      .header('X-Forwarded-For', '203.0.113.50')
      .form({ email: 'personne@example.com' })
      .redirects(0)

    response.assertStatus(429)
  })

  test(`/auth/password-reset/:token : GET et POST partagent ${PASSWORD_RESET_LIMIT} essais par minute`, async ({
    client,
  }) => {
    for (let i = 0; i < PASSWORD_RESET_LIMIT; i++) {
      const response = await client
        .get(`/auth/password-reset/jeton-invente-${i}`)
        .header('X-Forwarded-For', '203.0.113.51')
        .redirects(0)
      response.assertStatus(200)
    }

    const response = await client
      .post('/auth/password-reset/jeton-invente-final')
      .header('X-Forwarded-For', '203.0.113.51')
      .form({ password: 'nouveau-mot-de-passe', password_confirmation: 'nouveau-mot-de-passe' })
      .redirects(0)

    response.assertStatus(429)
  })

  test(`PUT /dashboard/password : le ${CHANGE_PASSWORD_LIMIT + 1}ᵉ essai renvoie 429, même avec le bon mot de passe`, async ({
    assert,
    client,
  }) => {
    const advisor = await withPassword(await createAdvisor())

    for (let i = 0; i < CHANGE_PASSWORD_LIMIT; i++) {
      const response = await client
        .put('/dashboard/password')
        .loginAs(advisor)
        .header('Accept', 'application/json')
        .json({
          current_password: `faux-${i}`,
          password: 'nouveau-mdp-1',
          password_confirmation: 'nouveau-mdp-1',
        })
        .redirects(0)
      assert.notEqual(response.status(), 429)
    }

    const response = await client
      .put('/dashboard/password')
      .loginAs(advisor)
      .header('Accept', 'application/json')
      .json({
        current_password: PASSWORD,
        password: 'nouveau-mdp-1',
        password_confirmation: 'nouveau-mdp-1',
      })
      .redirects(0)

    response.assertStatus(429)
    const reloaded = await User.findOrFail(advisor.id)
    assert.isTrue(await hash.verify(reloaded.password, PASSWORD))
  })
})

test.group('Rate limiting — sauvegarde d’exercice, M5 (functional)', (group) => {
  group.each.setup(() => truncateDb())

  test('au-delà du quota par compte, 429 — la clé est l’utilisateur, pas l’IP', async ({
    assert,
    client,
  }) => {
    const { user, employee } = await createCandidate()
    const { user: other } = await createCandidate()
    const url = `/dashboard/candidat/exercises/${EXERCICE_RESULTS_TYPES.VALUES}/draft`
    const body = {
      employeeId: String(employee.id),
      type: EXERCICE_RESULTS_TYPES.VALUES,
      data: { step: 1 },
    }

    for (let i = 0; i < EXERCISE_DRAFT_LIMIT; i++) {
      const attempt = await client
        .post(url)
        .loginAs(user)
        .header('X-Forwarded-For', `203.0.113.${(i % 200) + 1}`)
        .json(body)
        .redirects(0)
      assert.notEqual(attempt.status(), 429)
    }

    const blocked = await client
      .post(url)
      .loginAs(user)
      .header('X-Forwarded-For', '198.51.100.99')
      .json(body)
      .redirects(0)
    blocked.assertStatus(429)

    // Un autre compte, même IP, n'est pas bloqué.
    const free = await client
      .post(url)
      .loginAs(other)
      .header('X-Forwarded-For', '198.51.100.99')
      .json(body)
      .redirects(0)
    assert.notEqual(free.status(), 429)
  })

  test('quota brouillon épuisé : le résultat final passe quand même (#170)', async ({
    assert,
    client,
  }) => {
    const { user, employee } = await createCandidate()
    const step = await SupportPlanStepFactory.merge({
      employeeId: employee.id,
      advisorId: employee.advisorId,
      isLocked: false,
      completed: false,
    }).create()
    await SupportPlanStepExerciseFactory.merge({
      supportPlanStepId: step.id,
      exerciseType: EXERCICE_RESULTS_TYPES.VALUES,
      sortOrder: 0,
    }).create()
    const base = `/dashboard/candidat/exercises/${EXERCICE_RESULTS_TYPES.VALUES}`
    const draft = {
      employeeId: String(employee.id),
      type: EXERCICE_RESULTS_TYPES.VALUES,
      data: { step: 1, selectedValues: ['Autonomie'] },
    }

    for (let i = 0; i < EXERCISE_DRAFT_LIMIT; i++) {
      await client.post(`${base}/draft`).loginAs(user).json(draft).redirects(0)
    }
    const blockedDraft = await client.post(`${base}/draft`).loginAs(user).json(draft).redirects(0)
    blockedDraft.assertStatus(429)

    const result = await client
      .post(`${base}/result`)
      .loginAs(user)
      .json({
        type: EXERCICE_RESULTS_TYPES.VALUES,
        status: exerciceResultStatusValues.COMPLETED,
        duration: 120,
        data: { selectedValues: ['Autonomie'], peopleExercise: [] },
        plan: [],
      })
      .redirects(0)

    result.assertStatus(302)
    result.assertHeader('location', '/dashboard/candidat/exercises/values/result')
    const saved = await ExerciseResult.query()
      .where('employeeId', employee.id)
      .where('type', EXERCICE_RESULTS_TYPES.VALUES)
      .firstOrFail()
    assert.equal(saved.status, exerciceResultStatusValues.COMPLETED)
  })

  test('le résultat final a son propre quota par compte', async ({ assert, client }) => {
    const { user } = await createCandidate()
    const url = `/dashboard/candidat/exercises/${EXERCICE_RESULTS_TYPES.VALUES}/result`
    const body = {
      type: EXERCICE_RESULTS_TYPES.VALUES,
      status: exerciceResultStatusValues.COMPLETED,
      data: {},
      plan: [],
    }

    for (let i = 0; i < EXERCISE_RESULT_LIMIT; i++) {
      const attempt = await client.post(url).loginAs(user).json(body).redirects(0)
      assert.notEqual(attempt.status(), 429)
    }
    const blocked = await client.post(url).loginAs(user).json(body).redirects(0)
    blocked.assertStatus(429)
  })

  test(`la ${ANALYSIS_RETRY_LIMIT + 1}ᵉ relance d’analyse en une heure renvoie 429, par compte (#225)`, async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate()
    const { user: other } = await createCandidate()
    // Aucun résultat à relancer : le limiteur compte avant le contrôleur.
    const relaunch = (account: User) =>
      client
        .post(`/dashboard/candidat/exercises/${EXERCICE_RESULTS_TYPES.VALUES}/analysis/retry`)
        .header('Accept', 'application/json')
        .loginAs(account)
        .redirects(0)

    for (let i = 0; i < ANALYSIS_RETRY_LIMIT; i++) {
      const attempt = await relaunch(user)
      attempt.assertStatus(404)
    }
    const blocked = await relaunch(user)
    blocked.assertStatus(429)
    const untouched = await relaunch(other)
    assert.equal(untouched.status(), 404)
  })
})

test.group('Rate limiting — dossier ZIP du candidat, #174 (functional)', (group) => {
  group.each.setup(() => truncateDb())

  test(`le ${DOSSIER_DOWNLOAD_LIMIT + 1}ᵉ dossier en une heure renvoie 429, par compte`, async ({
    assert,
    client,
  }) => {
    const advisor = await createAdvisor()
    const other = await createAdvisor()
    // Fiche inexistante : le limiteur compte avant le contrôleur, sans générer de PDF.
    const url = '/dashboard/conseiller/employees/987654321/dossier'

    for (let i = 0; i < DOSSIER_DOWNLOAD_LIMIT; i++) {
      const attempt = await client
        .get(url)
        .loginAs(advisor)
        .header('Accept', 'application/json')
        .header('X-Forwarded-For', `203.0.113.${i + 1}`)
        .redirects(0)
      assert.notEqual(attempt.status(), 429)
    }

    const blocked = await client
      .get(url)
      .loginAs(advisor)
      .header('Accept', 'application/json')
      .header('X-Forwarded-For', '198.51.100.42')
      .redirects(0)
    blocked.assertStatus(429)

    const free = await client
      .get(url)
      .loginAs(other)
      .header('Accept', 'application/json')
      .header('X-Forwarded-For', '198.51.100.42')
      .redirects(0)
    assert.notEqual(free.status(), 429)
  })
})

/**
 * Endpoints coûteux (#177) : export PDF de la synthèse et sa relance (rendu +
 * dépôt Cloudinary) et dépôt de documents (quota Cloudinary, plafond contourné
 * en déposant puis supprimant). Le dossier ZIP a son propre limiteur, plus
 * strict (`throttleDossierDownload`, #174, ci-dessus). Quota par compte : la
 * requête est comptée avant le contrôleur, d'où des fiches inexistantes (404)
 * ou un dépôt sans fichier (erreur de validation) — aucun rendu ni envoi.
 */
test.group('Rate limiting — export PDF et documents, #177 (functional)', (group) => {
  group.each.setup(() => truncateDb())

  const MISSING_EMPLOYEE = 999_999

  async function exhaust(
    assert: { notEqual: (a: unknown, b: unknown) => void },
    limit: number,
    send: (i: number) => Promise<{ status: () => number }>
  ) {
    for (let i = 0; i < limit; i++) {
      const attempt = await send(i)
      assert.notEqual(attempt.status(), 429)
    }
  }

  test(`POST …/synthesis/pdf : le ${PDF_EXPORT_LIMIT + 1}ᵉ export en une minute renvoie 429, par compte`, async ({
    assert,
    client,
  }) => {
    const advisor = await createAdvisor()
    const other = await createAdvisor()
    const url = `/dashboard/conseiller/employees/${MISSING_EMPLOYEE}/synthesis/pdf`

    await exhaust(assert, PDF_EXPORT_LIMIT, (i) =>
      client
        .post(url)
        .loginAs(advisor)
        .header('X-Forwarded-For', `203.0.113.${i + 1}`)
        .redirects(0)
    )

    const blocked = await client.post(url).loginAs(advisor).redirects(0)
    blocked.assertStatus(429)
    assert.exists(blocked.header('retry-after'))

    const free = await client.post(url).loginAs(other).redirects(0)
    assert.notEqual(free.status(), 429)
  })

  test('export et relance (conseiller), export candidat : quota PDF par compte', async ({
    assert,
    client,
  }) => {
    const advisor = await createAdvisor()
    const base = `/dashboard/conseiller/employees/${MISSING_EMPLOYEE}`
    const urls = [`${base}/synthesis/pdf`, `${base}/synthesis/pdf/1/retry`]

    await exhaust(assert, PDF_EXPORT_LIMIT, (i) =>
      client
        .post(urls[i % urls.length])
        .loginAs(advisor)
        .redirects(0)
    )
    const blocked = await client.post(`${base}/synthesis/pdf/1/retry`).loginAs(advisor).redirects(0)
    blocked.assertStatus(429)

    // Quota PDF épuisé : le dossier ZIP garde son propre compteur (#174).
    const dossier = await client
      .get(`${base}/dossier`)
      .loginAs(advisor)
      .header('Accept', 'application/json')
      .redirects(0)
    assert.notEqual(dossier.status(), 429)

    const { user } = await createCandidate()
    await exhaust(assert, PDF_EXPORT_LIMIT, () =>
      client.post('/dashboard/candidat/synthesis/pdf').loginAs(user).redirects(0)
    )
    const candidateBlocked = await client
      .post('/dashboard/candidat/synthesis/pdf')
      .loginAs(user)
      .redirects(0)
    candidateBlocked.assertStatus(429)
  })

  test(`POST …/documents : le ${DOCUMENT_UPLOAD_LIMIT + 1}ᵉ dépôt en une minute renvoie 429 (candidat)`, async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate()

    await exhaust(assert, DOCUMENT_UPLOAD_LIMIT, () =>
      client.post('/dashboard/candidat/documents').loginAs(user).redirects(0)
    )

    const blocked = await client.post('/dashboard/candidat/documents').loginAs(user).redirects(0)
    blocked.assertStatus(429)
    assert.exists(blocked.header('retry-after'))
  })

  test('POST …/documents côté conseiller : 429 au-delà du quota, compteur distinct du PDF', async ({
    assert,
    client,
  }) => {
    const advisor = await createAdvisor()
    const base = `/dashboard/conseiller/employees/${MISSING_EMPLOYEE}`

    await exhaust(assert, DOCUMENT_UPLOAD_LIMIT, () =>
      client.post(`${base}/documents`).loginAs(advisor).redirects(0)
    )
    const blocked = await client.post(`${base}/documents`).loginAs(advisor).redirects(0)
    blocked.assertStatus(429)

    // Quota de dépôt épuisé : l'export PDF garde son propre compteur.
    const pdf = await client.post(`${base}/synthesis/pdf`).loginAs(advisor).redirects(0)
    assert.notEqual(pdf.status(), 429)
  })
})
