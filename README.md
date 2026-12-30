# jumpUjob

Application d’accompagnement à la transition de carrière (conseillers, candidats, exercices).

## Documentation

- **[Workflow d'onboarding candidat](docs/ONBOARDING.md)** — Invitation par email, création du mot de passe via lien unique, accès au dashboard.
- **[Tests](docs/TESTING.md)** — Suites Japa/Vitest, base de test Postgres, shards de CI, couverture.
- **[Toute la documentation](docs/README.md)** — Index : parcours produit, sous-systèmes, exploitation, qualité.
- **[Déploiement](docs/DEPLOYMENT.md)** et **[checklist de mise en production](docs/PRODUCTION_CHECKLIST.md)**.
- **[Parcours particulier (B2C)](docs/epics/b2c.md)** — Inscription en libre-service, exercices gratuits puis forfait Stripe ([docs/STRIPE.md](docs/STRIPE.md)), accompagnement par un expert interne ; recette dans [docs/MANUAL_TESTS.md](docs/MANUAL_TESTS.md) § 11, mise en production dans [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md).

## Tests

Les tests backend tournent sur PostgreSQL (service `postgres_test` du `docker-compose.yml`, profil `test`) :

```bash
# Démarrer la base de test
pnpm test:db:up

# Tests backend (Japa) — suites unit, integration, functional
pnpm test

# Tests frontend (Vitest)
pnpm test:inertia

# Arrêter la base de test
pnpm test:db:down
```

Détails (isolation, shards de CI, couverture) dans [docs/TESTING.md](docs/TESTING.md).
