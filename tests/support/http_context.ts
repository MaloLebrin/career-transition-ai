import type { HttpContext } from '@adonisjs/core/http'

/**
 * Faux `HttpContext` pour les specs unit de middleware (repris de boat-management).
 *
 * Un middleware ne consomme qu'une poignée de propriétés du contexte — les
 * fournir en littéral évite de démarrer un serveur HTTP pour tester une
 * redirection ou un refus.
 *
 * Le contexte **enregistre** ce qu'on lui fait (redirections, refus, appels
 * d'authentification) au lieu de l'exécuter : les assertions portent sur ces
 * journaux, ce qui rend visible aussi bien ce qui a été fait que ce qui ne
 * l'a pas été.
 *
 * Les journaux sont des **références vivantes**, jamais des accesseurs : un
 * spec les déstructure (`const { ctx, redirects } = makeCtx()`), ce qui
 * figerait la valeur d'un getter au moment de la déstructuration.
 */

export interface FakeCtxOptions {
  /** Utilisateur exposé par `ctx.auth.user` (et `getUserOrFail()`). */
  user?: unknown
  /** Réponse de `auth.use(guard).check()` et de `auth.check()`. */
  authenticated?: boolean
  /** Garde par défaut, tel que `ctx.auth.defaultGuard` l'expose. */
  defaultGuard?: string
  /** Erreur levée par `auth.authenticateUsing()`. */
  authenticateError?: Error
  /** Verbe HTTP renvoyé par `ctx.request.method()`. */
  method?: string
  /** En-têtes de la requête (clés en minuscules), lus par `request.header()`. */
  headers?: Record<string, string>
  /** Valeurs lues par `session.get()`. */
  session?: Record<string, unknown>
}

export interface FakeRedirect {
  target: string
  /** 2ᵉ argument de `response.redirect(target, forwardQs)`. */
  forwardQs?: boolean
}

export interface FakeCtx {
  ctx: HttpContext
  /** Cibles passées à `response.redirect()`, dans l'ordre. */
  redirects: string[]
  /** Idem, avec le report de query string. */
  redirectCalls: FakeRedirect[]
  /** Corps passés à `response.forbidden()`. */
  forbidden: unknown[]
  /** Corps passés à `response.unauthorized()` (`undefined` si appelé sans argument). */
  unauthorized: unknown[]
  /** Gardes passées à `auth.use()`. */
  checkedGuards: Array<string | undefined>
  /** Arguments reçus par `auth.authenticateUsing()`. */
  authenticateCalls: Array<{ guards: unknown; options: unknown }>
  /** Compteur d'appels à `auth.check()` — objet mutable, pas un nombre figé. */
  authChecks: { count: number }
  /** Compteur d'appels à `auth.use(garde).logout()`. */
  logouts: { count: number }
  /** Messages passés à `session.flash(key, value)`, dans l'ordre. */
  flashed: Array<{ key: string; value: unknown }>
  /** Clés passées à `session.forget(key)`, dans l'ordre. */
  forgotten: string[]
  /** Nombre d'appels à `session.reflash()`. */
  reflashes: { count: number }
  /** Statuts posés par `response.status()`. */
  statuses: number[]
  /** Corps passés à `response.status(...).send()`. */
  sent: unknown[]
  /** Appels à `inertia.render(component, props)`. */
  rendered: Array<{ component: string; props: unknown }>
}

export function makeCtx(options: FakeCtxOptions = {}): FakeCtx {
  const redirects: string[] = []
  const redirectCalls: FakeRedirect[] = []
  const forbidden: unknown[] = []
  const unauthorized: unknown[] = []
  const checkedGuards: Array<string | undefined> = []
  const authenticateCalls: Array<{ guards: unknown; options: unknown }> = []
  const authChecks = { count: 0 }
  const logouts = { count: 0 }
  const flashed: Array<{ key: string; value: unknown }> = []
  const forgotten: string[] = []
  const reflashes = { count: 0 }
  const statuses: number[] = []
  const sent: unknown[] = []
  const rendered: Array<{ component: string; props: unknown }> = []

  const ctx = {
    request: {
      method: () => options.method ?? 'GET',
      header: (name: string) => options.headers?.[name.toLowerCase()],
    },
    inertia: {
      render: (component: string, props: unknown) => {
        rendered.push({ component, props })
        return `inertia:${component}`
      },
    },
    session: {
      get: (key: string) => options.session?.[key],
      flash: (key: string, value: unknown) => {
        flashed.push({ key, value })
      },
      reflash: () => {
        reflashes.count += 1
      },
      forget: (key: string) => {
        forgotten.push(key)
      },
    },
    auth: {
      defaultGuard: options.defaultGuard ?? 'web',
      user: options.user,
      getUserOrFail: () => options.user,
      check: async () => {
        authChecks.count++
        return options.authenticated ?? false
      },
      use: (guard?: string) => {
        checkedGuards.push(guard)
        return {
          check: async () => options.authenticated ?? false,
          logout: async () => {
            logouts.count++
          },
        }
      },
      authenticateUsing: async (guards: unknown, authOptions: unknown) => {
        authenticateCalls.push({ guards, options: authOptions })
        if (options.authenticateError) throw options.authenticateError
      },
    },
    response: {
      redirect: (target: string, forwardQs?: boolean) => {
        redirects.push(target)
        redirectCalls.push({ target, forwardQs })
      },
      status: (code: number) => {
        statuses.push(code)
        return {
          send: (body: unknown) => {
            sent.push(body)
          },
        }
      },
      forbidden: (body?: unknown) => {
        forbidden.push(body)
      },
      unauthorized: (body?: unknown) => {
        unauthorized.push(body)
      },
    },
  } as never as HttpContext

  return {
    ctx,
    redirects,
    redirectCalls,
    forbidden,
    unauthorized,
    checkedGuards,
    authenticateCalls,
    authChecks,
    logouts,
    flashed,
    forgotten,
    reflashes,
    statuses,
    sent,
    rendered,
  }
}

/** `next()` de middleware qui compte ses appels. */
export function makeNext() {
  const calls = { count: 0 }
  const next = async () => {
    calls.count++
  }
  return { next, calls }
}
