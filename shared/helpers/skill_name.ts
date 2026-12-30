/** Nom de compétence tel qu'enregistré : rogné, espaces multiples réduits à un seul. */
export function normalizeSkillName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

/** Clé de comparaison : deux noms de même clé désignent la même compétence (#226). */
export function skillNameKey(name: string): string {
  return normalizeSkillName(name).toLowerCase()
}
