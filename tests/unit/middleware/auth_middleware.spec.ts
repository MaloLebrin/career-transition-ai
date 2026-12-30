import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { createCandidate } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import AuthMiddleware from '#middleware/auth_middleware'
import { IMPERSONATOR_SESSION_KEY } from '#services/impersonation_service'
import { makeCtx, makeNext } from '#tests/support/http_context'

/**
 * La redirection vers `/auth/login` n'est pas écrite ici : `authenticateUsing()`
 * lève `E_UNAUTHORIZED_ACCESS` et le handler d'exceptions traduit le
 * `loginRoute` en 302. Ce spec vérifie ce qui appartient au middleware : les
 * arguments transmis et l'absence d'appel à la suite en cas d'échec.
 */
test.group('AuthMiddleware', () => {
  test("transmet les gardes et la route de connexion à l'authentificateur", async ({ assert }) => {
    const { ctx, authenticateCalls } = makeCtx()
    const { next, calls } = makeNext()

    await new AuthMiddleware().handle(ctx, next, { guards: ['web'] as never })

    assert.equal(calls.count, 1)
    assert.deepEqual(authenticateCalls, [
      { guards: ['web'], options: { loginRoute: '/auth/login' } },
    ])
  })

  test('transmet des gardes indéfinies pour laisser la garde par défaut', async ({ assert }) => {
    const { ctx, authenticateCalls } = makeCtx()
    const { next } = makeNext()

    await new AuthMiddleware().handle(ctx, next)

    assert.deepEqual(authenticateCalls, [
      { guards: undefined, options: { loginRoute: '/auth/login' } },
    ])
  })

  test("n'exécute pas la route quand l'authentification échoue", async ({ assert }) => {
    const { ctx } = makeCtx({ authenticateError: new Error('E_UNAUTHORIZED_ACCESS') })
    const { next, calls } = makeNext()

    await assert.rejects(() => new AuthMiddleware().handle(ctx, next), 'E_UNAUTHORIZED_ACCESS')

    assert.equal(calls.count, 0)
  })

  test('coupe la session d’un compte désactivé (#73) et renvoie vers la connexion', async ({
    assert,
  }) => {
    const { ctx, logouts, flashed, forgotten, redirects } = makeCtx({
      user: { id: 5, disabledAt: new Date() },
    })
    const { next, calls } = makeNext()

    await new AuthMiddleware().handle(ctx, next)

    assert.equal(calls.count, 0)
    assert.equal(logouts.count, 1)
    assert.deepEqual(redirects, ['/auth/login'])
    assert.equal(flashed[0].key, 'error')
    assert.include(String(flashed[0].value), 'désactivé')
    // Prise d'identité en cours (#143) : la clé ne survit pas à la session coupée.
    assert.deepEqual(forgotten, [IMPERSONATOR_SESSION_KEY])
  })

  test('laisse passer un compte actif', async ({ assert }) => {
    const { ctx, logouts } = makeCtx({ user: { id: 5, disabledAt: null } })
    const { next, calls } = makeNext()

    await new AuthMiddleware().handle(ctx, next)

    assert.equal(calls.count, 1)
    assert.equal(logouts.count, 0)
  })
})

test.group('AuthMiddleware — candidat archivé (#213)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('coupe la session ouverte, message de désactivation prioritaire', async ({ assert }) => {
    const { user, employee } = await createCandidate()
    await employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()

    for (const [disabledAt, message] of [
      [null, 'archivé'],
      [new Date(), 'désactivé'],
    ] as const) {
      const { ctx, logouts, flashed, forgotten, redirects } = makeCtx({
        user: { id: user.id, role: user.role, disabledAt },
      })
      const { next, calls } = makeNext()

      await new AuthMiddleware().handle(ctx, next)

      assert.equal(calls.count, 0)
      assert.equal(logouts.count, 1)
      assert.deepEqual(redirects, ['/auth/login'])
      assert.include(String(flashed[0].value), message)
      assert.deepEqual(forgotten, [IMPERSONATOR_SESSION_KEY])
    }
  })
})
