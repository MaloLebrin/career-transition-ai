import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures.js'
import { visit } from '../../pages/hydration.js'
import { pageWidth } from '../../pages/readability.js'
import { uniqueEmail } from '../../support/data.js'
import { KNOWN_VIOLATIONS } from './accessibilite_exceptions.js'

const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** Largeur du critère WCAG 1.4.10 : aucune page ne défile de côté à 320 px. */
const REFLOW_WIDTH = 320

const SUPER_ADMIN = '/dashboard/super-admin'

const softly = expect.configure({ soft: true })

/** Règles en échec sur la page affichée, avec les éléments en cause pour le message d'erreur. */
async function violations(page: Page) {
  const { violations: found } = await new AxeBuilder({ page })
    // Pas de rechargement des feuilles de style par axe : la CSP refuse celle des polices.
    .options({ runOnly: WCAG_AA, preload: false })
    .analyze()
  return Object.fromEntries(
    found.map(({ id, nodes }) => [id, nodes.map(({ target }) => target.join(' '))])
  )
}

/**
 * Visite chaque page une seule fois : axe à la taille de bureau, puis largeur réelle à 320 px.
 * La liste d'exceptions est comparée dans les deux sens : une violation nouvelle échoue, une
 * exception devenue inutile aussi (elle doit alors être retirée). `poll` : juste après
 * l'hydratation, les blocs animés sont encore à demi transparents, ce qui fausse les contrastes.
 */
async function expectAccessible(page: Page, paths: Record<string, string>) {
  const desktop = page.viewportSize()!
  for (const [name, path] of Object.entries(paths)) {
    await visit(page, path)
    const known = (KNOWN_VIOLATIONS[name] ?? []).map(({ rule }) => [rule, expect.anything()])
    await softly
      .poll(() => violations(page), { message: `${name} (${path})` })
      .toEqual(Object.fromEntries(known))

    await page.setViewportSize({ width: REFLOW_WIDTH, height: 844 })
    await softly
      .poll(() => pageWidth(page), { message: `${name} : largeur à ${REFLOW_WIDTH} px` })
      .toBe(REFLOW_WIDTH)
    await page.setViewportSize(desktop)
  }
}

test.describe('accessibilité (axe, WCAG 2.2 A et AA) et largeur à 320 px', () => {
  test('pages publiques', async ({ page }) => {
    await expectAccessible(page, {
      'accueil': '/',
      'cabinets': '/cabinets',
      'contact': '/contact',
      'inscription': '/inscription',
      'inscription-cabinet': '/auth/register',
      'connexion': '/auth/login',
      'mot-de-passe-oublie': '/auth/forgot-password',
      'confidentialite': '/confidentialite',
    })
  })

  test('espace candidat', async ({ page, harness, loginAs, signOutBrowser }) => {
    const b2b = await harness.scenario('b2b-synthesis')
    await loginAs(b2b.candidate)
    await expectAccessible(page, {
      'candidat-synthese': '/dashboard/candidat/synthesis',
      'candidat-profil': '/dashboard/candidat/profile',
    })
    await signOutBrowser()
    const followed = await harness.scenario('b2b-with-plan', {
      unlocked: ['values'],
      completed: { values: { selectedValues: ['Autonomie'] } },
    })
    await loginAs(followed.candidate)
    await expectAccessible(page, {
      'candidat-resultat': '/dashboard/candidat/exercises/values/result',
    })
    await signOutBrowser()
    const b2c = await harness.scenario('b2c-candidate')
    await loginAs(b2c.candidate)
    await expectAccessible(page, {
      'candidat-accueil': '/dashboard/candidat',
      'candidat-exercice': '/dashboard/candidat/exercises/values',
      'candidat-offre': '/dashboard/candidat/offre',
      'candidat-accompagnement': '/dashboard/candidat/accompagnement',
      'candidat-chat': '/dashboard/candidat/chat',
    })
  })

  test('espace conseiller', async ({ page, harness, loginAs }) => {
    const { admin, mine } = await harness.scenario('advisor-team')
    const record = `/dashboard/conseiller/employees/${mine.employeeId}`
    await loginAs(admin)
    await expectAccessible(page, {
      'conseiller-accueil': '/dashboard/conseiller',
      'conseiller-candidats': '/dashboard/conseiller/employees',
      'conseiller-fiche': record,
      'conseiller-synthese': `${record}/synthesis`,
      'conseiller-reglages': '/dashboard/conseiller/settings',
      'conseiller-pdf': '/dashboard/conseiller/pdf-exports',
    })
  })

  test('espace super admin : cabinets, comptes et contacts', async ({ page, harness, loginAs }) => {
    const { superAdmin } = await harness.scenario('contact-request')
    await harness.scenario('blocked-contact', { email: uniqueEmail('bloquee') })
    await loginAs(superAdmin)
    await expectAccessible(page, {
      'super-admin-accueil': SUPER_ADMIN,
      'super-admin-organisations': `${SUPER_ADMIN}/organizations`,
      'super-admin-utilisateurs': `${SUPER_ADMIN}/users`,
      'super-admin-contacts': `${SUPER_ADMIN}/contact-requests`,
      'super-admin-adresses-bloquees': `${SUPER_ADMIN}/contact-requests/blocked`,
      'super-admin-competences': `${SUPER_ADMIN}/skills`,
    })
  })

  test('espace super admin : particuliers et suivi', async ({ page, harness, loginAs }) => {
    const { superAdmin } = await harness.scenario('expert-request')
    await loginAs(superAdmin)
    await expectAccessible(page, {
      'super-admin-demandes': `${SUPER_ADMIN}/expert-requests`,
      'super-admin-equipe': `${SUPER_ADMIN}/team`,
      'super-admin-particuliers': `${SUPER_ADMIN}/b2c`,
      'super-admin-paiements': `${SUPER_ADMIN}/payments`,
      'super-admin-usage': `${SUPER_ADMIN}/exercises-usage`,
    })
  })
})
