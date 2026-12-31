import { expect, test } from '../../fixtures.js'
import { CandidateExercises, type ExerciseSlug } from '../../pages/candidate_exercises.js'
import { visit } from '../../pages/hydration.js'
import type { HarnessClient } from '../../support/harness_client.js'
import type { Page } from '@playwright/test'

/**
 * Les 8 exercices du candidat B2B, complétés de bout en bout dans le
 * navigateur. Chaque test crée un candidat dont le plan ouvre l'exercice visé.
 */
async function startWith(
  slug: ExerciseSlug,
  page: Page,
  harness: HarnessClient,
  loginAs: (account: { email: string }, redirect?: string) => Promise<void>
) {
  const { candidate } = await harness.scenario('b2b-with-plan', { unlocked: [slug] })
  await loginAs(candidate, '/dashboard/candidat')
  const exercises = new CandidateExercises(page)
  await exercises.open(slug)
  return exercises
}

const VALUES = [
  'L’universalisme',
  'La bienveillance',
  'La conformité',
  'La tradition',
  'La sécurité',
  'Le pouvoir',
  'La réalisation',
  'L’hédonisme',
  'La stimulation',
  'L’autonomie',
]

test.describe('exercices du candidat', () => {
  test('Motivations : 231 duels, enregistrés au dernier choix', async ({
    page,
    harness,
    loginAs,
  }) => {
    test.setTimeout(90_000)
    const exercises = await startWith('motivation', page, harness, loginAs)
    await page.getByRole('button', { name: /^Commencer l.analyse$/ }).click()
    await expect(page.getByText('Duel 1 / 231')).toBeVisible()

    for (let duel = 1; duel <= 231; duel++) {
      await page.keyboard.press(duel % 2 === 0 ? 'ArrowRight' : 'ArrowLeft')
      if (duel < 231) await expect(page.getByText(`Duel ${duel + 1} / 231`)).toBeVisible()
    }
    await exercises.expectCompleted('motivation')
  })

  test('Valeurs : classement des 10 valeurs puis figures marquantes', async ({
    page,
    harness,
    loginAs,
  }) => {
    const exercises = await startWith('values', page, harness, loginAs)
    for (const value of VALUES) {
      await page
        .getByRole('button', { name: new RegExp(`^${value.replace('’', '.')}`) })
        .first()
        .click()
    }
    await expect(page.getByText('Votre hiérarchie (10/10)')).toBeVisible()
    await page.getByRole('button', { name: 'Suivant : Figures marquantes' }).click()
    await page.getByPlaceholder('Nom de la personne').first().fill('Simone Veil')
    await page
      .getByPlaceholder('Quelles valeurs cette personne représente-t-elle pour vous ?')
      .first()
      .fill('Le courage et la justice')
    await page.getByRole('button', { name: 'Enregistrer mon profil de valeurs' }).click()
    await exercises.expectCompleted('values')
  })

  test('DISC : chaque bloc « C’est moi » / « Pas du tout »', async ({ page, harness, loginAs }) => {
    test.setTimeout(60_000)
    const exercises = await startWith('disc', page, harness, loginAs)
    const badge = page.getByText(/^Étape 1 \/ \d+$/)
    await expect(badge).toBeVisible()
    const total = Number((await badge.textContent())!.split('/')[1])
    expect(total).toBeGreaterThan(10)

    for (let block = 1; block <= total; block++) {
      await expect(page.getByText(`Étape ${block} / ${total}`)).toBeVisible()
      await page
        .getByRole('button', { name: /^C.est moi$/ })
        .nth(block % 4)
        .click()
      await page
        .getByRole('button', { name: 'Pas du tout' })
        .nth((block + 1) % 4)
        .click()
      await page
        .getByRole('button', { name: block === total ? 'Voir mon profil' : 'Suivant' })
        .click()
    }
    await page.getByRole('button', { name: 'Enregistrer mon profil' }).click()
    await exercises.expectCompleted('disc')
  })

  test('Personnalité : réglage des curseurs puis finalisation', async ({
    page,
    harness,
    loginAs,
  }) => {
    const exercises = await startWith('personality', page, harness, loginAs)
    const sliders = page.getByRole('slider')
    await expect(sliders).toHaveCount(5)
    await sliders.nth(0).fill('8')
    await sliders.nth(3).fill('3')
    await page.getByRole('button', { name: 'Finaliser le profil de personnalité' }).click()
    await exercises.expectCompleted('personality')
  })

  test('Courbe de vie : deux événements puis analyse', async ({ page, harness, loginAs }) => {
    const exercises = await startWith('life_curve', page, harness, loginAs)
    const label = page.getByPlaceholder('Ex: Premier poste chez...')
    for (const event of ['Premier poste chez Durand', 'Création de mon entreprise']) {
      await label.fill(event)
      await page.getByRole('button', { name: 'Ajouter au graphique' }).click()
      await expect(page.getByText(event, { exact: true })).toBeVisible()
    }
    await page.getByRole('button', { name: 'Suivant : Analyse de votre courbe' }).click()
    await page.getByRole('button', { name: /^Finaliser l.analyse$/ }).click()
    await exercises.expectCompleted('life_curve')
  })

  test('Ciblage : une structure ajoutée à la main', async ({ page, harness, loginAs }) => {
    const exercises = await startWith('targeting', page, harness, loginAs)
    await page.getByRole('button', { name: 'Ajouter manuellement' }).click()
    await page
      .getByPlaceholder(/^Ex: AFPA/)
      .first()
      .fill('Groupe Atlas')
    await page
      .getByPlaceholder('Pourquoi ciblez-vous cette structure ?')
      .first()
      .fill('Pôle finance en croissance')
    await page.getByRole('button', { name: 'Valider mon ciblage expert' }).click()
    await exercises.expectCompleted('targeting')

    // Plan d'action (#236) : ajouté et coché sur la page de résultat, conservé au rechargement.
    const resultPage = '/dashboard/candidat/exercises/targeting/result'
    await visit(page, resultPage)
    const plan = page.getByRole('region', { name: 'Plan d’action pour Groupe Atlas' })
    await plan.getByRole('textbox', { name: 'Nouvelle action' }).fill('Envoyer ma candidature')
    await plan.getByRole('button', { name: 'Ajouter l’action' }).click()
    const action = plan.getByRole('checkbox', { name: 'Envoyer ma candidature' })
    await expect(action).not.toBeChecked()
    await action.click()
    await expect(action).toBeChecked()
    await visit(page, resultPage)
    await expect(action).toBeChecked()

    // Ni la page de résultat ni l'outil ne débordent sur un petit écran.
    await page.setViewportSize({ width: 320, height: 640 })
    for (const url of [resultPage, '/dashboard/candidat/exercises/targeting']) {
      await visit(page, url)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    }
  })

  test('Cartographie : récit restructuré puis tableau des acquis', async ({
    page,
    harness,
    loginAs,
  }) => {
    const exercises = await startWith('skill_mapping', page, harness, loginAs)
    await page
      .getByPlaceholder(/^Ex: Dans mon dernier poste/)
      .fill('Dans mon dernier poste, je pilotais la clôture mensuelle et le reporting.')
    // Appel IA obligatoire pour passer à l'étape 2 ; sans fournisseur, tableau vide.
    await page.getByRole('button', { name: 'Restructurer mon récit' }).click()
    await page.getByRole('button', { name: 'Ajouter une ligne' }).click()
    await page.getByPlaceholder('Mission...').first().fill('Clôture mensuelle')
    await page.getByPlaceholder('Activité...').first().fill('Rapprochements bancaires')
    await page.getByPlaceholder('Preuve ou résultat...').first().fill('Délai réduit de 2 jours')
    await page.getByRole('button', { name: 'Valider & Transmettre' }).click()
    await exercises.expectCompleted('skill_mapping')
  })

  test('Cercle de contrôle : tri des 20 situations', async ({ page, harness, loginAs }) => {
    test.setTimeout(60_000)
    const exercises = await startWith('circle_of_control', page, harness, loginAs)
    await page.getByRole('button', { name: 'Commencer le tri' }).click()
    for (let item = 1; item <= 20; item++) {
      await expect(page.getByText(`Item ${item} / 20`)).toBeVisible()
      const choice = item % 3 === 0 ? /^C.est extérieur$/ : 'C’est sous mon contrôle'
      await page
        .getByRole('button', {
          name: typeof choice === 'string' ? /^C.est sous mon contrôle$/ : choice,
        })
        .click()
    }
    await expect(page.getByText('Analyse terminée !')).toBeVisible()
    await page.getByRole('button', { name: 'Transmettre le diagnostic' }).click()
    await exercises.expectCompleted('circle_of_control')
  })
})

test.describe('brouillons et accès', () => {
  test('un exercice interrompu reprend où il s’était arrêté', async ({
    page,
    harness,
    loginAs,
  }) => {
    const exercises = await startWith('circle_of_control', page, harness, loginAs)
    await page.getByRole('button', { name: 'Commencer le tri' }).click()
    for (let item = 1; item <= 3; item++) {
      await expect(page.getByText(`Item ${item} / 20`)).toBeVisible()
      // Le brouillon part ~1,5 s après la dernière modification : on attend le dernier.
      const draft = item === 3 ? exercises.waitForDraft('circle_of_control') : null
      await page.getByRole('button', { name: /^C.est sous mon contrôle$/ }).click()
      if (draft) {
        const response = await draft
        expect(response.status()).toBeLessThan(400)
      }
    }
    await expect(page.getByText('Item 4 / 20')).toBeVisible()

    await exercises.open('circle_of_control')
    await expect(page.getByText('Item 4 / 20')).toBeVisible()
  })

  test('un exercice terminé se rouvre, se recommence, se quitte et se reprend (#217)', async ({
    page,
    harness,
    loginAs,
    signOutBrowser,
  }) => {
    test.setTimeout(60_000)
    const { candidate, advisor } = await harness.scenario('b2b-with-plan', {
      unlocked: ['skill_mapping'],
      completed: {
        skill_mapping: {
          narrative: 'Récit terminé fictif.',
          mapping: [{ mission: 'Clôture annuelle', activity: 'Révision', proof: 'Audit validé' }],
        },
      },
    })
    await loginAs(candidate, '/dashboard/candidat')
    const exercises = new CandidateExercises(page)
    const drafts: string[] = []
    page.on('request', (request) => {
      if (request.url().endsWith('/skill_mapping/draft')) drafts.push(request.url())
    })

    // Rouvrir montre les réponses enregistrées ; repartir ne modifie rien.
    await exercises.open('skill_mapping')
    await expect(page.getByText('Exercice terminé', { exact: true })).toBeVisible()
    await expect(page.getByPlaceholder('Mission...')).toHaveValue('Clôture annuelle')
    await exercises.expectListedAsCompleted('skill_mapping')
    expect(drafts).toEqual([])

    // Recommencer, saisir, quitter.
    await exercises.open('skill_mapping')
    await page.getByRole('button', { name: 'Recommencer' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Recommencer' }).click()
    await expect(page.getByText('Nouvelle tentative en cours')).toBeVisible()
    const narrative = page.getByPlaceholder(/^Ex: Dans mon dernier poste/)
    await expect(narrative).toHaveValue('')
    const draft = exercises.waitForDraft('skill_mapping')
    await narrative.fill('Deuxième récit fictif : je pilote le reporting.')
    const saved = await draft
    expect(saved.status()).toBeLessThan(400)
    await exercises.expectListedAsCompleted('skill_mapping')

    // Reprendre : la tentative est là, le conseiller voit toujours le résultat terminé.
    await exercises.open('skill_mapping')
    await expect(page.getByText('Nouvelle tentative en cours')).toBeVisible()
    await expect(narrative).toHaveValue('Deuxième récit fictif : je pilote le reporting.')
    const resultPage = `/dashboard/conseiller/employees/${candidate.employeeId}/exercises/results/skill_mapping`
    await signOutBrowser()
    await loginAs(advisor, resultPage)
    await expect(page.getByText('Clôture annuelle').first()).toBeVisible()

    // Valider remplace le résultat, et lui seul est relu ensuite.
    await signOutBrowser()
    await loginAs(candidate, '/dashboard/candidat')
    await exercises.open('skill_mapping')
    await page.getByRole('button', { name: 'Restructurer mon récit' }).click()
    await page.getByRole('button', { name: 'Ajouter une ligne' }).click()
    await page.getByPlaceholder('Mission...').first().fill('Reporting mensuel')
    await page.getByRole('button', { name: 'Valider & Transmettre' }).click()
    await exercises.expectCompleted('skill_mapping')
    await exercises.open('skill_mapping')
    await expect(page.getByText('Exercice terminé', { exact: true })).toBeVisible()
    await expect(page.getByPlaceholder('Mission...')).toHaveValue('Reporting mensuel')
  })

  test('un exercice d’une étape verrouillée reste fermé', async ({ page, harness, loginAs }) => {
    const { candidate } = await harness.scenario('b2b-with-plan', {
      unlocked: ['motivation'],
      locked: ['disc'],
    })
    await loginAs(candidate, '/dashboard/candidat/exercises')
    await expect(
      page.getByRole('list', { name: 'Exercices' }).getByLabel('Diagnostic DISC (verrouillé)')
    ).toBeVisible()

    await new CandidateExercises(page).open('disc')
    await expect(page.getByRole('heading', { name: 'Accès verrouillé' })).toBeVisible()
    await expect(
      page.getByText('Cette étape est verrouillée. Contactez votre conseiller pour la débloquer.')
    ).toBeVisible()
  })

  test('une analyse IA en échec est relancée par le candidat (#225)', async ({
    page,
    harness,
    loginAs,
  }) => {
    const { candidate } = await harness.scenario('advisor-candidate-results')
    await loginAs(candidate, '/dashboard/candidat')
    await new CandidateExercises(page).open('personality')
    const failure = page
      .getByRole('alert')
      .filter({ hasText: 'L’analyse IA n’a pas pu être générée' })
    await expect(failure).toBeVisible()

    await page.getByRole('button', { name: 'Relancer l’analyse' }).click()

    await expect(failure).toBeHidden()
    // L'analyse s'écrit en arrière-plan : on relit la page jusqu'à la voir.
    await expect(async () => {
      await page.reload()
      await expect(page.getByText(/Analyse simulée/)).toBeVisible({ timeout: 2000 })
    }).toPass()
  })
})
