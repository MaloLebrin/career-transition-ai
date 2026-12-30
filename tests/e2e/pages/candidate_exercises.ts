import { expect, type Page } from '@playwright/test'
import { visit } from './hydration.js'

export const EXERCISE_TITLES = {
  motivation: 'Analyse Motivations',
  values: 'Recherche de Valeurs',
  life_curve: 'La courbe de vie',
  personality: 'Questionnaire Personnalité',
  targeting: 'Ciblage Organismes',
  disc: 'Diagnostic DISC',
  skill_mapping: 'Cartographie des Compétences',
  circle_of_control: 'Cercle de Contrôle',
} as const

export type ExerciseSlug = keyof typeof EXERCISE_TITLES

const LIST = '/dashboard/candidat/exercises'

/** Exercices côté candidat : `/dashboard/candidat/exercises[/:type]`. */
export class CandidateExercises {
  constructor(private readonly page: Page) {}

  async open(slug: ExerciseSlug) {
    await visit(this.page, `${LIST}/${slug}`)
  }

  /** Brouillon enregistré (`POST …/draft`, ~1,5 s après la dernière modification). */
  waitForDraft(slug: ExerciseSlug) {
    return this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith(`/exercises/${slug}/draft`)
    )
  }

  /** Après l'envoi final : retour à l'accueil candidat, puis carte « Complété » dans la liste. */
  async expectCompleted(slug: ExerciseSlug) {
    await expect(this.page).toHaveURL(/\/dashboard\/candidat$/, { timeout: 15_000 })
    await this.expectListedAsCompleted(slug)
  }

  /** Carte « Complété » dans la liste, y compris pendant une nouvelle tentative (#217). */
  async expectListedAsCompleted(slug: ExerciseSlug) {
    await visit(this.page, LIST)
    const card = this.page.getByRole('list', { name: 'Exercices' }).getByRole('listitem').filter({
      hasText: EXERCISE_TITLES[slug],
    })
    await expect(card).toContainText('Complété')
  }
}
