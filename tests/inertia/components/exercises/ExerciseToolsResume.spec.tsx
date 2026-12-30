import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import type { ReactElement } from 'react'

import CircleOfControlTool from '~/components/exercises/CircleOfControlTool'
import DISCTool from '~/components/exercises/DISCTool'
import LifeCurveTool from '~/components/exercises/LifeCurveTool'
import MotivationTool from '~/components/exercises/MotivationTool'
import PersonalityTool from '~/components/exercises/PersonalityTool'
import SkillMappingTool from '~/components/exercises/SkillMappingTool'
import TargetingTool from '~/components/exercises/TargetingTool'
import ValuesTool from '~/components/exercises/ValuesTool'
import { MOTIVATIONS } from '~/constants/motivations'
import { SCHWARTZ_VALUES } from '~/constants/values'
import { extractSkillMappingFromText, suggestTargets } from '~/helpers/ai'
import { EXERCISE_DRAFT_ORIGINS } from '#shared/constants/exercises'
import { emptyMotivationMatrix, motivationScores } from '#shared/helpers/exercise/motivation_resume'
import { renderWithUser } from '../../support/render'

/**
 * Reprise de chaque outil (#217) : un exercice terminé rouvre sur les réponses
 * enregistrées, dans la forme exacte que l'outil enregistre ; l'ouverture seule
 * n'enregistre rien ; un état vide n'écrase jamais un résultat.
 */

vi.mock('~/helpers/ai', () => ({
  extractSkillMappingFromText: vi.fn(),
  suggestTargets: vi.fn(),
}))

const COMPLETED = EXERCISE_DRAFT_ORIGINS.COMPLETED

/** Charge utile du serveur : données du résultat, `step: 2` ajouté pour un exercice terminé. */
function snapshot(data: Record<string, unknown>, origin?: string): Promise<any> {
  return Promise.resolve(
    origin === COMPLETED ? { origin, data: { ...data, step: 2 } } : { origin, data }
  )
}

function tool(
  build: (handlers: { onSave: any; onSaveDraft: any }) => ReactElement
): ReturnType<typeof renderWithUser> & { onSave: any; onSaveDraft: any } {
  const onSave = vi.fn()
  const onSaveDraft = vi.fn()
  return Object.assign(renderWithUser(build({ onSave, onSaveDraft })), { onSave, onSaveDraft })
}

/** Laisse l'outil lire `initialDraftPromise`. */
const settle = () => act(async () => {})

let consoleError: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  vi.mocked(extractSkillMappingFromText).mockReset()
  vi.mocked(suggestTargets).mockReset()
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  expect(consoleError).not.toHaveBeenCalled()
  consoleError.mockRestore()
})

describe('Cartographie : forme enregistrée et forme de brouillon', () => {
  const mapping = [{ id: 'a', mission: 'Clôture', activity: 'Rapprochements', proof: '2 jours' }]
  const experiences = [{ id: 'exp-1', title: 'Comptable', company: 'Atlas' }] as any
  const render = (data: Record<string, unknown>, origin?: string) =>
    tool((h) => (
      <SkillMappingTool
        {...h}
        experiences={experiences}
        initialDraftPromise={snapshot(data, origin)}
      />
    ))

  test('résultat terminé (`mapping`) : tableau et expérience repris, revalidation à l’identique', async () => {
    const { user, onSave, onSaveDraft, unmount } = render(
      { mapping, experienceId: 'exp-1', jobTitle: 'Comptable' },
      COMPLETED
    )
    expect(await screen.findByDisplayValue('Clôture')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Valider & Transmettre' }))
    expect(onSave).toHaveBeenCalledWith(
      { mapping, experienceId: 'exp-1', jobTitle: 'Comptable' },
      expect.any(Number)
    )
    unmount()
    expect(onSaveDraft).not.toHaveBeenCalled()
  })

  test('brouillon (`rows`) : toujours lu, et prioritaire sur `mapping`', async () => {
    render({ rows: [{ ...mapping[0], mission: 'Brouillon' }], mapping, step: 2 })
    expect(await screen.findByDisplayValue('Brouillon')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('Clôture')).not.toBeInTheDocument()
  })

  test('ligne sans identifiant en base : modifiable sans toucher les autres', async () => {
    render(
      {
        mapping: [
          { mission: 'M1', activity: '', proof: '' },
          { mission: 'M2', activity: '', proof: '' },
        ],
      },
      COMPLETED
    )
    fireEvent.change(await screen.findByDisplayValue('M1'), { target: { value: 'M1 bis' } })
    expect(screen.getByDisplayValue('M1 bis')).toBeInTheDocument()
    expect(screen.getByDisplayValue('M2')).toBeInTheDocument()
  })

  test.each([
    ['vide', []],
    ['sans texte', [{ id: 'a', mission: ' ', activity: '', proof: '' }]],
  ])('tableau %s : la validation est refusée avec un message', async (_label, rows) => {
    const { user, onSave } = render({ mapping: rows }, COMPLETED)
    await user.click(await screen.findByRole('button', { name: 'Valider & Transmettre' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Ajoutez au moins une ligne')
    expect(onSave).not.toHaveBeenCalled()
  })

  test('l’IA échoue : message, lignes gardées, tableau accessible à la main', async () => {
    vi.mocked(extractSkillMappingFromText).mockRejectedValue(new Error('429'))
    const { user } = render({ mapping }, COMPLETED)
    await user.click(await screen.findByRole('button', { name: 'Modifier mon récit' }))
    fireEvent.change(screen.getByPlaceholderText(/Dans mon dernier poste/), {
      target: { value: 'Je pilotais la clôture mensuelle.' },
    })
    await user.click(screen.getByRole('button', { name: 'Restructurer mon récit' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('L’assistance IA ne répond pas')
    await user.click(screen.getByRole('button', { name: 'Revenir au tableau' }))
    expect(screen.getByDisplayValue('Clôture')).toBeInTheDocument()
  })

  test('l’IA ne trouve rien : message à l’étape 2, lignes existantes gardées', async () => {
    vi.mocked(extractSkillMappingFromText).mockResolvedValue({ mapping: [] })
    const { user } = render({ rows: mapping, step: 1, narrative: 'Je pilotais la clôture.' })
    await user.click(await screen.findByRole('button', { name: 'Restructurer mon récit' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('L’IA n’a rien pu extraire')
    expect(screen.getByDisplayValue('Clôture')).toBeInTheDocument()
  })
})

describe('Ciblage : brouillon et reprise', () => {
  const targets = [{ id: 't1', name: 'Groupe Atlas', type: 'Entreprise', comment: 'Finance' }]

  test('résultat terminé : cibles reprises, rien n’est enregistré à l’ouverture', async () => {
    const { onSaveDraft, unmount } = tool((h) => (
      <TargetingTool {...h} initialDraftPromise={snapshot({ targets }, COMPLETED)} />
    ))
    expect(await screen.findByDisplayValue('Groupe Atlas')).toBeInTheDocument()
    unmount()
    expect(onSaveDraft).not.toHaveBeenCalled()
  })

  test('une cible ajoutée part en brouillon au plus tard en quittant l’exercice', async () => {
    const { user, onSaveDraft, unmount } = tool((h) => <TargetingTool {...h} />)
    await user.click(screen.getByRole('button', { name: /Ajouter manuellement/ }))
    await user.type(screen.getByPlaceholderText(/AFPA/), 'Atlas')
    unmount()
    expect(onSaveDraft).toHaveBeenCalledWith({
      targets: [expect.objectContaining({ name: 'Atlas' })],
    })
  })

  test.each([
    ['échoue', () => Promise.reject(new Error('quota')), 'L’assistance IA ne répond pas'],
    [
      'ne propose rien',
      () => Promise.resolve({ companies: [], sectors: [] }),
      'L’IA n’a aucune suggestion',
    ],
  ])('l’IA %s : message visible, pas de bloc de suggestions vide', async (_label, ai, message) => {
    vi.mocked(suggestTargets).mockImplementation(ai)
    const { user } = tool((h) => (
      <TargetingTool {...h} employeeProfile={{ skills: [], targetRole: 'DAF' }} />
    ))
    await user.click(screen.getByRole('button', { name: /brainstormer/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByText("Suggestions de l'IA")).not.toBeInTheDocument()
  })
})

describe('Personnalité : brouillon et reprise', () => {
  const scores = {
    openness: 8,
    conscientiousness: 7,
    extraversion: 3,
    agreeableness: 6,
    neuroticism: 4,
  }

  test('résultat terminé : curseurs repris, revalidation à l’identique', async () => {
    const { user, onSave, onSaveDraft } = tool((h) => (
      <PersonalityTool {...h} initialDraftPromise={snapshot(scores, COMPLETED)} />
    ))
    expect(await screen.findByText('8 / 10')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Finaliser/ }))
    expect(onSave).toHaveBeenCalledWith(scores, expect.any(Number))
    expect(onSaveDraft).not.toHaveBeenCalled()
  })

  test('un curseur déplacé part en brouillon ; valeurs invalides en base ignorées', async () => {
    const { onSaveDraft, unmount } = tool((h) => (
      <PersonalityTool {...h} initialDraftPromise={snapshot({ openness: 'x', neuroticism: 99 })} />
    ))
    await settle()
    expect(screen.getAllByText('5 / 10')).toHaveLength(5)
    fireEvent.change(screen.getAllByRole('slider')[0], { target: { value: '9' } })
    unmount()
    expect(onSaveDraft).toHaveBeenCalledWith(expect.objectContaining({ openness: 9 }))
  })
})

describe('Courbe de vie', () => {
  const points = [
    { year: 2015, satisfaction: 7, label: 'Premier poste' },
    { year: 2020, satisfaction: 3, label: 'Réorganisation' },
  ]

  test('étape 2 : les réponses partent en brouillon', async () => {
    const { user, onSaveDraft, unmount } = tool((h) => (
      <LifeCurveTool {...h} initialDraftPromise={snapshot({ points, step: 2 })} />
    ))
    await screen.findByText('Exploitons vos réponses')
    await user.type(screen.getAllByRole('textbox')[0], 'En U')
    unmount()
    expect(onSaveDraft).toHaveBeenCalledWith(
      expect.objectContaining({ step: 2, reflection: expect.objectContaining({ form: 'En U' }) })
    )
  })

  test('naviguer dans un exercice terminé sans changer de réponse n’enregistre rien', async () => {
    const { user, onSaveDraft, unmount } = tool((h) => (
      <LifeCurveTool {...h} initialDraftPromise={snapshot({ points }, COMPLETED)} />
    ))
    await screen.findByText('Exploitons vos réponses')
    await user.click(screen.getByRole('button', { name: 'Retour' }))
    expect(screen.getByText('Premier poste')).toBeInTheDocument()
    unmount()
    expect(onSaveDraft).not.toHaveBeenCalled()
  })

  test('sans point, l’étape 2 n’est pas ouverte : rien à valider', async () => {
    tool((h) => <LifeCurveTool {...h} initialDraftPromise={snapshot({ points: [] }, COMPLETED)} />)
    await settle()
    expect(screen.queryByRole('button', { name: "Finaliser l'analyse" })).not.toBeInTheDocument()
  })
})

describe('DISC', () => {
  const selections = Object.fromEntries(
    Array.from({ length: 24 }, (_, i) => [i, { most: 'D', least: 'C' }])
  )
  const percents = { D: 100, I: 50, S: 50, C: 0 }

  test('résultat terminé : la synthèse s’affiche, pas la question 24', async () => {
    const { user, onSave, onSaveDraft } = tool((h) => (
      <DISCTool
        {...h}
        initialDraftPromise={snapshot({ ...percents, selections, currentIdx: 23 }, COMPLETED)}
      />
    ))
    expect(await screen.findByText('Dominante')).toBeInTheDocument()
    expect(screen.queryByText(/Étape 24/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enregistrer mon profil' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({ ...percents, selections })
    expect(onSaveDraft).not.toHaveBeenCalled()
  })

  test('ancien résultat sans réponses : synthèse des scores, sans validation possible', async () => {
    tool((h) => (
      <DISCTool {...h} initialDraftPromise={snapshot({ D: 80, I: 40, S: 20, C: 60 }, COMPLETED)} />
    ))
    expect(await screen.findByText('Dominante')).toBeInTheDocument()
    expect(screen.getAllByText('80%').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Enregistrer mon profil' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Revoir mes réponses/ })).toBeNull()
  })

  test('brouillon incomplet : reprise au bloc enregistré, borné au questionnaire', async () => {
    tool((h) => (
      <DISCTool
        {...h}
        initialDraftPromise={snapshot({ selections: { 0: selections[0] }, currentIdx: 99 })}
      />
    ))
    expect(await screen.findByText('Étape 2 / 24')).toBeInTheDocument()
  })
})

describe('Cercle de contrôle, Motivations, Valeurs', () => {
  test('Cercle : le tri enregistré en libellés rouvre sur la synthèse', async () => {
    const inControl = ['Mes limites', 'Mes réponses', 'Mon énergie']
    const outControl = [
      "L'opinion des autres",
      'Le futur',
      'Le comportement des autres',
      'Les résultats',
      'Le passé',
      "La façon de m'exprimer",
      'Avec qui je passe du temps',
      'Vieillir',
      'Mon attitude',
      'Mes émotions',
      'Le temps qui passe',
      'Ce que disent les gens de moi',
      'Ma façon de traiter les autres',
      'Événements extérieurs',
      'Mon discours interne',
      'La façon dont on me traite',
      'Ce que pensent les gens de moi',
    ]
    const { user, onSave, onSaveDraft } = tool((h) => (
      <CircleOfControlTool
        {...h}
        initialDraftPromise={snapshot({ inControl, outControl }, COMPLETED)}
      />
    ))
    expect(await screen.findByText('Analyse terminée !')).toBeInTheDocument()
    expect(screen.getByText('Mon énergie')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Transmettre le diagnostic' }))
    expect(onSave).toHaveBeenCalledWith({ inControl, outControl }, expect.any(Number))
    expect(onSaveDraft).not.toHaveBeenCalled()
  })

  test('Motivations : le classement enregistré s’affiche, les flèches ne rejouent rien', async () => {
    const matrix = emptyMotivationMatrix().map((row, i) => row.map((_, j) => (j > i ? i : null)))
    const labels = MOTIVATIONS.map((m) => m.label)
    const { onSave, onSaveDraft } = tool((h) => (
      <MotivationTool
        {...h}
        initialDraftPromise={snapshot({ matrix, ...motivationScores(matrix, labels) }, COMPLETED)}
      />
    ))
    expect(await screen.findByRole('heading', { name: 'Votre classement' })).toBeInTheDocument()
    expect(screen.getAllByText(labels[0]).length).toBeGreaterThan(0)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(onSave).not.toHaveBeenCalled()
    expect(onSaveDraft).not.toHaveBeenCalled()
  })

  test('Valeurs : classement repris à l’étape 2 ; sans classement, retour à l’étape 1', async () => {
    const selectedValues = SCHWARTZ_VALUES.map((v) => v.label)
    const peopleExercise = [{ name: 'Simone Veil', values: 'Courage' }]
    const { user, onSave, unmount } = tool((h) => (
      <ValuesTool
        {...h}
        initialDraftPromise={snapshot({ selectedValues, peopleExercise }, COMPLETED)}
      />
    ))
    expect(await screen.findByDisplayValue('Simone Veil')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enregistrer mon profil de valeurs' }))
    expect(onSave.mock.calls[0][0].selectedValues).toEqual(selectedValues)
    unmount()

    tool((h) => <ValuesTool {...h} initialDraftPromise={snapshot({}, COMPLETED)} />)
    await settle()
    expect(screen.queryByRole('button', { name: /Enregistrer mon profil/ })).toBeNull()
  })
})

// Le bodyparser enregistre `null` pour une chaîne vide (trouvé par l'E2E de #217).
describe('Textes laissés vides, enregistrés `null` : champs vides, sans erreur React', () => {
  test.each<[string, (promise: Promise<any>) => ReactElement, Record<string, unknown>]>([
    [
      'Cartographie',
      (p) => (
        <SkillMappingTool
          onSave={vi.fn()}
          onSaveDraft={vi.fn()}
          experiences={[]}
          initialDraftPromise={p}
        />
      ),
      { mapping: [{ id: 'a', mission: 'Paie', activity: null, proof: null }], narrative: null },
    ],
    [
      'Ciblage',
      (p) => <TargetingTool onSave={vi.fn()} onSaveDraft={vi.fn()} initialDraftPromise={p} />,
      { targets: [{ id: 'a', name: null, type: 'company', comment: null }] },
    ],
    [
      'Valeurs',
      (p) => <ValuesTool onSave={vi.fn()} onSaveDraft={vi.fn()} initialDraftPromise={p} />,
      { selectedValues: ['Le pouvoir'], peopleExercise: [{ name: 'A', values: null }] },
    ],
    [
      'Courbe de vie',
      (p) => <LifeCurveTool onSave={vi.fn()} onSaveDraft={vi.fn()} initialDraftPromise={p} />,
      {
        points: [
          { year: 2010, satisfaction: 5, label: 'A' },
          { year: 2012, satisfaction: 5, label: 'B' },
        ],
        reflection: { shape: null },
      },
    ],
  ])('%s', async (_, build, data) => {
    renderWithUser(build(snapshot(data, COMPLETED)))
    await settle()
    const fields = screen.getAllByRole('textbox')
    expect(fields.some((field) => (field as HTMLInputElement).value === '')).toBe(true)
  })
})
