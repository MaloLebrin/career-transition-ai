# Tests E2E (Playwright)

Un vrai navigateur (Chromium) contre l'application complète : SSR Inertia, hydratation React,
sessions, CSRF, Transmit, redirections par rôle. Là où `tests/functional` teste une requête HTTP et
`tests/inertia` un composant isolé, un spec E2E rejoue un parcours d'utilisateur de bout en bout.

## Lancer la suite

```bash
pnpm test:e2e:install  # Chromium de Playwright, une fois
pnpm test:db:up        # Postgres de test (service postgres_test, port 5432)
pnpm test:e2e          # toute la suite (démarre le serveur E2E tout seul)
pnpm test:e2e --project=auth   # une zone (sous-dossier de tests/e2e/specs)
pnpm test:e2e auth/login       # un fichier
pnpm test:e2e:ui       # mode interactif (pas à pas, sélecteurs, traces)
pnpm test:e2e:report   # dernier rapport HTML (tmp/e2e/report)
```

Navigateur : `pnpm test:e2e:install` la première fois (et après une montée de version de Playwright). Un Chromium déjà installé
ailleurs se donne par `E2E_CHROMIUM_PATH=/chemin/vers/chromium`.

Le serveur E2E a son propre cache Vite (`VITE_CACHE_DIR=node_modules/.vite-e2e`, `tests/e2e/env.ts`) :
deux process Vite qui partagent un cache se le corrompent (pages servies sans leurs modules, non
hydratées). L'erreur d'hydratation liste les modules servis en erreur (`waitForHydration`,
`tests/e2e/pages/hydration.ts`).

**404 sur `/@vite/client` et `inertia/app.tsx`** (pages jamais hydratées, préchauffage en échec) :
cause trouvée et corrigée en #179. AdonisJS écoute le port HTTP _avant_ que le provider Vite crée
son serveur de dev, et le middleware de `@adonisjs/vite` mémorisait ce serveur dans son
constructeur (singleton). La sonde `/__e2e/ping` de Playwright, reçue dans cette fenêtre, le figeait
sans serveur Vite jusqu'à l'arrêt du process. `#middleware/vite_dev_server_middleware` (déclaré dans
`start/kernel.ts` à la place de celui du paquet, garde dans son spec) relit le serveur à chaque
requête. En plus, `GET /__e2e/ping` répond 503 tant que l'app n'a pas fini `ready()` et que le
serveur de dev Vite n'existe pas : Playwright ne lance préchauffage et specs qu'une fois Vite prêt.
Si le symptôme revient, chercher d'abord ce qui peut figer l'état de Vite au démarrage.

Restent trois garde-fous pour qu'un serveur cassé ne brûle pas tout le job : le préchauffage exige
l'hydratation de chaque page (quelques rechargements, puis échec — les zones qui en dépendent sont
sautées), `maxFailures: 10` en CI arrête la suite tôt, et le rapport Playwright est publié même
quand le job est annulé par sa limite de durée.

En local, un serveur E2E déjà lancé sur le port 3340 est réutilisé (`reuseExistingServer`) : après
une modification du harnais (`tests/e2e/server/`), l'arrêter pour qu'il soit relancé.

## Ce que lance Playwright

`playwright.config.ts` démarre, avant les specs :

1. `tests/e2e/server/prepare_database.ts` : crée la base `career_transition_ai_e2e` sur le Postgres
   de test si besoin, puis `migration:fresh` (en `NODE_ENV=test`, pour ne jamais régénérer
   `database/schema.ts`). Jamais la base `test` de `pnpm test`.
2. `tests/e2e/server/start.ts` : copie de `bin/server.ts` avec l'environnement de
   `tests/e2e/env.ts` — Vite en middleware (`NODE_ENV=development` + `DEV_MODE`, aucun build),
   session en cookie, queue `sync` (PDF et analyses dans la requête, sans worker), Transmit en
   mémoire, inscriptions et paiement ouverts.

Puis le projet `warmup` visite les pages une première fois : Vite compile et pré-bundle les
dépendances (ce qui peut recharger la page) avant que les vrais specs tournent.

## Le harnais (`tests/e2e/server/`)

Installé par `start.ts` au démarrage, **uniquement** dans ce process — rien dans `app/`, `start/`
ni le build de production :

| Élément            | Fichier                         | Rôle                                                                                           |
| ------------------ | ------------------------------- | ---------------------------------------------------------------------------------------------- |
| Stripe             | `tests/support/fake_stripe`     | passerelle en mémoire (`swapFakeStripe`), aucun appel réseau                                   |
| Cloudinary         | `tests/support/fake_cloudinary` | stockage en mémoire (`swapFakeCloudinary`)                                                     |
| E-mails            | `mail_outbox.ts`                | `MailService.prototype.send` détourné vers une boîte lisible (`new MailService()` est partout) |
| Config par requête | `config_overrides.ts`           | `config.get(...)` surchargé pour les seules requêtes qui portent l'en-tête `x-e2e-config`      |
| Routes `/__e2e/*`  | `harness.ts`                    | pilotage depuis les specs, exemptées de CSRF                                                   |
| Scénarios          | `scenarios.ts`                  | jeux de données nommés, bâtis sur `tests/support/actors.ts`                                    |

Routes de pilotage :

| Route                                             | Usage                                                          |
| ------------------------------------------------- | -------------------------------------------------------------- |
| `POST /__e2e/scenarios/:name`                     | crée un jeu de données neuf, rend comptes et ids               |
| `GET /__e2e/login?email=&redirect=`               | ouvre la session d'un compte (hors specs d'authentification)   |
| `GET /__e2e/mails?to=`                            | e-mails envoyés (sujet, texte, liens extraits)                 |
| `POST /__e2e/rate-limits/clear`                   | vide les compteurs de rate limiting (appelé avant chaque spec) |
| `POST /__e2e/stripe/sessions/:id/pay`             | paie la session Checkout simulée, rend l'URL de retour         |
| `POST /__e2e/stripe/sessions/:id/expire`          | expire la session Checkout simulée                             |
| `POST /__e2e/stripe/sessions/:id/complete-unpaid` | session terminée, encaissement en attente (paiement différé)   |
| `POST /__e2e/reset`                               | vide la boîte mail et les compteurs                            |
| `POST /__e2e/password-resets/expire`              | fait expirer les liens de réinitialisation d'un compte         |

Tous les comptes des scénarios ont le mot de passe `password` (`UserFactory`).

## Écrire un spec

```ts
import { expect, test } from '../../fixtures.js'
import { field } from '../../pages/forms.js'
import { visit } from '../../pages/hydration.js'

test('le conseiller ajoute un candidat', async ({ page, harness, loginAs }) => {
  const { advisor } = await harness.scenario('advisor')
  await loginAs(advisor, '/dashboard/conseiller/employees')
  await page.getByRole('button', { name: '+ Nouveau candidat' }).click()
  await field(page, 'Nom complet').fill('Camille Martin')
  // …
})
```

Règles :

- **Données** : chaque spec crée les siennes (`harness.scenario(...)`), les specs tournent en
  parallèle sur la même base, jamais vidée entre deux tests. Un besoin nouveau = un scénario de
  plus dans `scenarios.ts` (et son type dans `support/harness_client.ts`).
- **Sélecteurs** : rôles et libellés français (`getByRole`, `field(page, 'Email')`), comme un
  utilisateur. `field()` gère l'astérisque des champs requis et le groupe étiqueté de `ui/Input`.
  `data-testid` seulement pour un élément sans nom accessible.
- **Hydratation** : `visit(page, path)` (ou `loginAs`) avant d'interagir. Un clic avant que React
  ait repris le HTML du SSR soumet le formulaire en natif, sans jeton CSRF.
- **Deux acteurs à la fois** (le conseiller agit, le candidat le voit) : fixture `otherBrowser`,
  second contexte à la session indépendante (`otherBrowser.loginAs(...)`, `otherBrowser.page`),
  surveillé comme `page`. Recharger sa page (`visit`) après l'action de l'autre.
- **Changer de compte** dans un même test : `signOutBrowser()`, qui quitte la page avant de vider
  les cookies (sinon le flux SSE Transmit encore ouvert repose l'ancien `XSRF-TOKEN`).
- **Attentes** : jamais de `waitForTimeout`. Attendre un état visible (`expect(...).toBeVisible()`)
  ou une réponse (`page.waitForResponse(...)`, ex. l'enregistrement d'un brouillon d'exercice).
- **Quota à épuiser** (`start/limiter.ts`) : `await withOwnClientIp()` avant la première requête. Les
  specs parallèles partagent l'adresse locale et vident les compteurs avant chaque test ; les
  adresses de cette fixture sont épargnées par ce nettoyage.
- **Page refusée ou introuvable** : lire le statut par `page.request.get(path)`. En dev, une 404
  s'affiche avec la page de débogage d'AdonisJS, dont la CSP bloque les scripts : `pageErrors`
  échouerait. La page 403 (« Accès refusé ») s'ouvre normalement.
- **Flag fermé** (inscriptions…) : `await withConfig({ 'registration.enabled': false })` avant la
  visite. La surcharge ne vaut que pour les requêtes de cette page vers l'app, les specs parallèles
  gardent la config normale. Elle couvre les lectures `config.get(...)` faites pendant la requête,
  pas une config importée comme module (`#config/billing`, figée au démarrage).
- **Données uniques** hors scénario : `uniqueEmail()` de `support/data.ts` (domaine `.test`).
- **Erreurs** : la fixture automatique `pageErrors` fait échouer un spec sur toute exception JS,
  erreur console ou réponse 5xx. Un défaut connu toléré (`IGNORED_CONSOLE_ERRORS` de
  `fixtures.ts`) porte un commentaire et disparaît avec son correctif.
- **Page objects** légers dans `tests/e2e/pages/` (ex. `LoginPage`), seulement pour un écran
  repris par plusieurs specs.

## Accessibilité et mobile

`acces/accessibilite.spec.ts` ouvre une trentaine de pages (publiques, candidat, conseiller, super
admin) : axe (`@axe-core/playwright`, règles WCAG 2.2 A et AA) à la taille d'un ordinateur, puis
largeur à 320 px, où rien ne doit faire défiler la page de côté.

Une violation qui ne peut pas être corrigée tout de suite s'ajoute à `KNOWN_VIOLATIONS`
(`acces/accessibilite_exceptions.ts`) : une règle, **une page**, un motif ; jamais de règle
désactivée pour toute la suite. Une exception devenue inutile fait échouer le spec. La liste est vide
depuis #243.

`acces/clavier.spec.ts` parcourt au clavier la liste des candidats et les fenêtres (focus initial,
focus piégé, Échap, retour du focus), et mesure à 320 px les boutons des fenêtres et des formulaires
du super admin.

L'élément `role="dialog"` de `ui/Modal` a une taille nulle : Playwright le juge toujours masqué. Pour
attendre une fenêtre, viser son titre ou un bouton ; pour attendre sa fermeture,
`expect(dialog).toHaveCount(0)`, jamais `toBeHidden()`.

axe ne voit qu'une partie des défauts : ni l'ordre de lecture, ni la pertinence d'un libellé.

## Défauts connus

Relevés par la suite, à corriger chacun dans sa propre issue. Un test qui documente un défaut est
marqué `test.fail(...)` : il passera au vert — et donc échouera — dès le correctif, ce qui force à
retirer l'annotation.

| Défaut                                                                                  | Où                  | Dans la suite                  |
| --------------------------------------------------------------------------------------- | ------------------- | ------------------------------ |
| Avertissement React de dev (Fragment + `ref`) interne à `@headlessui/react` 2.2.9       | options du Combobox | erreur console tolérée         |
| Un clic avant l'hydratation soumet le formulaire de connexion en natif, sans jeton CSRF | `LoginPage.tsx`     | `visit()` attend l'hydratation |

Corrigés depuis (2026-11-30, chacun avec son test de non-régression) : premier ajout d'expérience
ou de formation sur un profil vide, progression DISC sur 24 blocs, avatar DiceBear remplacé par
des initiales locales, « Créer » du Combobox qui laissait la liste ouverte, rebond du bouton
« Suivant » des Valeurs sous `motion-safe`, erreur d'hydratation des pages marketing pour les
utilisateurs à mouvement réduit ; puis, avec l'espace conseiller : modification d'une note qui la
repassait en privée avec un contenu vide, dates formatées dans le fuseau du serveur au lieu de
`Europe/Paris` (erreurs d'hydratation), message de confirmation d'e-mail perdu pour les
conseillers, flash d'une action effacé par les abonnements Transmit partis en même temps (store de
session `cookie`).

Observation sans défaut de sécurité : « Renvoyer l'invitation » n'invalide pas le lien d'activation
précédent ; les deux restent valables jusqu'à leur expiration ou la première activation.

## Déboguer un échec

Chaque échec garde trace, capture et vidéo dans `tmp/e2e/results/` ; le rapport HTML
(`pnpm test:e2e:report`) les relie. Une trace se rejoue pas à pas :

```bash
pnpm exec playwright show-trace tmp/e2e/results/<test>/trace.zip
```

En CI, le rapport et les résultats sont publiés en artefact `playwright-report-<n>` quand un job
échoue ; un test est relancé une fois avant d'être compté en échec (et signalé « flaky » s'il passe
à la relance).

## Zones et CI

Chaque sous-dossier de `tests/e2e/specs/` est une **zone** et un projet Playwright (dérivé du
disque par `playwright.config.ts`) :

| Zone          | Parcours                                                                          |
| ------------- | --------------------------------------------------------------------------------- |
| `public`      | pages marketing, contact, santé                                                   |
| `auth`        | connexion, déconnexion, inscription, mots de passe                                |
| `acces`       | matrice d'accès par rôle, session expirée, limitation de débit, axe, mobile       |
| `candidat`    | candidat B2B : onboarding, profil, exercices, synthèse                            |
| `conseiller`  | candidats, plan, notes, résultats, PDF                                            |
| `cabinet`     | admin de cabinet : équipe, licences, organisation                                 |
| `particulier` | B2C : inscription, paiement, expert, chat                                         |
| `super-admin` | back-office : organisations, comptes, « en tant que », contacts, usage, paiements |

Une zone sans dossier ne tourne pas.

Pour économiser les minutes facturées, le job `plan` lance `scripts/ci_e2e_plan.mjs` sur les
fichiers modifiés de la PR :

1. **Seules les zones touchées tournent.** Un spec active sa zone, un fichier propre à une zone
   (règles `AREA_RULES` : pages, composants, routes et contrôleurs de la zone) active la sienne, un
   fichier hors parcours navigateur (`OUTSIDE_E2E` : doc, autres suites de tests, Docker…)
   n'active rien, et **tout autre fichier** (services, modèles, middlewares, `shared/`, `ui/`,
   harnais…) active toutes les zones. Une règle manquante coûte des minutes, jamais un trou.
2. **Le moins de jobs possible.** Un job coûte ~2 min fixes (dépendances, navigateur, serveur,
   préchauffage Vite), arrondies à la minute : on n'ouvre un job de plus que par tranche de
   `TESTS_PER_JOB` tests (40), au plus `MAX_E2E_JOBS` (3), zones réparties par poids.

Aucune zone touchée : les jobs `test-e2e (…)` sont sautés et le check agrégé `test-e2e` (celui à
exiger dans la protection de branche) reste vert. Sur `main`, toutes les zones tournent.

```bash
git diff --name-only origin/main | node scripts/ci_e2e_plan.mjs --explain   # ce que lancerait la CI
node scripts/ci_e2e_plan.mjs --all --explain                                # toute la suite
```

**Nouvelle zone** : un dossier sous `tests/e2e/specs/` et son entrée dans `AREA_RULES` (exigée par
`tests/unit/hygiene/ci_e2e_plan.spec.ts`).

## Couverture

| Lot | Parcours                                                                                  | État  |
| --- | ----------------------------------------------------------------------------------------- | ----- |
| 1   | Socle + smoke : pages publiques, santé, connexion / déconnexion par rôle, cloisonnement   | livré |
| 2   | Public et authentification : contact, inscription, mot de passe oublié, flags fermés      | livré |
| 3   | Candidat B2B : onboarding, profil, documents, 8 exercices, synthèse, RGPD                 | livré |
| 4   | Conseiller : candidats, plan d'étapes, notes, résultats, synthèse et PDF, réglages        | livré |
| 5   | Admin de cabinet : équipe, licences, organisation, isolement inter-organisations          | livré |
| 6   | B2C : inscription, vérification, verrouillage, paiement, expert, chat temps réel          | livré |
| 7   | Super admin : organisations, comptes, impersonation, contacts, usage, demandes, paiements | livré |
| 8   | Transverse : matrice d'accès, session expirée, rate limiting, accessibilité (axe), mobile | livré |

Ce qui reste volontairement hors E2E : les règles déjà couvertes requête par requête dans
`tests/functional/` (validation, courses, cas de refus), et ce qui demande un vrai prestataire
(Stripe, e-mails, Cloudinary), à la recette manuelle ([MANUAL_TESTS.md](MANUAL_TESTS.md)).
