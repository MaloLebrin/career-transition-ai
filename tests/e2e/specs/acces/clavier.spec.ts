import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../../fixtures.js'
import { visit } from '../../pages/hydration.js'
import { MIN_TOUCH_TARGET, pageWidth, phone } from '../../pages/readability.js'

const USERS = '/dashboard/super-admin/users'

/** Un tour complet au clavier dans chaque sens : le focus ne quitte jamais la fenêtre. */
async function expectFocusTrapped(page: Page, dialog: Locator) {
  const presses = (await dialog.locator('button, input, select').count()) + 2
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let press = 0; press < presses; press++) {
      await page.keyboard.press(key)
      await expect(dialog.locator(':focus')).toHaveCount(1)
    }
  }
}

/** Ouvre au clavier, contrôle le focus initial et le piège, puis ferme par Échap. */
async function expectKeyboardDialog(
  page: Page,
  trigger: Locator,
  { name, focused }: { name: string; focused: (dialog: Locator) => Locator }
) {
  await trigger.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name })
  await expect(focused(dialog)).toBeFocused()
  await expectFocusTrapped(page, dialog)

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
}

async function expectTouchTargets(buttons: Locator[]) {
  for (const button of buttons) {
    await expect(button).toBeVisible()
    await expect
      .poll(async () => (await button.boundingBox())!.height)
      .toBeGreaterThanOrEqual(MIN_TOUCH_TARGET)
  }
}

test.describe('parcours au clavier (#243)', () => {
  test('la liste des candidats s’ouvre au clavier, focus visible', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { advisor } = await harness.scenario('advisor-with-candidates', { count: 2 })
    await loginAs(advisor, '/dashboard/conseiller/employees')

    const table = page.getByRole('table')
    await expect(table.getByRole('link')).toHaveCount(2)
    const zoe = table.getByRole('link', { name: 'Zoé Lambert' })
    // Dernier contrôle avant le tableau, puis Tab jusqu'au lien : rien ne s'interpose que l'autre ligne.
    await page.getByRole('combobox').last().focus()
    await expect(async () => {
      await page.keyboard.press('Tab')
      await expect(zoe).toBeFocused({ timeout: 100 })
    }).toPass()
    expect(await zoe.evaluate((link) => getComputedStyle(link).outlineStyle)).toBe('solid')

    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/dashboard\/conseiller\/employees\/\d+$/)
    await expect(page.getByRole('heading', { name: 'Zoé Lambert' })).toBeVisible()
    // Une seule visite : un retour suffit pour revenir à la liste.
    await page.goBack()
    await expect(page).toHaveURL(/\/dashboard\/conseiller\/employees$/)
  })

  test('fenêtres : focus initial, piège, Échap et retour du focus', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { superAdmin, admin } = await harness.scenario('super-admin-organizations')
    await loginAs(superAdmin, `${USERS}?search=${encodeURIComponent(admin.email)}`)
    const cancel = (dialog: Locator) => dialog.getByRole('button', { name: 'Annuler' })

    await expectKeyboardDialog(page, page.getByRole('button', { name: 'Désactiver' }), {
      name: 'Désactiver ce compte ?',
      focused: cancel,
    })
    await expectKeyboardDialog(page, page.getByRole('button', { name: 'Créer un utilisateur' }), {
      name: 'Nouvel utilisateur',
      focused: (dialog) => dialog.getByRole('combobox', { name: 'Organisation' }),
    })
    await expectKeyboardDialog(page, page.getByRole('button', { name: /Quitter|Déconnexion/ }), {
      name: 'Déconnexion',
      focused: cancel,
    })
  })
})

test.describe('à 320 px (#243)', () => {
  test.use(phone(320))

  test('boutons des fenêtres et formulaires du super admin', async ({ page, harness, loginAs }) => {
    const { superAdmin, admin, withAdmin, prefix } = await harness.scenario(
      'super-admin-organizations'
    )
    await loginAs(superAdmin, `${USERS}?search=${encodeURIComponent(admin.email)}`)
    const dialog = page.getByRole('dialog')
    const inDialog = (name: string) => dialog.getByRole('button', { name })

    await page.getByRole('button', { name: 'Désactiver' }).tap()
    await expectTouchTargets([inDialog('Annuler'), inDialog('Désactiver')])
    await inDialog('Annuler').tap()

    await page.getByRole('button', { name: 'Créer un utilisateur' }).tap()
    await expectTouchTargets([inDialog('Annuler'), inDialog('Créer et inviter')])
    await inDialog('Annuler').tap()

    await visit(page, `/dashboard/super-admin/organizations?search=${prefix}`)
    await page.getByRole('button', { name: 'Créer une organisation' }).tap()
    await expectTouchTargets([inDialog('Annuler'), inDialog('Créer et inviter')])
    await inDialog('Annuler').tap()

    await page.getByRole('link', { name: withAdmin, exact: true }).tap()
    const edit = page.getByRole('form', { name: 'Modifier l’organisation' })
    await expect(edit).toBeVisible()
    // Les champs débordaient de la carte sans élargir la page.
    expect(await edit.evaluate((form) => form.scrollWidth - form.clientWidth)).toBe(0)
    expect(await pageWidth(page)).toBe(320)

    await harness.scenario('expert-request')
    await visit(page, '/dashboard/super-admin/expert-requests')
    const assign = page.getByRole('form', { name: 'Assigner un expert' }).first()
    await expectTouchTargets([
      assign.getByRole('combobox', { name: 'Expert' }),
      assign.getByRole('button', { name: 'Assigner' }),
    ])
  })
})
