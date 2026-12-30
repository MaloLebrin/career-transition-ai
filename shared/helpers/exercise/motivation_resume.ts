import type {
  MotivationMatrix,
  MotivationResumeState,
  MotivationScores,
} from '#shared/types/exercise/motivation'

/** Nombre de motivations comparées deux à deux (231 duels). */
export const MOTIVATION_COUNT = 22

/** Nombre de duels de l'exercice : chaque paire de motivations une fois (231). */
export const MOTIVATION_DUEL_COUNT = (MOTIVATION_COUNT * (MOTIVATION_COUNT - 1)) / 2

/**
 * Numéro (1 à `MOTIVATION_DUEL_COUNT`) du duel `i` contre `j` (`i < j`), dans
 * l'ordre où l'exercice les joue : ligne par ligne, puis colonne par colonne.
 * Les lignes précédentes comptent `N - 1`, `N - 2`, …, `N - i` duels, soit
 * `i × (N - 1) - i × (i - 1) / 2`.
 */
export function motivationDuelNumber(i: number, j: number): number {
  const before = i * (MOTIVATION_COUNT - 1) - (i * (i - 1)) / 2
  return before + (j - i)
}

export function emptyMotivationMatrix(): MotivationMatrix {
  return Array.from({ length: MOTIVATION_COUNT }, () =>
    Array.from({ length: MOTIVATION_COUNT }, () => null)
  )
}

/**
 * Scores de l'exercice Motivations : nombre de duels gagnés par chaque
 * motivation (triangle supérieur de la matrice, cellule = index du gagnant), et
 * libellés classés du plus au moins choisi (ordre d'origine à égalité).
 */
export function motivationScores(matrix: MotivationMatrix, labels: string[]): MotivationScores {
  const winners = matrix
    .slice(0, MOTIVATION_COUNT)
    .flatMap((row, i) => row.slice(i + 1, MOTIVATION_COUNT))
    .filter((winner): winner is number => winner !== null)
  const scores = Object.fromEntries(
    labels.map((label, idx) => [label, winners.filter((winner) => winner === idx).length])
  )
  const ranked = [...labels].sort((a, b) => scores[b] - scores[a])
  return { ranked, scores }
}

function normalizeMatrix(raw: unknown): MotivationMatrix {
  const rows = Array.isArray(raw) ? raw : []
  return emptyMotivationMatrix().map((row, i) =>
    row.map((_, j) => {
      const cell = Array.isArray(rows[i]) ? rows[i][j] : null
      return Number.isInteger(cell) && cell >= 0 && cell < MOTIVATION_COUNT ? cell : null
    })
  )
}

function isDuel(i: unknown, j: unknown): i is number {
  return (
    Number.isInteger(i) &&
    Number.isInteger(j) &&
    (i as number) >= 0 &&
    (i as number) < (j as number) &&
    (j as number) < MOTIVATION_COUNT
  )
}

/** Matrice dont les 231 duels sont joués, ou `null` : le classement est alors relu tel quel (#217). */
export function completeMotivationMatrix(raw: unknown): MotivationMatrix | null {
  const matrix = normalizeMatrix(raw)
  const complete = matrix.every((row, i) => row.slice(i + 1).every((cell) => cell !== null))
  return complete ? matrix : null
}

/**
 * Reprise de l'exercice Motivations à partir de données enregistrées (brouillon ou
 * résultat terminé). Garde la position enregistrée si elle désigne un duel non joué,
 * sinon reprend au premier duel non joué. Renvoie `null` quand il n'y a rien à
 * reprendre — données absentes, aucun duel joué ou matrice complète
 * (cf. `completeMotivationMatrix`).
 */
export function motivationResumeState(data: unknown): MotivationResumeState | null {
  const source = (data ?? {}) as { matrix?: unknown; currentI?: unknown; currentJ?: unknown }
  const matrix = normalizeMatrix(source.matrix)
  const duels = matrix.flatMap((row, i) =>
    row.slice(i + 1).map((cell, k) => ({ i, j: i + 1 + k, cell }))
  )
  const firstOpen = duels.find((duel) => duel.cell === null)
  if (!firstOpen || duels.every((duel) => duel.cell === null)) return null

  const { currentI, currentJ } = source
  if (isDuel(currentI, currentJ) && matrix[currentI][currentJ as number] === null) {
    return { matrix, currentI, currentJ: currentJ as number }
  }
  return { matrix, currentI: firstOpen.i, currentJ: firstOpen.j }
}
