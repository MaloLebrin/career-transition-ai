# 2026-11-30 — E2E : un serveur Vite bloqué n'épuise plus le job CI

En CI, un job `test-e2e` a atteint sa limite de 20 min : après le préchauffage, plus aucune
page ne s'hydratait (optimiseur de dépendances Vite bloqué, non reproduit en local).

- **Préchauffage strict** (`tests/e2e/specs/warmup.setup.ts`) : chaque page doit s'hydrater,
  avec quelques rechargements ; sinon il échoue et les zones qui en dépendent sont sautées.
- **Arrêt anticipé** : `maxFailures: 10` en CI (`playwright.config.ts`).
- **Diagnostic** : `waitForHydration` accepte un délai et nomme les modules servis en erreur.
- **Traces conservées** : le rapport Playwright est publié aussi quand le job est annulé.
