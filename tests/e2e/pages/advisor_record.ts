import type { Locator, Page } from '@playwright/test'

/** Fiche candidat côté conseiller (`/dashboard/conseiller/employees/:id`). */
export class AdvisorRecord {
  constructor(private readonly page: Page) {}

  static path(employeeId: number) {
    return `/dashboard/conseiller/employees/${employeeId}`
  }

  /**
   * Carte d'étape « RDV n » : le plus petit bloc qui contient son titre et ses
   * actions (les cartes de notes réutilisent les titres « Modifier » / « Supprimer »).
   */
  step(index: number): Locator {
    return this.page
      .locator('div')
      .filter({ has: this.page.getByRole('heading', { name: `RDV ${index}`, exact: true }) })
      .filter({ has: this.page.getByTitle('Supprimer') })
      .last()
  }
}
