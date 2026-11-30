/**
 * Initiales d'un nom pour une pastille d'avatar : première lettre du premier et
 * du dernier mot (« Marie-Claire Dupont » → « MD », « Éloïse » → « É »),
 * en majuscules, accents conservés. Repli « ? » pour un nom vide.
 *
 * Remplace l'avatar DiceBear, qui envoyait le nom à un service tiers et que la
 * CSP bloquait (`config/shield.ts`).
 */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const first = Array.from(words[0])[0]
  const last = words.length > 1 ? Array.from(words.at(-1)!)[0] : ''
  return `${first}${last}`.toLocaleUpperCase('fr-FR')
}
