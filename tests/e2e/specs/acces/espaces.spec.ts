import { expect, test } from '../../fixtures.js'
import type { E2eAccount } from '../../support/harness_client.js'

test.describe('cloisonnement des espaces', () => {
  test('un rôle ne voit pas l’espace d’un autre', async ({
    page,
    harness,
    loginAs,
    signOutBrowser,
  }) => {
    const accounts = await harness.scenario('one-per-role')
    const forbidden: [E2eAccount, string][] = [
      [accounts.candidate, '/dashboard/conseiller'],
      [accounts.candidate, '/dashboard/super-admin'],
      [accounts.advisor, '/dashboard/super-admin'],
      [accounts.advisor, '/dashboard/candidat'],
      [accounts.admin, '/dashboard/super-admin'],
    ]

    for (const [account, path] of forbidden) {
      await signOutBrowser()
      await loginAs(account, path)
      await expect(
        page.getByRole('heading', { name: 'Accès refusé' }),
        `${account.role} sur ${path}`
      ).toBeVisible()
    }
  })
})
