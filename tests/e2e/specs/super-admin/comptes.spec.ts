import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'
import { LoginPage } from '../../pages/login_page.js'
import { uniqueEmail } from '../../support/data.js'

const usersPath = (search: string) =>
  `/dashboard/super-admin/users?${new URLSearchParams({ search })}`

test('il crée un compte qui s’active par e-mail, puis le corrige', async ({
  page,
  harness,
  loginAs,
  otherBrowser,
}) => {
  const { superAdmin, empty, prefix } = await harness.scenario('super-admin-organizations')
  const email = uniqueEmail('administrateur')
  await loginAs(superAdmin, usersPath(email))
  await page.getByRole('button', { name: 'Créer un utilisateur' }).click()
  const dialog = page.getByRole('dialog', { name: 'Nouvel utilisateur' })
  await field(dialog, 'Nom complet').fill('Sacha Petit')
  await field(dialog, 'Email').fill(email)
  await dialog.getByRole('combobox', { name: /Organisation/ }).selectOption(empty)
  await dialog.getByRole('combobox', { name: /Rôle/ }).selectOption({ label: 'Admin orga' })
  await dialog.getByRole('button', { name: 'Créer et inviter' }).click()
  await expect(dialog).toHaveCount(0)
  await visit(page, usersPath(email))
  const row = page.getByRole('row').filter({ hasText: email })
  await expect(row).toContainText('En attente')

  const invited = otherBrowser.page
  await visit(invited, await harness.linkPath(email, '/onboarding/'))
  await field(invited, 'Mot de passe').fill('mon-secret-2026')
  await field(invited, 'Confirmer le mot de passe').fill('mon-secret-2026')
  await invited.getByRole('button', { name: /Créer mon mot de passe/ }).click()
  await expect(invited).toHaveURL(/\/dashboard\/conseiller/)

  await visit(page, usersPath(email))
  await expect(row).toContainText('Actif')
  await row.getByRole('button', { name: 'Modifier', exact: true }).click()
  const form = page.getByRole('form', { name: 'Modifier Sacha Petit' })
  await field(form, 'Nom').fill(`Sacha ${prefix}`)
  await form.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(row).toContainText(`Sacha ${prefix}`)
})

test('il désactive puis réactive un compte : la session ouverte est coupée', async ({
  page,
  harness,
  loginAs,
  otherBrowser,
}) => {
  const { superAdmin, advisor } = await harness.scenario('one-per-role')
  const theirs = otherBrowser.page
  await otherBrowser.loginAs(advisor, '/dashboard/conseiller')
  await loginAs(superAdmin, usersPath(advisor.email))
  const row = page.getByRole('row').filter({ hasText: advisor.email })
  await row.getByRole('button', { name: 'Désactiver' }).click()
  await page
    .getByRole('dialog', { name: 'Désactiver ce compte ?' })
    .getByRole('button', { name: 'Désactiver' })
    .click()
  await expect(row).toContainText('Désactivé')

  await visit(theirs, '/dashboard/conseiller/employees')
  await expect(theirs).toHaveURL(/\/auth\/login$/)
  await expect(theirs.getByText(/Ce compte est désactivé/).first()).toBeVisible()

  await row.getByRole('button', { name: 'Réactiver' }).click()
  await expect(row).toContainText('Actif')
  await new LoginPage(theirs).login(advisor)
  await expect(theirs).toHaveURL(/\/dashboard\/conseiller/)
})

test('« en tant que » : il voit l’espace du cabinet, puis revient à son compte', async ({
  page,
  harness,
  loginAs,
}) => {
  const { superAdmin, admin, prefix, withAdmin } = await harness.scenario(
    'super-admin-organizations'
  )
  await loginAs(
    superAdmin,
    `/dashboard/super-admin/organizations?${new URLSearchParams({ search: prefix })}`
  )
  await page
    .getByRole('row')
    .filter({ hasText: withAdmin })
    .getByRole('button', { name: 'Impersonation' })
    .click()
  await expect(page).toHaveURL(/\/dashboard\/conseiller/)
  const banner = page.getByRole('status').filter({ hasText: admin.name })
  await expect(banner).toBeVisible()
  const refused = await page.request.get('/dashboard/super-admin/users')
  expect(refused.status()).toBe(403)

  await banner.getByRole('button', { name: 'Revenir à mon compte' }).click()
  await expect(page).toHaveURL(/\/dashboard\/super-admin/)
  await expect(banner).toHaveCount(0)
  await visit(page, usersPath(admin.email))
  await expect(page.getByRole('row').filter({ hasText: admin.email })).toBeVisible()
})
