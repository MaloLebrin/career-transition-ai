import { describe, expect, test } from 'vitest'
import {
  MOTIVATION_COUNT,
  MOTIVATION_DUEL_COUNT,
  completeMotivationMatrix,
  emptyMotivationMatrix,
  motivationDuelNumber,
  motivationResumeState,
  motivationScores,
} from '../../../../shared/helpers/exercise/motivation_resume'

function filledMatrix(upTo = Number.POSITIVE_INFINITY) {
  let played = 0
  return emptyMotivationMatrix().map((row, i) =>
    row.map((_, j) => (j > i && played++ < upTo ? i : null))
  )
}

describe('completeMotivationMatrix', () => {
  test('231 duels joués : la matrice ; sinon null', () => {
    expect(completeMotivationMatrix(filledMatrix())).toEqual(filledMatrix())
    expect(completeMotivationMatrix(filledMatrix(230))).toBeNull()
    expect(completeMotivationMatrix(undefined)).toBeNull()
  })
})

describe('motivationResumeState', () => {
  test('matrice vide 22 × 22', () => {
    const matrix = emptyMotivationMatrix()
    expect(matrix).toHaveLength(MOTIVATION_COUNT)
    expect(
      matrix.every((row) => row.length === MOTIVATION_COUNT && row.every((c) => c === null))
    ).toBe(true)
  })

  test('rien à reprendre sans données ou sans duel joué', () => {
    expect(motivationResumeState(undefined)).toBeNull()
    expect(motivationResumeState({})).toBeNull()
    expect(
      motivationResumeState({ matrix: emptyMotivationMatrix(), currentI: 0, currentJ: 1 })
    ).toBeNull()
  })

  // Non-régression : un résultat terminé (ranked/scores/matrix, sans currentI/currentJ)
  // était repris tel quel par l'outil, qui affichait « NaN% » et des options vides.
  test('résultat terminé : rien à reprendre', () => {
    expect(
      motivationResumeState({ ranked: [], scores: {}, matrix: filledMatrix(), step: 2 })
    ).toBeNull()
  })

  test('garde la position enregistrée quand elle désigne un duel non joué', () => {
    const resume = motivationResumeState({ matrix: filledMatrix(3), currentI: 0, currentJ: 4 })
    expect(resume).toMatchObject({ currentI: 0, currentJ: 4 })
    expect(resume!.matrix[0][1]).toBe(0)
  })

  test('sans position valide, reprend au premier duel non joué', () => {
    expect(motivationResumeState({ matrix: filledMatrix(21) })).toMatchObject({
      currentI: 1,
      currentJ: 2,
    })
    expect(
      motivationResumeState({ matrix: filledMatrix(3), currentI: 0, currentJ: 2 })
    ).toMatchObject({ currentI: 0, currentJ: 4 })
    expect(
      motivationResumeState({ matrix: filledMatrix(3), currentI: 'x', currentJ: 99 })
    ).toMatchObject({ currentI: 0, currentJ: 4 })
  })

  test('ignore les cellules invalides et complète une matrice tronquée', () => {
    const resume = motivationResumeState({ matrix: [[null, 0, 'a', 99]] })
    expect(resume).toMatchObject({ currentI: 0, currentJ: 2 })
    expect(resume!.matrix).toHaveLength(MOTIVATION_COUNT)
    expect(resume!.matrix[0][3]).toBeNull()
  })
})

describe('motivationScores', () => {
  const labels = Array.from({ length: MOTIVATION_COUNT }, (_, idx) => `M${idx}`)

  test('matrice complète : chaque motivation compte ses duels gagnés (231 au total)', () => {
    // Le plus petit index gagne toujours : M0 gagne 21 duels, M21 aucun.
    const matrix = emptyMotivationMatrix().map((row, i) => row.map((_, j) => (j > i ? i : null)))
    const { ranked, scores } = motivationScores(matrix, labels)

    expect(scores.M0).toBe(21)
    expect(scores.M21).toBe(0)
    expect(Object.values(scores).reduce((sum, n) => sum + n, 0)).toBe(231)
    expect(ranked).toEqual(labels)
  })

  test('ignore le triangle inférieur, les cellules vides et le hors-matrice', () => {
    const matrix = emptyMotivationMatrix()
    matrix[0][1] = 1 // duel joué : M1 gagne
    matrix[1][0] = 0 // triangle inférieur : ignoré
    matrix[2][3] = null
    const { ranked, scores } = motivationScores(matrix, labels)

    expect(scores.M1).toBe(1)
    expect(scores.M0).toBe(0)
    expect(ranked[0]).toBe('M1')
  })

  test('à égalité, garde l’ordre d’origine des libellés', () => {
    const { ranked } = motivationScores(emptyMotivationMatrix(), labels)
    expect(ranked).toEqual(labels)
  })
})

describe('motivationDuelNumber', () => {
  test('231 duels, numérotés de 1 à 231 dans l’ordre de jeu', () => {
    expect(MOTIVATION_DUEL_COUNT).toBe(231)
    expect(motivationDuelNumber(0, 1)).toBe(1)
    expect(motivationDuelNumber(0, MOTIVATION_COUNT - 1)).toBe(21)
    expect(motivationDuelNumber(1, 2)).toBe(22) // passage à la ligne suivante
    expect(motivationDuelNumber(MOTIVATION_COUNT - 2, MOTIVATION_COUNT - 1)).toBe(231)
  })

  test('chaque duel a un numéro distinct et consécutif', () => {
    const numbers = emptyMotivationMatrix().flatMap((row, i) =>
      row.slice(i + 1).map((_, k) => motivationDuelNumber(i, i + 1 + k))
    )
    expect(numbers).toEqual(Array.from({ length: MOTIVATION_DUEL_COUNT }, (_, n) => n + 1))
  })
})
