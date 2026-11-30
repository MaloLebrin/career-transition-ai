import type { Page } from '@playwright/test'

/**
 * Attend que React ait hydraté le HTML rendu par le SSR. Avant, un clic sur
 * « Se connecter » soumet le `<form>` en natif — sans le jeton CSRF qu'ajoute
 * Inertia — et la requête est refusée. React pose une clé `__reactFiber$…` sur
 * chaque nœud qu'il a repris : on attend qu'aucun contrôle interactif n'en manque.
 *
 * En cas d'échec, l'erreur liste les modules Vite en erreur (statut ≥ 400) :
 * une page qui ne s'hydrate jamais vient presque toujours d'un serveur Vite
 * dont les dépendances pré-bundlées ont disparu (docs/E2E.md).
 */
export async function waitForHydration(
  page: Page,
  options: { timeout?: number } = {}
): Promise<void> {
  try {
    await page.waitForFunction(
      () => {
        const root = document.querySelector('[data-page]') ?? document.getElementById('app')
        if (!root) return false
        const controls = [...root.querySelectorAll('form, button, input, textarea, select, a')]
        if (controls.length === 0) return root.childElementCount > 0
        return controls.every((node) =>
          Object.keys(node).some((key) => key.startsWith('__reactFiber$'))
        )
      },
      undefined,
      { timeout: options.timeout }
    )
  } catch (error) {
    const failed = await failedModules(page)
    if (failed.length === 0) throw error
    throw new Error(
      `Page non hydratée (${page.url()}) — modules en erreur : ${failed.join(', ')}`,
      { cause: error }
    )
  }
}

/** Ressources de la page servies en erreur (statut lu par Chromium), si la page répond encore. */
async function failedModules(page: Page): Promise<string[]> {
  try {
    return await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map((entry) => entry as PerformanceResourceTiming)
        .filter((entry) => entry.responseStatus >= 400)
        .map((entry) => `${entry.responseStatus} ${new URL(entry.name).pathname}`)
    )
  } catch {
    return []
  }
}

/** `page.goto` suivi de l'hydratation : à utiliser avant toute interaction. */
export async function visit(page: Page, path: string) {
  const response = await page.goto(path)
  await waitForHydration(page)
  return response
}
