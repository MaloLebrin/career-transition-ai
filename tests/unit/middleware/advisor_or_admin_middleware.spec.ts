import { test } from '@japa/runner'
import AdvisorOrAdminMiddleware from '#middleware/advisor_or_admin_middleware'
import { makeCtx, makeNext } from '#tests/support/http_context'
import { USERS_ROLES } from '#shared/types/advisor/roles'

const FORBIDDEN = { message: 'Accès réservé aux conseillers.' }

/**
 * Le middleware s'appuie sur `isConseillerDashboardRole()` : advisor, admin et
 * expert. Le super admin dispose d'un espace dédié et en est **exclu**.
 */
test.group('AdvisorOrAdminMiddleware', () => {
  for (const role of [USERS_ROLES.ADVISOR, USERS_ROLES.ADMIN, USERS_ROLES.EXPERT]) {
    test(`laisse passer le rôle ${role}`, async ({ assert }) => {
      const { ctx, forbidden } = makeCtx({ user: { id: 1, role } })
      const { next, calls } = makeNext()

      await new AdvisorOrAdminMiddleware().handle(ctx, next)

      assert.equal(calls.count, 1)
      assert.deepEqual(forbidden, [])
    })
  }

  for (const role of [USERS_ROLES.EMPLOYEE, USERS_ROLES.SUPER_ADMIN]) {
    test(`refuse le rôle ${role}`, async ({ assert }) => {
      const { ctx, forbidden } = makeCtx({ user: { id: 1, role } })
      const { next, calls } = makeNext()

      await new AdvisorOrAdminMiddleware().handle(ctx, next)

      assert.equal(calls.count, 0)
      assert.deepEqual(forbidden, [FORBIDDEN])
    })
  }

  test('refuse une requête sans utilisateur', async ({ assert }) => {
    const { ctx, forbidden } = makeCtx()
    const { next, calls } = makeNext()

    await new AdvisorOrAdminMiddleware().handle(ctx, next)

    assert.equal(calls.count, 0)
    assert.deepEqual(forbidden, [FORBIDDEN])
  })

  test('allowExpert: false refuse l’expert et laisse passer advisor et admin (#181)', async ({
    assert,
  }) => {
    const decisions = await Promise.all(
      [USERS_ROLES.ADVISOR, USERS_ROLES.ADMIN, USERS_ROLES.EXPERT, USERS_ROLES.SUPER_ADMIN].map(
        async (role) => {
          const { ctx, forbidden } = makeCtx({ user: { id: 1, role } })
          const { next, calls } = makeNext()
          await new AdvisorOrAdminMiddleware().handle(ctx, next, { allowExpert: false })
          return [role, calls.count, forbidden.length]
        }
      )
    )

    assert.deepEqual(decisions, [
      [USERS_ROLES.ADVISOR, 1, 0],
      [USERS_ROLES.ADMIN, 1, 0],
      [USERS_ROLES.EXPERT, 0, 1],
      [USERS_ROLES.SUPER_ADMIN, 0, 1],
    ])
  })
})
