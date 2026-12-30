import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures.js'
import { visit } from '../../pages/hydration.js'
import { MIN_TOUCH_TARGET, pageWidth, phone } from '../../pages/readability.js'

/** Expert d'un particulier (#236) : le super admin le remplace ou le retire. */

const LIST = '/dashboard/super-admin/b2c'
const row = (page: Page, email: string) => page.getByRole('row').filter({ hasText: email })

test('changer d’expert puis le retirer : la conversation suit', async ({
  harness,
  loginAs,
  otherBrowser,
  page,
}) => {
  const { expert, colleague, candidate, conversationId } = await harness.scenario('platform-chat', {
    followed: true,
  })
  const { superAdmin } = await harness.scenario('super-admin')
  const chat = `/dashboard/conseiller/chat/${conversationId}`
  const record = `/dashboard/conseiller/employees/${candidate.employeeId}`

  await loginAs(superAdmin, LIST)
  const candidateRow = row(page, candidate.email)
  await expect(candidateRow).toContainText(expert.name!)
  await candidateRow.getByRole('button', { name: /^Changer l’expert/ }).click()
  const change = page.getByRole('dialog', { name: 'Changer d’expert' })
  await change.getByLabel('Nouvel expert').selectOption({ value: String(colleague.id) })
  await change.getByRole('button', { name: 'Changer d’expert' }).click()
  await expect(change).toBeHidden()
  await expect(candidateRow).toContainText(colleague.name!)

  // L'ancien expert n'a plus rien, le nouveau a la fiche et l'historique.
  await otherBrowser.loginAs(expert, '/dashboard/conseiller/chat')
  for (const path of [chat, record]) {
    const denied = await otherBrowser.page.request.get(path)
    expect(denied.status()).toBe(404)
  }
  await otherBrowser.page.goto('about:blank')
  await otherBrowser.page.context().clearCookies()
  await otherBrowser.loginAs(colleague, chat)
  await expect(otherBrowser.page.getByText('Bonjour, par où commencer mon projet ?')).toBeVisible()

  // Retrait : « Annuler » ne fait rien, la confirmation rend la conversation à la file.
  await candidateRow.getByRole('button', { name: /^Retirer l’expert/ }).click()
  const remove = page.getByRole('dialog', { name: 'Retirer l’expert ?' })
  await expect(remove.getByRole('button', { name: 'Annuler' })).toBeFocused()
  await remove.getByRole('button', { name: 'Annuler' }).click()
  await expect(candidateRow).toContainText(colleague.name!)
  await candidateRow.getByRole('button', { name: /^Retirer l’expert/ }).click()
  await remove.getByRole('button', { name: 'Retirer l’expert' }).click()
  await expect(remove).toBeHidden()
  await expect(candidateRow).not.toContainText(colleague.name!)

  await visit(otherBrowser.page, '/dashboard/conseiller/chat')
  await expect(
    otherBrowser.page.getByRole('link').filter({ hasText: `Candidat #${candidate.employeeId}` })
  ).toContainText('File d’attente')
})

test.describe('à 320 px', () => {
  test.use(phone(320))

  test('le tableau défile dans sa carte, la modale tient dans l’écran', async ({
    harness,
    loginAs,
    page,
  }) => {
    const { candidate } = await harness.scenario('b2c-with-expert')
    const { superAdmin } = await harness.scenario('super-admin')
    await loginAs(superAdmin, LIST)
    expect(await pageWidth(page)).toBe(320)

    await row(page, candidate.email)
      .getByRole('button', { name: /^Retirer l’expert/ })
      .tap()
    const dialog = page.getByRole('dialog', { name: 'Retirer l’expert ?' })
    for (const name of ['Annuler', 'Retirer l’expert']) {
      const button = dialog.getByRole('button', { name })
      await button.scrollIntoViewIfNeeded()
      await expect(button).toBeInViewport({ ratio: 1 })
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET)
    }
    expect(await pageWidth(page)).toBe(320)
  })
})
