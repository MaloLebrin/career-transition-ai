# 2026-12-24 — Release : `pnpm release` pose un tag de version

Le dépôt n'avait aucun outil de release. Il reçoit le script commun à plusieurs dépôts.

- **Commande.** `pnpm release <fix|feat|major|X.Y.Z> [--commit <ref>] [--dry-run] [--yes]` : tag annoté `vX.Y.Z` sur `origin/main`, puis Release GitHub en français (commits classés par type, fiches changelog liées).
- **Aucun déploiement.** Aucun workflow n'écoute les tags : la mise à jour du serveur reste manuelle (`docs/DEPLOYMENT.md` §3.1).
- **Fichiers.** `scripts/release.mjs` et `scripts/release_notes.mjs` (communs, à garder identiques), `scripts/release_config.mjs` (réglages de ce dépôt).
- **Tests.** `tests/unit/hygiene/release.spec.ts` et `release_notes.spec.ts`.
