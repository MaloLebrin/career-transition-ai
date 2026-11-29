import { DISC_TRAIT_PALETTE } from '#shared/constants/disc_wheel'
import type { DiscTrait } from './disc_questionnaire'

export type DiscSelection = { most: DiscTrait | ''; least: DiscTrait | '' }

export type DiscScores = Record<DiscTrait, number>

export const DISC_TRAITS: DiscTrait[] = ['D', 'I', 'S', 'C']

export const DISC_TRAIT_LABELS: Record<DiscTrait, string> = {
  D: 'Dominant',
  I: 'Influent',
  S: 'Stable',
  C: 'Consciencieux',
}

/**
 * Couleurs des traits : teintes de la charte partagées avec la roue DISC et le PDF
 * (`DISC_TRAIT_PALETTE`). Les noms de couleur (rouge, jaune…) restent ceux du modèle DISC.
 */
export const DISC_TRAIT_COLORS: Record<
  DiscTrait,
  { name: string; bg: string; text: string; ring: string; fill: string }
> = {
  D: {
    name: 'Rouge',
    bg: DISC_TRAIT_PALETTE.D.softBgClass,
    text: DISC_TRAIT_PALETTE.D.textClass,
    ring: DISC_TRAIT_PALETTE.D.ringClass,
    fill: DISC_TRAIT_PALETTE.D.barClass,
  },
  I: {
    name: 'Jaune',
    bg: DISC_TRAIT_PALETTE.I.softBgClass,
    text: DISC_TRAIT_PALETTE.I.textClass,
    ring: DISC_TRAIT_PALETTE.I.ringClass,
    fill: DISC_TRAIT_PALETTE.I.barClass,
  },
  S: {
    name: 'Vert',
    bg: DISC_TRAIT_PALETTE.S.softBgClass,
    text: DISC_TRAIT_PALETTE.S.textClass,
    ring: DISC_TRAIT_PALETTE.S.ringClass,
    fill: DISC_TRAIT_PALETTE.S.barClass,
  },
  C: {
    name: 'Bleu',
    bg: DISC_TRAIT_PALETTE.C.softBgClass,
    text: DISC_TRAIT_PALETTE.C.textClass,
    ring: DISC_TRAIT_PALETTE.C.ringClass,
    fill: DISC_TRAIT_PALETTE.C.barClass,
  },
}

export type DiscComputation = {
  version: 2
  blocksCount: number
  raw: DiscScores
  mostCount: DiscScores
  leastCount: DiscScores
  /** Normalisé 0..100 (arrondi). */
  percent: DiscScores
  dominant: DiscTrait
  secondary: DiscTrait
}

/** Nombre d'occurrences de chaque trait (valeurs vides ou invalides ignorées). */
function countTraits(values: unknown[]): DiscScores {
  const traits = values.filter(isTrait)
  return Object.fromEntries(
    DISC_TRAITS.map((trait) => [trait, traits.filter((value) => value === trait).length])
  ) as DiscScores
}

function isTrait(value: any): value is DiscTrait {
  return value === 'D' || value === 'I' || value === 'S' || value === 'C'
}

/**
 * Calcule les scores DISC à partir des sélections.
 * - most => +1
 * - least => -1
 */
export function computeDiscFromSelections(
  selections: Record<number, DiscSelection>,
  blocksCount: number
): DiscComputation {
  const picks = Object.values(selections)
  const mostCount = countTraits(picks.map((sel) => sel?.most))
  const leastCount = countTraits(picks.map((sel) => sel?.least))
  const raw = Object.fromEntries(
    DISC_TRAITS.map((trait) => [trait, mostCount[trait] - leastCount[trait]])
  ) as DiscScores

  // Normalisation simple sur l’intervalle théorique [-N, +N]
  // percent = (score + N) / (2N) * 100
  const N = Math.max(1, blocksCount)
  const percent: DiscScores = {
    D: Math.round(((raw.D + N) / (2 * N)) * 100),
    I: Math.round(((raw.I + N) / (2 * N)) * 100),
    S: Math.round(((raw.S + N) / (2 * N)) * 100),
    C: Math.round(((raw.C + N) / (2 * N)) * 100),
  }

  const order: DiscTrait[] = [...DISC_TRAITS]

  const sorted = order.sort((a, b) => {
    const byPercent = percent[b] - percent[a]
    if (byPercent !== 0) return byPercent

    const byMost = mostCount[b] - mostCount[a]
    if (byMost !== 0) return byMost

    const byLeast = leastCount[a] - leastCount[b] // moins de "least" est meilleur
    if (byLeast !== 0) return byLeast

    // ordre stable final
    return 0
  })

  const dominant = sorted[0]
  const secondary = sorted[1] ?? sorted[0]

  return {
    version: 2,
    blocksCount,
    raw,
    mostCount,
    leastCount,
    percent,
    dominant,
    secondary,
  }
}
