import { expect, test } from '../../fixtures.js'
import type { E2eAccount } from '../../support/harness_client.js'

const SPACES = {
  candidate: '/dashboard/candidat',
  advisor: '/dashboard/conseiller',
  superAdmin: '/dashboard/super-admin',
} as const

test.describe('cloisonnement des espaces', () => {
  test('chaque rôle n’ouvre que son espace, un invité aucun', async ({
    page,
    harness,
    loginAs,
    signOutBrowser,
  }) => {
    const accounts = await harness.scenario('one-per-role')
    const { expert } = await harness.scenario('platform-chat')
    const allowed: [E2eAccount, string][] = [
      [accounts.candidate, SPACES.candidate],
      [accounts.b2c, SPACES.candidate],
      [accounts.advisor, SPACES.advisor],
      [accounts.admin, SPACES.advisor],
      [expert, SPACES.advisor],
      [accounts.superAdmin, SPACES.superAdmin],
    ]

    for (const [account, own] of allowed) {
      await signOutBrowser()
      await loginAs(account, own)
      const others = Object.values(SPACES).filter((space) => space !== own)
      const responses = await Promise.all([own, ...others].map((space) => page.request.get(space)))
      const statuses = responses.map((response) => response.status())
      expect(statuses, `${account.role} : ${own}, puis ${others.join(', ')}`).toEqual([
        200, 403, 403,
      ])
    }

    await page.goto(SPACES.candidate)
    await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible()

    await signOutBrowser()
    for (const space of Object.values(SPACES)) {
      await page.goto(space)
      await expect(page).toHaveURL(/\/auth\/login/)
    }
  })
})
