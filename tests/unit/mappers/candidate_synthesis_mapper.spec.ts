import { mapCandidateSynthesis, SYNTHESIS_PEOPLE_COUNT } from '#mappers/candidate_synthesis_mapper'
import type { CandidateEmployeeDto, ExerciseResultDto } from '#dtos/employee_dto'
import { test } from '@japa/runner'

const HIDDEN = 'donnee-absente-du-pdf'

const result = (overrides: Partial<ExerciseResultDto>): ExerciseResultDto => ({
  id: 1,
  type: 'DISC',
  date: '2030-01-01',
  duration: 60,
  data: {},
  status: 'completed',
  ...overrides,
})

const employee = (overrides: Partial<CandidateEmployeeDto> = {}): CandidateEmployeeDto => ({
  id: 7,
  organizationId: 3,
  name: 'Jeanne Test',
  email: 'jeanne@example.com',
  currentRole: 'Comptable',
  targetRole: 'Formatrice',
  skills: [{ name: 'Excel', level: 4 }],
  summary: '  ',
  experiences: [],
  educations: [],
  status: 'active',
  onboarded: true,
  accountType: 'b2b',
  exercises: [],
  plan: [],
  ...overrides,
})

/** Données affichées pour un exercice, une fois réduites à ce que montre le PDF. */
const shownData = (type: ExerciseResultDto['type'], data: unknown) =>
  mapCandidateSynthesis(employee({ exercises: [result({ type, data })] }), [1]).results[0].data

test.group('mapCandidateSynthesis (#236)', () => {
  test('n’envoie que les rubriques du PDF', ({ assert }) => {
    const view = mapCandidateSynthesis(employee(), [])
    assert.deepEqual(view, {
      name: 'Jeanne Test',
      email: 'jeanne@example.com',
      roleText: 'Comptable › Formatrice',
      summary: null,
      experiences: [],
      educations: [],
      skills: [{ name: 'Excel', level: 4 }],
      results: [],
    })
  })

  test('résultats : seulement ceux retenus par la synthèse, du plus récent au plus ancien', ({
    assert,
  }) => {
    const exercises = [
      result({ id: 1, date: '2030-01-01' }),
      result({ id: 2, type: 'VALUES', date: '2030-03-01', qualitativeAnalysis: ' Analyse ' }),
      result({ id: 3, type: 'PERSONALITY', date: '2030-02-01', status: 'draft' }),
    ]
    const { results } = mapCandidateSynthesis(employee({ exercises }), [1, 2])
    assert.deepEqual(
      results.map(({ id, type, qualitativeAnalysis }) => [id, type, qualitativeAnalysis]),
      [
        [2, 'values', 'Analyse'],
        [1, 'disc', null],
      ]
    )
  })

  test('données de chaque exercice réduites à ce que son graphique montre', ({ assert }) => {
    const ranked = Array.from({ length: 14 }, (_, index) => `Motivation ${index + 1}`)
    const motivation = shownData('MOTIVATION', { ranked, matrix: [HIDDEN], scores: {} })
    assert.lengthOf(motivation.top as unknown[], 5)
    assert.lengthOf(motivation.bottom as unknown[], 5)
    assert.notInclude(JSON.stringify(motivation), 'Motivation 7')

    const people = Array.from({ length: 9 }, () => ({ name: 'P', values: 'V', note: HIDDEN }))
    const values = shownData('VALUES', {
      selectedValues: ['Autonomie'],
      peopleExercise: people,
      brouillon: HIDDEN,
    })
    assert.lengthOf(values.peopleExercise as unknown[], SYNTHESIS_PEOPLE_COUNT)

    const others = [
      shownData('DISC', { D: 1, I: 2, S: 3, C: 4, answers: HIDDEN }),
      shownData('PERSONALITY', { openness: 5, answers: HIDDEN }),
      shownData('LIFE_CURVE', { points: [], reflection: {}, step: HIDDEN }),
      shownData('CIRCLE_OF_CONTROL', { inControl: ['a'], outControl: [], step: HIDDEN }),
      shownData('SKILL_MAPPING', { jobTitle: 'x', mapping: [], step: HIDDEN }),
      shownData('CV_ANALYSIS', { texte: HIDDEN }),
    ]
    assert.deepEqual(others[0], { D: 1, I: 2, S: 3, C: 4 })
    assert.notInclude(JSON.stringify([motivation, values, others]), HIDDEN)
  })

  test('ciblage : cibles et plan d’action, y compris un résultat sans plan', ({ assert }) => {
    const action = { id: 'a', label: 'Appeler', dueDate: null, done: false }
    const data = shownData('TARGETING', {
      targets: [{ id: '1', name: 'AFPA', type: 'Entreprise', actions: [action] }, { name: 'B' }],
    })
    assert.deepEqual(data, {
      targets: [
        { name: 'AFPA', type: 'Entreprise', actions: [action] },
        { name: 'B', actions: [] },
      ],
    })
  })
})
