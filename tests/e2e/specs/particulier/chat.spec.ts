import { expect, test } from '../../fixtures.js'

/** Chat candidat ↔ expert, côté équipe de la plateforme : départ d'un expert (#216). */
test('l’admin retire l’accès d’un expert : sa conversation revient dans la file, un collègue la prend', async ({
  harness,
  loginAs,
  otherBrowser,
  page,
}) => {
  const { admin, expert, colleague, candidate } = await harness.scenario('platform-chat', {
    followed: true,
  })
  await loginAs(admin, '/dashboard/conseiller/settings')
  const member = page
    .locator('div')
    .filter({ hasText: expert.email })
    .filter({ has: page.getByRole('button', { name: 'Réassigner' }) })
    .last()
  await member.getByRole('button', { name: 'Retirer l’accès' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Retirer l’accès' }).click()
  await expect(member.getByText('Accès retiré')).toBeVisible()
  await expect(member.getByText('1 candidat à réassigner')).toBeVisible()

  await otherBrowser.loginAs(colleague, '/dashboard/conseiller/chat')
  const row = otherBrowser.page
    .getByRole('link')
    .filter({ hasText: `Candidat #${candidate.employeeId}` })
  await expect(row).toContainText('File d’attente')
  await row.click()
  await otherBrowser.page.getByRole('button', { name: 'Prendre' }).click()
  await expect(otherBrowser.page.getByText('Conversation prise en charge.')).toBeVisible()
  await expect(otherBrowser.page.getByRole('button', { name: 'Prendre' })).toBeHidden()
})

test('l’admin transfère puis libère une conversation, avec confirmation', async ({
  harness,
  loginAs,
  page,
}) => {
  const { admin, expert, colleague, conversationId } = await harness.scenario('platform-chat')
  await loginAs(admin, `/dashboard/conseiller/chat/${conversationId}`)
  const management = page.getByRole('region', { name: 'Gestion de la conversation' })
  await expect(management).toContainText(`Suivie par ${expert.name}`)

  await management
    .getByLabel('Transférer la conversation à')
    .selectOption({ value: String(colleague.id) })
  await management.getByRole('button', { name: 'Transférer' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Transférer' }).click()
  await expect(management).toContainText(`Suivie par ${colleague.name}`)

  await management.getByRole('button', { name: 'Libérer' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Libérer' }).click()
  await expect(management).toContainText('Dans la file d’attente')
})
