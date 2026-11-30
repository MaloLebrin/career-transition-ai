import { expect, type Page } from '@playwright/test'

/**
 * Message flash (`layout/FlashBanner`, `role="alert"`, masqué après 5 s). Les
 * pages d'authentification ont leur propre alerte : ce helper vise les espaces
 * connectés.
 */
export async function expectFlash(page: Page, text: string | RegExp) {
  await expect(page.getByRole('alert').filter({ hasText: text }).first()).toBeVisible()
}
