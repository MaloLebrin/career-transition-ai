/**
 * Champs de texte d'une saisie relue : le bodyparser enregistre `null` à la place d'une
 * chaîne vide (`convertEmptyStringsToNull`), un champ contrôlé React exige une chaîne.
 * Réservé aux objets dont les champs vides sont des textes.
 */
export function restoreEmptyTexts<T extends object>(saved: T | null | undefined): T {
  return Object.fromEntries(
    Object.entries(saved ?? {}).map(([key, value]) => [key, value ?? ''])
  ) as T
}
