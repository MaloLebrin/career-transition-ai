import PasswordResetToken from '#models/password_reset_token'
import User from '#models/user'
import { installConfigOverrides } from './config_overrides.js'
import { clearOutbox, captureOutgoingMails, mailsFor } from './mail_outbox.js'
import { SCENARIOS, SCENARIO_NAMES } from './scenarios.js'
import { swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import { swapFakeAiProvider } from '#tests/support/fake_ai_provider'
import { type FakeStripeGateway, swapFakeStripe } from '#tests/support/fake_stripe'
import { RATE_LIMIT_CLIENT_NETWORK } from '../support/protocol.js'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import router from '@adonisjs/core/services/router'
import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
// Augmentation `HttpContext.auth` (chargée par le kernel au runtime).
import type {} from '@adonisjs/auth/initialize_auth_middleware'

/** Préfixe des routes de pilotage : jamais servi par `bin/server.ts`. */
export const E2E_PREFIX = '/__e2e'

let stripe: FakeStripeGateway

/**
 * Remet les compteurs à zéro, sauf ceux des adresses réservées aux specs de limitation de débit :
 * chaque spec appelle cette remise à zéro, qui effacerait sinon un quota qu'un autre worker est en
 * train d'épuiser. Les clés portent l'IP du client (`start/limiter.ts`).
 */
async function clearRateLimits() {
  await db.from('rate_limits').whereNot('key', 'like', `%${RATE_LIMIT_CLIENT_NETWORK}%`).delete()
}

/**
 * Les routes de pilotage sont appelées par le `request` de Playwright, sans
 * jeton CSRF : on les ajoute aux exceptions du garde (même tableau que celui
 * lu par le middleware shield à chaque requête).
 */
function exemptFromCsrf(patterns: string[]) {
  const csrf = app.config.get<{ exceptRoutes?: unknown }>('shield.csrf')
  if (!Array.isArray(csrf.exceptRoutes)) {
    throw new Error('shield.csrf.exceptRoutes doit être un tableau pour le harnais E2E')
  }
  csrf.exceptRoutes.push(...patterns)
}

function registerRoutes() {
  router
    .group(() => {
      /**
       * Sonde de démarrage de Playwright (`webServer.url`) : 503 tant que l'app
       * n'a pas fini `ready()` — où `@adonisjs/vite` crée son serveur de dev,
       * après l'ouverture du port. Sans cela, specs et préchauffage pouvaient
       * partir avant Vite (modules en 404, pages non hydratées, #179).
       */
      router.get('/ping', async ({ response }) => {
        const { Vite } = await import('@adonisjs/vite')
        const vite = await app.container.make(Vite)
        if (!app.isReady || !vite.getDevServer()) {
          return response.serviceUnavailable({ ok: false })
        }
        return { ok: true }
      })

      /** Vide la boîte mail et les compteurs de rate limiting. */
      router.post('/reset', async () => {
        clearOutbox()
        await clearRateLimits()
        return { ok: true }
      })

      router.post('/rate-limits/clear', async () => {
        await clearRateLimits()
        return { ok: true }
      })

      router.post('/scenarios/:name', async ({ params, request, response }: HttpContext) => {
        const scenario = SCENARIOS[params.name]
        if (!scenario) {
          return response.notFound({
            message: `Scénario inconnu : ${params.name}`,
            known: SCENARIO_NAMES,
          })
        }
        return scenario(request.body())
      })

      /**
       * Connexion rapide : ouvre la session web du compte puis redirige. Les
       * specs d'authentification passent, elles, par le vrai formulaire.
       */
      router.get('/login', async ({ request, response, auth }: HttpContext) => {
        const email = String(request.input('email') ?? '').toLowerCase()
        const user = await User.findBy('email', email)
        if (!user) return response.notFound({ message: `Compte inconnu : ${email}` })
        await auth.use('web').login(user)
        return response.redirect(String(request.input('redirect') ?? '/dashboard'))
      })

      router.get('/mails', ({ request }: HttpContext) => mailsFor(request.input('to')))

      /** Fait expirer les liens de réinitialisation du compte (validité réelle : 1 h). */
      router.post('/password-resets/expire', async ({ request, response }: HttpContext) => {
        const user = await User.findBy('email', String(request.input('email') ?? '').toLowerCase())
        if (!user) return response.notFound({ message: 'Compte inconnu' })
        await PasswordResetToken.query()
          .where('user_id', user.id)
          .update({ expiresAt: DateTime.now().minus({ minutes: 1 }).toSQL() })
        return { ok: true }
      })

      /** Simule le paiement de la session Stripe (fake) ; rend l'URL de retour. */
      router.post('/stripe/sessions/:id/pay', ({ params, response }: HttpContext) => {
        const session = stripe.sessions.get(params.id)
        if (!session) return response.notFound({ message: `Session inconnue : ${params.id}` })
        stripe.pay(params.id)
        return {
          successUrl: session.input.successUrl.replace('{CHECKOUT_SESSION_ID}', params.id),
          paymentIntentId: session.paymentIntentId,
        }
      })

      /** Paiement différé : page validée par le client, encaissement encore attendu (#211). */
      router.post('/stripe/sessions/:id/complete-unpaid', ({ params, response }: HttpContext) => {
        if (!stripe.sessions.has(params.id)) {
          return response.notFound({ message: `Session inconnue : ${params.id}` })
        }
        stripe.completeUnpaid(params.id)
        return { completed: params.id }
      })

      /** Simule l'expiration de la session Stripe (fake), sans prévenir l'application. */
      router.post('/stripe/sessions/:id/expire', ({ params, response }: HttpContext) => {
        if (!stripe.sessions.has(params.id)) {
          return response.notFound({ message: `Session inconnue : ${params.id}` })
        }
        stripe.expire(params.id)
        return { expired: params.id }
      })

      router.get('/stripe/sessions/last', () => ({ id: stripe.lastSessionId() }))
    })
    .prefix(E2E_PREFIX)

  exemptFromCsrf([
    `${E2E_PREFIX}/reset`,
    `${E2E_PREFIX}/rate-limits/clear`,
    `${E2E_PREFIX}/scenarios/:name`,
    `${E2E_PREFIX}/password-resets/expire`,
    `${E2E_PREFIX}/stripe/sessions/:id/pay`,
    `${E2E_PREFIX}/stripe/sessions/:id/expire`,
    `${E2E_PREFIX}/stripe/sessions/:id/complete-unpaid`,
  ])
}

/** Installe fakes et routes de pilotage ; appelé par `start.ts` après le boot. */
export async function installE2eHarness(): Promise<void> {
  stripe = swapFakeStripe()
  swapFakeCloudinary()
  swapFakeAiProvider()
  captureOutgoingMails()
  await installConfigOverrides()
  registerRoutes()
}
