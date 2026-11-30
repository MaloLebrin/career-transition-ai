import type { Locator, Page } from '@playwright/test'

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Champ de formulaire par son libellé exact. Deux particularités de `ui/Input` :
 * - le libellé d'un champ requis se termine par un astérisque (`aria-hidden`,
 *   mais présent dans le texte du `<label>`) ;
 * - le conteneur est lui aussi étiqueté (`role="group"`, `aria-labelledby`) :
 *   `getByLabel` seul trouve deux éléments, on garde le contrôle de saisie.
 */
export function field(scope: Page | Locator, label: string): Locator {
  const exactLabel = new RegExp(`^\\s*${escapeRegExp(label)}\\s*\\*?\\s*$`)
  return scope.getByLabel(exactLabel).and(scope.locator('input, textarea, select'))
}
