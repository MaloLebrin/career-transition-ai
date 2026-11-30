/**
 * Niveaux de maîtrise d'une compétence saisis par le candidat (profil carrière,
 * onglet « Compétences » et modale d'ajout).
 */
export const SKILL_LEVELS = [1, 2, 3, 4, 5] as const

export type SkillLevel = (typeof SKILL_LEVELS)[number]

export const SKILL_LEVEL_LABELS: Record<SkillLevel, string> = {
  1: 'Débutant',
  2: 'Intermédiaire',
  3: 'Confirmé',
  4: 'Avancé',
  5: 'Expert',
}

/** Libellé d'un niveau, ou `undefined` hors de l'échelle 1–5. */
export function skillLevelLabel(level: number): string | undefined {
  return SKILL_LEVEL_LABELS[level as SkillLevel]
}
