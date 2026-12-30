import type { Page } from '@playwright/test'

export const TEAM_SETTINGS_PATH = '/dashboard/conseiller/settings'

/** Bloc d'un membre dans « Mon équipe » (réglages du cabinet), repéré par son e-mail. */
export function teamMember(page: Page, member: { email: string }) {
  return page
    .locator('div.rounded-2xl')
    .filter({ has: page.getByText(member.email, { exact: true }) })
    .last()
}

/** L'administrateur retire l'accès d'un membre, confirmation comprise. */
export async function removeAccess(page: Page, member: { email: string }) {
  await teamMember(page, member).getByRole('button', { name: 'Retirer l’accès' }).click()
  await page
    .getByRole('dialog', { name: 'Retirer l’accès ?' })
    .getByRole('button', { name: 'Retirer l’accès' })
    .click()
  await teamMember(page, member).getByText('Accès retiré').waitFor()
}
