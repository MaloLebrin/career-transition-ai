# 2026-11-30 — Tests E2E : socle Playwright et smoke

Premier lot de la suite de bout en bout : un vrai navigateur contre l'application complète (SSR,
hydratation, session, CSRF), lancé en local par `pnpm test:e2e` et en CI sur chaque PR.

- **Harnais.** `tests/e2e/server/start.ts` sert l'app avec les fakes Stripe et Cloudinary de
  `tests/support`, une boîte mail en mémoire et des routes de pilotage `/__e2e/*` (scénarios de
  données, connexion rapide, e-mails, paiement simulé) — rien dans `app/`, `start/` ni le build de
  production. Base dédiée `career_transition_ai_e2e`.
- **Smoke.** Pages publiques sans erreur, `/health`, `robots.txt`, `sitemap.xml`, 404, connexion
  par le formulaire et redirection de chaque rôle, mauvais mot de passe, déconnexion par la modale,
  cloisonnement des espaces (403).
- **Garde-fous.** Un spec échoue sur toute exception JS, erreur console ou réponse 5xx.
- **CI économe.** Specs rangés par zone (`public`, `auth`, `acces`…, un projet Playwright chacune) ;
  `scripts/ci_e2e_plan.mjs` ne lance que les zones touchées par la PR, regroupées dans le moins de
  jobs possible (un de plus par tranche de 40 tests, 3 au plus), check agrégé `test-e2e`. Chromium
  headless seul et en cache, une seule relance. `pnpm typecheck:e2e` dans `checks`.
- **Vite.** `tmp/` sort du watcher : les rapports Playwright y sont écrits et rechargeaient les pages.
- **Défaut relevé.** L'avatar de l'en-tête charge une image `api.dicebear.com` que la CSP bloque
  (toléré dans `tests/e2e/fixtures.ts` en attendant son correctif).
- **Doc.** `docs/E2E.md`.
