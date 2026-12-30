# 2026-12-30 — Documentation remise à jour, un seul hébergement décrit (#232)

La documentation décrivait deux hébergements et des écrans disparus. Elle suit maintenant le code :
la production tourne sur le VPS, et un tag `vX.Y.Z` met en production.

- **Render retiré.** `render.yaml`, `docs/deploiement/`, `docs/DEPLOYMENT_TEST.md`,
  `docs/hosting.md` et le mode `migrate-and-serve` de l'image. Ce qui servait encore est repris dans
  `docs/DEPLOYMENT.md`, réécrit. Une garde refuse toute nouvelle mention.
- **Mise en production.** `docs/PRODUCTION_CHECKLIST.md` devient une procédure ordonnée : contrôles
  avant publication (#169, #269, #273, #276, #277), publication, activation du paiement, ouverture
  des inscriptions.
- **Fonctionnalités.** `docs/FEATURES.md` réécrit par rôle.
- **Super admin initial.** `seed` exige `ADMIN_EMAIL` en plus de `ADMIN_PASSWORD` ; aucune adresse
  n'est plus écrite dans le code. Si un super admin existe avec une autre adresse, le seeder refuse
  sans rien modifier. **À faire sur le serveur** : ajouter `ADMIN_EMAIL` au `.env` avant le prochain
  `seed`.
- **Corrigés aussi.** ONBOARDING, MAIL, STRIPE (contestations bancaires), SEO_AUDIT, QUEUES, README,
  recette manuelle, `CLAUDE.md` et règles (AdonisJS v7, jobs, middlewares).
- **Ancien nom.** Le slug `ai-transition-carriere` et la racine Cloudinary `career-transition`
  restent : ils désignent des données de production.
