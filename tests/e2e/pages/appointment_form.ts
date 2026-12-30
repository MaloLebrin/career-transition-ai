import type { Page } from '@playwright/test'
import { field } from './forms.js'

/** Prochain jour ouvré au format jj/mm/aaaa (DateTimePicker). */
function upcomingDate(): string {
  const date = new Date()
  date.setDate(date.getDate() + 7)
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

/** Remplit la date, le lieu et la consigne de l'éditeur de RDV. */
export async function fillAppointment(page: Page) {
  const when = page.getByRole('group', { name: /Date et heure du RDV/ })
  await field(page, 'Date et heure du RDV').fill(upcomingDate())
  await field(page, 'Date et heure du RDV').press('Escape')
  await when.locator('select').selectOption('10:00')
  await field(page, 'Lieu ou lien visio').fill('https://meet.example.test/rdv')
  await page
    .getByPlaceholder('Instructions à destination du candidat avant ce RDV...')
    .fill('Faites le diagnostic DISC avant notre échange.')
}
