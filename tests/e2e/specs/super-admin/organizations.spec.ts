import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures.js'
import { MIN_TOUCH_TARGET, pageWidth, phone } from '../../pages/readability.js'

const LIST = '/dashboard/super-admin/organizations'
const listPath = (search: string) => `${LIST}?search=${encodeURIComponent(search)}`
const row = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name })
const deleteDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Supprimer cette organisation ?' })

test.describe('Organisations clientes (#229)', () => {
  test('la modale de suppression se conduit au clavier, puis supprime l’organisation vide', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { superAdmin, prefix, empty } = await harness.scenario('super-admin-organizations')
    await loginAs(superAdmin, listPath(prefix))
    const trigger = row(page, empty).getByRole('button', { name: 'Supprimer' })
    const dialog = deleteDialog(page)

    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toContainText(empty)
    await expect(dialog.getByRole('button', { name: 'Annuler' })).toBeFocused()

    // Le focus tourne dans la modale sans en sortir.
    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('button', { name: 'Supprimer' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('button', { name: 'Fermer' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(dialog.getByRole('button', { name: 'Supprimer' })).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(row(page, empty)).toBeVisible()

    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('button', { name: 'Annuler' })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    await expect(row(page, empty)).toHaveCount(0)
  })

  test('organisation non vide : le refus s’affiche dans la modale', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { superAdmin, prefix, withAdmin } = await harness.scenario('super-admin-organizations')
    await loginAs(superAdmin, listPath(prefix))
    await row(page, withAdmin).getByRole('button', { name: 'Supprimer' }).click()
    const dialog = deleteDialog(page)
    await dialog.getByRole('button', { name: 'Supprimer' }).click()
    await expect(dialog.getByRole('alert')).toBeVisible()
    await dialog.getByRole('button', { name: 'Annuler' }).click()
    await expect(row(page, withAdmin)).toBeVisible()
  })

  test('sans administrateur actif : aucune action de compte, mais les comptes restent accessibles', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { superAdmin, admin, candidate, prefix, withAdmin, withoutAdmin } =
      await harness.scenario('super-admin-organizations')
    await loginAs(superAdmin, listPath(prefix))

    await expect(
      row(page, withAdmin).getByRole('button', { name: 'Envoyer un lien de réinitialisation' })
    ).toBeVisible()
    const orphan = row(page, withoutAdmin)
    await expect(orphan).toContainText('Aucun administrateur actif')
    await expect(orphan.getByRole('button')).toHaveText(['Supprimer'])

    await orphan.getByRole('link', { name: `Voir les comptes de ${withoutAdmin}` }).click()
    await expect(page.getByRole('heading', { level: 1, name: withoutAdmin })).toBeVisible()
    await page.getByRole('link', { name: 'Gérer ces comptes' }).click()
    await expect(page).toHaveURL(/super-admin\/users\?search=/)
    await expect(page.getByText(candidate.email)).toBeVisible()
    await expect(page.getByText(admin.email)).toHaveCount(0)
  })

  test.describe('à 320 px', () => {
    test.use(phone(320))

    test('la liste, la modale et la fiche tiennent dans l’écran', async ({
      page,
      harness,
      loginAs,
    }) => {
      const { superAdmin, prefix, withoutAdmin } = await harness.scenario(
        'super-admin-organizations'
      )
      await loginAs(superAdmin, listPath(prefix))
      expect(await pageWidth(page)).toBe(320)

      // Les actions s'atteignent en faisant défiler le tableau.
      await row(page, withoutAdmin).getByRole('button', { name: 'Supprimer' }).tap()
      const dialog = deleteDialog(page)
      await expect(dialog.getByRole('button', { name: 'Fermer' })).toBeInViewport({ ratio: 1 })
      // Boutons empilés : ils gardent leur hauteur de cible tactile.
      for (const name of ['Annuler', 'Supprimer']) {
        const button = dialog.getByRole('button', { name })
        await expect(button).toBeInViewport({ ratio: 1 })
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET)
      }
      await dialog.getByRole('button', { name: 'Annuler' }).tap()

      await row(page, withoutAdmin).getByRole('link', { name: withoutAdmin, exact: true }).tap()
      await expect(page.getByRole('link', { name: 'Gérer ces comptes' })).toBeVisible()
      expect(await pageWidth(page)).toBe(320)
    })
  })
})
