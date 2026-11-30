# Tests

## Suites

| Suite            | Répertoire          | Commande            | Isolation DB                                              |
| ---------------- | ------------------- | ------------------- | --------------------------------------------------------- |
| `unit`           | `tests/unit`        | `pnpm test`         | par groupe : `testUtils.db().withGlobalTransaction()`     |
| `integration`    | `tests/integration` | `pnpm test`         | `testUtils.db().withGlobalTransaction()` (toute la suite) |
| `functional`     | `tests/functional`  | `pnpm test`         | `truncateDb()` (`tests/utils/db.ts`)                      |
| Inertia (Vitest) | `tests/inertia`     | `pnpm test:inertia` | —                                                         |
| E2E (Playwright) | `tests/e2e`         | `pnpm test:e2e`     | base dédiée, données neuves par scénario ([E2E](E2E.md))  |

`pnpm test` lance `unit`, `integration` et `functional`. Un fichier seul :

```bash
node ace test unit --files="services/exercise_results_service"
```

## Base de test : PostgreSQL, jamais SQLite

Les tests backend tournent sur **PostgreSQL**, comme la production. SQLite a été retiré :
les deux moteurs divergent (booléens, JSON, contraintes `CHECK` posées uniquement `if isPostgres`,
comportement des transactions), et une suite verte sur SQLite ne prouvait rien de la base réelle —
le rollback de `1771949787309_create_support_appointments_table` était cassé sur Postgres sans
qu'aucun test ne le voie.

La base de test est le service `postgres_test` du `docker-compose.yml` (profil `test`, port hôte
`5432`, base/utilisateur/mot de passe `test`). Elle ne démarre pas avec `docker compose up` et ses
données vivent en tmpfs : rien à nettoyer.

```bash
pnpm test:db:up     # démarre postgres_test et attend qu'il soit prêt
pnpm test           # suites unit, integration, functional
pnpm test:db:down   # arrête le conteneur
```

Le Postgres de **dev** (`postgres`, port hôte `5439`) n'est jamais touché par les tests. Trois
fichiers déclarent la base de test et **doivent rester alignés** : `.env.test`, le service
`postgres_test` du compose, et le bloc `env:` des jobs de tests de `.github/workflows/ci.yml`.

`.env.test` est chargé automatiquement par AdonisJS quand `NODE_ENV=test` (ce que fait
`bin/test.ts`), par-dessus un éventuel `.env` : pas besoin de le copier. `tests/bootstrap.ts`
refuse de tourner avec un autre `NODE_ENV` — la suite tronque des tables.

### Pourquoi `truncateDb()` et pas une transaction globale en `functional`

Le serveur HTTP tourne dans le même process, mais ses handlers passent par des **connexions du
pool distinctes** de celle du test : une transaction globale ouverte côté test leur est invisible,
et les données créées par le test n'existent pas pour le handler. D'où le truncate entre chaque
test (`group.each.setup(() => truncateDb())`). `tests/bootstrap.ts` porte ce choix dans
`configureSuite`.

`truncateDb()` n'appelle pas `testUtils.db().truncate()` : cet helper rejoue `migration:run` avant
chaque test, avec prise et relâchement du verrou consultatif Postgres sur des connexions du pool
potentiellement différentes — ce qui finit en « Migration completed, but unable to release database
lock » en cascade. Les migrations sont jouées une fois pour toutes par le hook global ; entre deux
tests, seul `db:truncate` est utile.

### Un échec de requête invalide toute la transaction

Sur Postgres, une requête en erreur (contrainte unique, CHECK…) met la transaction englobante en
état `aborted` : toute requête suivante échoue avec « current transaction is aborted ». Un code qui
**attrape** une violation pour se replier (cf. `ExerciseResultsService.saveDraft`) doit donc isoler
l'écriture risquée dans sa propre transaction (`db.transaction(...)`, qui devient un savepoint sous
`withGlobalTransaction()`), sans quoi le repli échoue dès qu'il s'exécute dans une transaction — en
test comme chez un futur appelant transactionnel.

### Tests de concurrence : suite `functional`

Une course (deux requêtes simultanées) se teste par `Promise.allSettled` de deux appels de
service. Sous `withGlobalTransaction()`, les deux appels partagent **une** connexion : un verrou
`FOR UPDATE` ne bloque rien et le test ne prouve rien. Ces tests vivent donc dans
`tests/functional/concurrency/` (`truncateDb()`, une connexion du pool par appel), même s'ils
n'envoient aucune requête HTTP (#173).

## Organisation des specs (calquée sur boat-management)

| Où                                       | Quoi                                                                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/<miroir de app/>`            | logique pure : validateurs, middlewares (faux contexte), mappers, DTOs                                                                |
| `tests/unit/shared/`                     | helpers de `shared/` côté serveur (prompts IA, cas d'usage…)                                                                          |
| `tests/integration/{services,jobs,…}/`   | services, jobs, modèles qui touchent la base                                                                                          |
| `tests/functional/<domaine>/<ressource>` | routes HTTP de bout en bout : un fichier par ressource, un dossier par domaine (`auth`, `candidat`, `conseiller`, `admin`, `access`…) |
| `tests/inertia/`                         | composants, pages, hooks et helpers React (Vitest)                                                                                    |
| `tests/support/`                         | helpers partagés des suites Japa (ci-dessous)                                                                                         |

### Client HTTP des tests `functional`

`tests/bootstrap.ts` branche `@japa/api-client` et les plugins `session`, `auth` et `inertia`
d'AdonisJS. En test, `SESSION_DRIVER=memory` : `loginAs()` écrit directement dans la session,
sans rejouer le formulaire de login.

```ts
test('le conseiller voit sa liste', async ({ client, assert }) => {
  const advisor = await createAdvisor()
  const response = await client
    .get('/dashboard/conseiller/employees')
    .loginAs(advisor)
    .withInertia()
  assertPage(assert, response, 'dashboard/conseiller/employees/Index', ['employees'])
})
```

- **Toujours épingler le composant** (`assertPage` / `assertInertiaComponent`) : superagent suit
  les redirections, et un GET protégé renvoyé vers `/auth/login` répond… 200 sur la page de login.
- `.redirects(0)` pour inspecter une redirection elle-même (`assertRedirectsTo`).
- Erreurs de validation : `assertFieldErrors()` / `assertNoFieldErrors()` lisent le flash
  `inputErrorsBag` — la macro `assertHasValidationError()` du plugin lit `errors` et ne voit rien.

### `tests/support/`

| Fichier           | Rôle                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `actors.ts`       | `createAdvisor()`, `createAdmin()`, `createSuperAdmin()`, `createCandidate()`… — rôle toujours explicite (la factory en tire un au hasard) |
| `inertia_page.ts` | `assertPage()` : composant épinglé + présence des props attendues                                                                          |
| `validation.ts`   | `assertFieldErrors()`, `assertNoFieldErrors()`                                                                                             |
| `http_context.ts` | `makeCtx()` / `makeNext()` : faux `HttpContext` qui **enregistre** redirections, refus et appels d'auth, pour les specs unit de middleware |

Les journaux de `makeCtx()` sont des références vivantes (tableaux, objets compteurs), jamais
des accesseurs : un spec qui les déstructure figerait sinon la valeur d'un getter.

### Lancer plusieurs suites en parallèle en local

Les variables d'environnement du process priment sur `.env.test` : pour faire tourner deux
suites en même temps sans qu'elles se tronquent mutuellement, donner à chacune sa base et son port.

```bash
DB_DATABASE=test_a PORT=3401 node ace test functional --files=tests/functional/auth/login.spec.ts
```

## CI — shards générés depuis l'arborescence

Le job `test-backend` tourne en shards parallèles, chacun avec son propre conteneur Postgres
éphémère (service GitHub Actions). Un job d'agrégation `test-backend` (`needs` sur la matrice et
sur les shards) reste l'unique check requis pour la protection de branche.

La matrice **n'est pas écrite à la main** : le job `plan` exécute
`scripts/ci_test_shards.mjs`, qui balaie `tests/functional/` et répartit les specs. Une allowlist
`--files` maintenue dans le workflow serait un angle mort silencieux : un nouveau répertoire de
specs passerait en local et ne tournerait jamais en CI, sans qu'aucun job n'échoue.

```bash
node scripts/ci_test_shards.mjs --explain     # la répartition, lisible
node scripts/ci_test_shards.mjs               # le JSON consommé par la CI
node scripts/ci_test_shards.mjs --shards=4    # simuler un autre découpage
node scripts/ci_test_shards.mjs --unit-only   # matrice d'une PR de doc seule
```

**Répartition au fichier près, pas au répertoire**, pondérée par le nombre de `test(...)` de chaque
fichier, par LPT. Le nombre effectif de shards est plafonné au nombre de fichiers : un shard sans
filtre (`files: ''`) ne tournerait pas « rien », il rejouerait toute la suite.

**Si la CI devient trop longue** : augmenter `FUNCTIONAL_SHARD_COUNT` dans
`scripts/ci_test_shards.mjs`. Rien d'autre à toucher — la matrice, les noms de jobs et les filtres
suivent. Le plancher reste l'installation des dépendances et le démarrage de Postgres par shard
(~1 min), donc au-delà d'une poignée de shards le gain se tasse.

`tests/unit/hygiene/ci_shards.spec.ts` garde l'invariant : il rejoue l'algorithme de filtrage de
Japa sur les filtres émis et échoue en **nommant** tout spec qui ne serait couvert par aucun shard
(ou par plusieurs). Il relit le disque au lieu d'importer la liste du générateur : une garde qui
partage sa source avec sa cible hérite de ses angles morts.

### Sémantique de `--files`

Japa (`FilesManager#grep`) retient un fichier si son chemin absolu `endsWith()` le filtre, ou si
chaque segment du filtre, lu depuis la fin, est un **suffixe** du segment correspondant du chemin
privé de son `.spec.ts`. Deux conséquences :

- un chemin relatif complet (`tests/functional/dashboard_routes.spec.ts`) désigne exactement un
  fichier — c'est ce qu'émet le générateur ;
- un filtre par segment déborde : `services/employee` matche aussi `services/employee_synthesis`,
  et `dossier/*` ne couvre qu'**un seul niveau** (pas de glob récursif `**`).

## Les autres jobs de la CI

| Job                | Commande                                              | Note                                                                 |
| ------------------ | ----------------------------------------------------- | -------------------------------------------------------------------- |
| `plan`             | `git diff`, `node scripts/ci_test_shards.mjs`         | fichiers modifiés + matrice ; sauté sur une PR en draft              |
| `checks`           | `pnpm lint`, `pnpm typecheck`, `pnpm test:inertia`    | un seul job ; `tsconfig.json` exclut `tests/` (specs non typés)      |
| `test-e2e`         | `pnpm test:e2e`                                       | Playwright + Chromium, rapport et traces en artefact ([E2E](E2E.md)) |
| `test-backend`     | voir ci-dessus                                        | agrégation des shards                                                |
| `smoke-prod-build` | `pnpm run build`, `node scripts/smoke_prod_build.mjs` | tient lieu de job `build`, voir ci-dessous                           |
| `docker-image`     | `docker/build-push-action` + `smoke_compose_prod.sh`  | seulement si l'image ou `deploy/` peuvent changer ; couches en cache |

`pnpm/action-setup@v4` est appelé **sans** `version:` : l'action lit `packageManager` de
`package.json`, qui reste la source unique de vérité (avec le `Dockerfile`). Les deux en même
temps font échouer le setup (« Multiple versions of pnpm specified »).

### Coût de la CI

Le workflow est réglé pour consommer le moins de minutes possible :

- **Pas de CI sur une PR en draft.** Le job `plan` est sauté, et tous les autres en dépendent.
  La CI part au passage en « Ready for review » ; repasser en draft annule le run en cours.
- **Un push annule le run précédent** de la même PR (`concurrency` + `cancel-in-progress`). Pas
  sur `main` : chaque run n'y regarde que les commits de son push (`github.event.before`..`HEAD`),
  donc un run annulé laisserait ses changements sans test.
- **Fichiers modifiés** : diff contre la base de la PR, ou contre `github.event.before` sur un
  push, en `--no-renames` (un fichier sorti de `deploy/` compte par son ancien chemin). Base
  introuvable (nouvelle branche, `workflow_dispatch`) → CI complète.
- **PR de doc seule** (Markdown, `docs/`, `.claude/`, `.cursor/`) : seul le shard
  `unit-integration` tourne (`--unit-only`), parce qu'il porte la garde des liens
  `docs_links.spec.ts`.
- **`docker-image`** ne tourne que si `Dockerfile`, `.dockerignore`, `docker/`, `deploy/`,
  `scripts/smoke_compose_prod.sh`, les manifestes pnpm ou le workflow changent. Le reste du build
  est couvert par `smoke-prod-build`. Les couches sont mises en cache (`type=gha`), lu partout
  et écrit depuis `main` seulement.
- **Lint, typecheck et Vitest partagent un job** (`checks`) : une seule installation, et une minute
  facturée au lieu de trois. Le job `build` a disparu : `smoke-prod-build` construit déjà l'app.
- `timeout-minutes` sur chaque job, pour qu'un run bloqué ne brûle pas 6 h.

Pas de `paths-ignore` : un workflow non déclenché laisse les checks requis « en attente » pour
toujours, alors qu'un job sauté (`skipped`) compte comme un succès pour la protection de branche.
Checks à exiger : `test-backend`, `lint · typecheck · test-frontend`, `smoke-prod-build`,
`docker-image`. Lancer la CI complète à la main : onglet Actions → CI → « Run workflow »
(`workflow_dispatch`).

### Test de fumée du build de production

Aucune suite ne démarre `build/` : le bundle SSR résolu sous `build/build/…` (500 sur toutes les
pages) ou les jobs de queue introuvables depuis `build/` sont passés au travers d'une CI verte. Le
job `smoke-prod-build` construit l'app, la copie **hors du dépôt** (sinon Node remonte au
`node_modules` racine et masque une dépendance de dev importée au runtime), installe les seules
dépendances de prod, joue les migrations puis lance `scripts/smoke_prod_build.mjs`, qui échoue si :

- `GET /health` ne répond pas 200 ;
- `GET /` ou `GET /auth/login` ne répond pas 200 avec la racine Inertia rendue par le SSR ;
- un asset `/assets/…` référencé par ces pages (manifest Vite) ne répond pas 200 ;
- le worker de queue s'arrête, ou les logs serveur/worker contiennent une erreur (`level >= 50`)
  ou « No jobs found for locations ».

En local, avec la base de test démarrée (`pnpm test:db:up`) et les variables du bloc `env:` du job
exportées (`NODE_ENV=production`…) :

```bash
pnpm build
(cd build && node ace.js migration:run --force)
node scripts/smoke_prod_build.mjs --app-dir=build
```

Les helpers du script sont couverts par `tests/unit/hygiene/smoke_prod_build.spec.ts`.

## Couverture

```bash
pnpm test:coverage           # backend (c8) → coverage/backend
pnpm test:inertia:coverage   # frontend (Vitest v8) → coverage/frontend
```

`coverage/` est ignoré par git. Configuration : `.c8rc.json` et `vitest.config.ts`.

## Typecheck / lint

- `pnpm typecheck`
- `pnpm lint`
