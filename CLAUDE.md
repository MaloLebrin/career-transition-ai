# CLAUDE.md — career-transition-ai

## Vue d'ensemble

Application SaaS de transition de carrière. Stack :

- **Backend** : AdonisJS v7 (TypeScript, Lucid ORM, Japa tests)
- **Base de données** : PostgreSQL via Lucid (PostgreSQL aussi en test — service `postgres_test` du `docker-compose.yml`, jamais SQLite)
- **Frontend** : React 19 via Inertia.js (TypeScript, Vitest + Testing Library)
- **Queue** : `@adonisjs/queue` — workers : `default`, `ai`, `pdfs`, `analytics`
- **Package manager** : **pnpm** (ne jamais utiliser `npm` ou `yarn`)

---

## Commandes essentielles

```bash
# Dev
pnpm dev                        # serveur AdonisJS avec HMR
pnpm dev:worker:all             # tous les workers de queue
pnpm dev:with-worker            # serveur + workers

# Tests (voir docs/TESTING.md)
pnpm test:db:up                 # démarre la base de test Postgres (profil `test` du compose)
pnpm test                       # tests backend (Japa) — suites unit, integration, functional
pnpm test:inertia               # tests frontend (Vitest)
pnpm test:e2e:install           # Chromium de Playwright (une fois)
pnpm test:e2e                   # tests E2E Playwright (docs/E2E.md) — Postgres de test requis
pnpm test:db:down               # arrête la base de test
pnpm test:coverage              # couverture backend (c8) → coverage/backend
pnpm test:inertia:coverage      # couverture frontend → coverage/frontend

# Build / lint
pnpm build
pnpm lint
pnpm typecheck

# Base de données
node ace migration:run
node ace db:seed
node ace migration:rollback

# Génération
node ace make:controller <name>
node ace make:model <name>
node ace make:migration <name>
node ace make:job <name>
```

---

## Architecture

### Imports (alias)

```
#models/*        → app/models/*.js
#services/*      → app/services/*.js
#controllers/*   → app/controllers/*.js
#transformers/*  → app/transformers/*.js
#middleware/*    → app/middleware/*.js
#validators/*    → app/validators/*.js
#jobs/*          → app/jobs/*.js
#shared/*        → shared/*.js
#database/*      → database/*.js
#commands/*      → app/commands/*.js
```

### Arborescence clé

```
app/
  controllers/    # un fichier par ressource (snake_case)
  models/         # Lucid ORM, enums/constantes dans le fichier modèle
  services/       # logique métier + requêtes Lucid, un fichier par domaine
  exceptions/     # erreurs métier : <domaine>_errors.ts (étendent DomainException) + handler.ts
  transformers/   # sérialisation JSON (BaseTransformer)
  middleware/     # auth, rôles, onboarding, guest…
  jobs/           # queue jobs
  validators/     # schémas VineJS
shared/
  helpers/        # helpers réutilisables (testés dans tests/inertia/helpers/)
  types/          # types d'entrée/sortie des services, un dossier par domaine (réutilisés par le front)
inertia/
  pages/          # export default (imposé par Inertia)
  components/     # pas d'export default
database/
  schema.ts       # généré automatiquement — ne pas éditer à la main
  migrations/
  factories/
  seeders/
tests/
  unit/           # backend — pnpm test (suite unit, isolation par groupe via withGlobalTransaction)
  integration/    # backend — pnpm test (suite integration, transaction globale sur toute la suite)
  functional/     # backend — pnpm test (suite functional, serveur HTTP + truncateDb() entre les tests)
  inertia/        # frontend — pnpm test:inertia (Vitest)
  e2e/            # E2E — pnpm test:e2e (Playwright) : server/ (harnais, fakes, /__e2e/*), pages/, specs/
  utils/          # helpers de test (truncateDb, countQueries…)
  support/        # acteurs (createAdvisor…), assertPage, assertions de validation
scripts/
  ci_test_shards.mjs  # génère la matrice de shards du job test-backend (CI)
  ci_e2e_plan.mjs     # zones E2E touchées par la PR → matrice du job test-e2e (CI)
  smoke_prod_build.mjs  # test de fumée du build de prod (job smoke-prod-build, CI)
  smoke_compose_prod.sh # test de fumée du compose de prod (job docker-image, CI)
  release.mjs         # pnpm release : tag vX.Y.Z + Release GitHub (commun à plusieurs dépôts ; réglages : release_config.mjs)

deploy/           # compose de production (Caddy, migrate/seed, backup.sh, deploy.sh lancé par un tag `vX.Y.Z`, seul hébergement : `docs/DEPLOYMENT.md`) — fichiers sur Cloudinary, aucun volume app/worker
start/
  routes/         # fichiers de routes par domaine
  kernel.ts       # middlewares nommés
```

---

## Modèles métier

Modèles principaux (voir `database/schema.ts` pour le schéma complet) :
`User`, `Employee`, `Organization`, `Education`, `Experience`, `Skill`,
`EmployeeSkill`, `EmployeeSynthesis`, `ExerciseResult`, `SupportPlanStep`,
`SupportPlanStepExercise`, `PdfExport`, `Note`, `Media`, `OnboardingToken`

Parcours particulier (épic B2C #90, `docs/epics/b2c.md`, recette `docs/MANUAL_TESTS.md` § 11, mise en production `docs/PRODUCTION_CHECKLIST.md`) : flags `B2C_REGISTRATION_ENABLED` (inscription) et `STRIPE_ENABLED` (paiement), tous deux fermés par défaut en production ; seeds de démo `database/seeders/b2c_candidate_seeder.ts` (expert interne, particulier payé / non payé, demande d'accompagnement en attente).

Organisation plateforme (épic B2C #90, `docs/epics/b2c.md`) : `organizations.is_platform` (unique), lue via `#services/platform_organization_service` — jamais via le `organizationId` du super admin connecté. Slug `ai-transition-carriere` et racine Cloudinary `career-transition` : ancien nom conservé, ils désignent des données de production — ne pas les renommer. Super admin créé par `admin_seeder` (`ADMIN_EMAIL` et `ADMIN_PASSWORD` obligatoires). Fiches candidat : `employees.account_type` (`ACCOUNT_TYPES` de `#shared/constants/b2c`, `b2b` par défaut, `b2c` = particulier inscrit seul) ; règles d'accès B2C pures dans `#shared/helpers/b2c_access`.

---

## Middlewares disponibles (start/kernel.ts)

| Middleware                           | Rôle                                                                                                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `middleware.auth()`                  | Utilisateur connecté                                                                                                                                                                          |
| `middleware.guest()`                 | Invité uniquement                                                                                                                                                                             |
| `middleware.superAdmin()`            | Super admin uniquement                                                                                                                                                                        |
| `middleware.admin()`                 | Admin ou super admin                                                                                                                                                                          |
| `middleware.advisorOrAdmin()`        | Advisor, admin ou expert (super admin exclu : espace dédié) ; le plan d'accompagnement d'un expert est borné par le service à ses candidats (#218)                                            |
| `middleware.notificationRecipient()` | Destinataires de notifications (`receivesNotifications` : advisor, admin, super admin, candidat)                                                                                              |
| `middleware.candidate()`             | Candidat                                                                                                                                                                                      |
| `middleware.checkOnboarding()`       | Vérification onboarding                                                                                                                                                                       |
| `middleware.registrationOpen()`      | Inscription publique ouverte (`REGISTRATION_ENABLED`, fermée par défaut en prod) ; `registrationOpen({ kind: 'candidate' })` : inscription des particuliers (`B2C_REGISTRATION_ENABLED`, #93) |
| `middleware.silentAuth()`            | Charge l'utilisateur s'il est connecté, sans l'exiger (pages publiques, liens de vérification d'e-mail)                                                                                       |
| `middleware.clientErrorBeacon()`     | `POST /client-errors` : requête du site lui-même seulement (#178)                                                                                                                             |

Ordre standard : `auth()` → middleware de rôle.

Rate limiting des endpoints publics : `throttleLogin`, `throttleRegister`, `throttleContactRequests`, `throttleOnboarding`, `throttleForgotPassword`, `throttlePasswordReset`, `throttleChangePassword`, `throttleDataExport`, `throttleEmailVerification` (renvoi du lien #98, mise à jour du profil conseiller #143 et demande de changement d'adresse du candidat, compteur partagé), `throttleExerciseDraft` (60/min par compte sur les brouillons d'exercice candidat) et `throttleExerciseResult` (20/min, résultat final — compteurs distincts : l'enregistrement automatique ne bloque jamais « Terminer », #170), `throttleAnalysisRetry` (10/h par compte, relance d'une analyse IA par le candidat, #225), `throttleCheckout` (10/h par compte, `POST /dashboard/candidat/offre/checkout`), `throttleDossierDownload` (10/h par compte, `GET …/employees/:id/dossier`, #174), `throttlePdfExport` (10/min par compte : export et relance de la synthèse PDF, conseiller et candidat, #177) `throttleDocumentUpload` (10/min par compte, dépôt de documents candidat et conseiller, #177) et `throttleClientErrors` (10/min par compte ou IP, erreurs React `POST /client-errors`, #178) doublé du plafond global `throttleClientErrorsGlobal` (60/min tous clients confondus, quota Sentry) (`start/limiter.ts`, `.use(throttleX)`). Clé IP via `clientIp()` (`#utils/client_ip`), jamais `request.ip()` (falsifiable avec `trustProxy`). Store `database` (`LIMITER_STORE`, table `rate_limits`, #172) : compteurs partagés entre instances et conservés au redémarrage ; toute saisie libre dans une clé est hachée (`hashedKeyPart`, colonne `varchar(255)`). Compteurs remis à zéro avant chaque test functional (`tests/bootstrap.ts`, `limiter.clear()`).

Actions du conseiller sur une fiche (#72) : `EmployeesService.findForTeam/archive/restore/resendOnboardingLink` (archivage = statut `archived`, réversible), `ExerciseResultsService.resetForEmployee` (supprime les résultats d'un type), `EmployeeSynthesisService.retryFailedPdfExport/deleteFailedPdfExport` (exports `failed` seulement) ; erreurs `employee_errors.ts`, `exercise_result_errors.ts`, `pdf_export_errors.ts` ; composants `EmployeeAdvisorActions`, `ResetExerciseButton`.

Archivage d'un candidat (#213) : une fiche `archived` coupe la connexion et les notifications du candidat de cabinet, de façon réversible ; état lu sur la fiche par `#services/candidate_archive_service` (`isAccessClosed`, `assertAccessOpen` → `CandidateArchivedError`), règle pure `#shared/helpers/employee/archive`, jamais recopié dans `users.disabled_at` (états indépendants). Toute nouvelle porte d'entrée (connexion, lien par e-mail) ou tout nouvel envoi au candidat passe par ce service. Un particulier (`b2c`) archivé garde son accès et ses notifications.

Statut de suivi (#228) : `active`, `on-hold` et `completed` (`EMPLOYEE_TRACKING_STATUSES`) sont de simples étiquettes posées par l'équipe (`EmployeesService.changeTrackingStatus`, `PUT …/employees/:id/status`, `EmployeeStatusCard`), sans effet sur l'accès, les notifications ni les licences ; refusé (409) pour une fiche archivée ou en onboarding (`canChangeTrackingStatus`, `#shared/helpers/employee/tracking_status`). `archive` retient le statut dans `status_before_archive`, `restore` le rend.

Types d'exercice retirés (#228) : `competencies` et `cv_analysis` n'existent plus dans le code, mais des lignes peuvent subsister en production, dont les contraintes SQL les acceptent encore. Tout code qui liste des exercices lus en base filtre par `isExerciceResultType` ; seuls l'export RGPD et le dossier ZIP les gardent (« Ancien exercice »).

Reprise des exercices (#217) : refaire un exercice terminé s'enregistre à part (`exercise_results.attempt_data`, `ExerciseResultsService.findSavedState` / `saveDraft` avec `newAttempt`), le résultat et son analyse ne changent qu'à la validation (`saveResult`). Toute page d'exercice enveloppe son outil dans `ExerciseSession` (bandeau, « Recommencer » confirmé, brouillon refusé affiché) ; l'outil lit `initialDraftPromise` dans la forme qu'il enregistre.

Résultat d'un exercice côté candidat (#236) : `GET /dashboard/candidat/exercises/:type/result` (`ExerciseResultsService.findCompletedResultOrFail`, lien via `candidateExerciseResultPath`), B2B seulement si une étape ouverte porte l'exercice (404 sinon), B2C via `redactExerciseResult`. Plan d'action du ciblage : `data.targets[].actions`, écrit uniquement par `updateTargetActions`, lu par `#shared/helpers/exercise/target_actions` ; jamais dans un brouillon, une tentative, un prompt IA ni la comparaison des réponses. Synthèse à l'écran : uniquement `mapCandidateSynthesis` (contenu du PDF, pas davantage) ; un champ ajouté au PDF s'y ajoute.

Analyse IA d'un exercice (#225, `docs/AI_JOBS.md`) : sans fournisseur (`isAiAnalysisConfigured()` faux) aucun job n'est enfilé et le statut est `unavailable`, jamais de texte de substitution enregistré ; relance par `ExerciseResultsService.retryFailedAnalysis` (conseiller) ou `retryAnalysisForCandidate` (`CANDIDATE_ANALYSIS_MAX_RETRIES`), prise atomique `claimQualitativeAnalysis` ; état affiché via `analysisViewForTeam` / `analysisViewForCandidate` et `QualitativeAnalysisStatusNotice`. En test : `swapFakeAiProvider()` / `restoreAiProvider()` (`#tests/support/fake_ai_provider`).

Listes paginées (#75) : `LIST_PAGE_SIZE` (`#shared/constants/pagination`), paramètres `?page=&search=` + filtres lus par `parseListParams` (`#shared/helpers/pagination`) et les parseurs par domaine (`shared/helpers/employee/list_params.ts`, `shared/helpers/super_admin/list_params.ts`), `paginate()` dans le service avec `whereAnyColumnContains` / `paginationMeta` (`#utils/pagination`, recherche `ILIKE` échappée), props Inertia `<liste>` + `pagination` + `filters`. Côté React : hook `useServerList` (`~/hooks/use_server_list`, recherche différée, `router.get` partiel) et `Pagination`. Jamais de filtre en mémoire sur une liste qui grossit.

Espace conseiller borné (#176) : périmètre commun `followedEmployeesScope` et tri `FRENCH_NAME_ORDER` (`#services/team_employee_scope_service`, accueil, barre latérale et `listForTeam`) ; accueil via `#services/advisor_home_service` (`home` : agrégats SQL, `ADVISOR_HOME_LIMITS` de `#shared/constants/advisor_home`), barre latérale via la prop partagée `sidebarEmployees` (`sidebarFor` : `id`/`name`/`onboarded`, 50 au plus + `total`, hook `useSidebarEmployees`). Props partagées coûteuses = fonctions paresseuses dans `inertia_middleware.ts` (jamais `inertia.always` sur une requête), plafonds `countQueries` dans `tests/functional/conseiller/home.spec.ts`.

Compteurs des accueils (#220) : définitions uniquement sur `AdvisorHomeStats` et `SuperAdminHomeStats` ; compteur et liste liée partagent leur périmètre (`unarchivedEmployeesScope`, `clientOrganizationsScope` / `clientAccountsScope` de `#services/client_scope_service`) ; mois civil via `startOfAppMonth` (`#utils/app_month`, heure de Paris).

Back-office super admin (#73) : `SUPER_ADMIN_PATHS` (`#shared/constants/super_admin`) ; organisations (fiche, renommage — `SuperAdminOrganizationsService.show/update`), comptes (`SuperAdminUsersService.update/setDisabled/destroy`, `users.disabled_at` : connexion refusée par `AuthService.verifyCredentials` puis session coupée par `AuthMiddleware`, suppression refusée dès qu'une autre table référence le compte), boîte `ContactRequestsService.list/updateStatus`, catalogue global `SuperAdminSkillsService` (compétences sans organisation). Erreurs : `organization_errors.ts`, `super_admin_user_errors.ts`, `auth_errors.ts`, `contact_request_errors.ts`, `skill_errors.ts`.

Nom et slug d'organisation (#223, #272) : toute écriture passe par `#services/organization_identity_service` (`createOrganization`, `updateOrganization`, dans une transaction, sous verrou) — nom unique sans tenir compte de la casse ni des espaces de bord (pas d'index unique : des doublons anciens peuvent exister), slug saisi déjà pris → `OrganizationSlugAlreadyUsedError` sous `slug`, format `ORGANIZATION_SLUG_PATTERN` contrôlé seulement si le slug change (`OrganizationSlugInvalidError`), slug vide → généré et libre à la création, conservé à la modification : un renommage ne change jamais le slug.

Blocage depuis les demandes de contact : `#services/contact_blocklist_service` (`blockSender`, `unblockSender`, `isBlocked`, `senderStates` — table `blocked_contact_emails`, adresse en minuscules) ; une adresse bloquée reçoit le même message de succès mais `ContactRequestsService.create` n'enregistre ni n'envoie rien (ne jamais révéler le blocage). Compte lié à l'adresse : `SuperAdminUsersService.setDisabledForContactSender` — seule désactivation qui couvre les particuliers de l'organisation plateforme ; règles pures dans `#shared/helpers/contact_request/sender_account`. Composants `ContactRequestCard`, `ContactRequestSenderActions`. Liste des adresses bloquées `/dashboard/super-admin/contact-requests/blocked` (`listBlocked`, `unblockById`) ; blocage borné à `CONTACT_BLOCK_RETENTION_YEARS` (purge nocturne `PurgeExpiredContactBlocksJob`) ; comparaison exacte de l'adresse (un alias `+tag` contourne le blocage), au plus un compte par adresse (#169).

Liste d'attente des particuliers (#227) : `POST /contact-requests/waitlist` (`throttleContactRequests`, compteur partagé avec le formulaire de contact), `ContactRequestsService.joinWaitlist` — type `waitlist` de `contact_requests`, adresse seule (`name` et `message` nuls), mêmes règles de blocage.

Périmètre du conseiller et notes privées (#230) : un `advisor` ou un `expert` n'atteint que les fiches qui lui sont assignées, l'`admin` tout son cabinet — une seule règle, `teamEmployeeScope` (listes, URL, écritures, « PDF générés », téléchargements), candidat d'un collègue → 404. L'admin repère les fiches sans conseiller actif (`withoutActiveAdvisorScope`, filtre `?advisor=unassigned`) et les confie via `#services/advisor_assignment_service` (`PUT …/employees/:id/advisor`). Une note `private` n'est lue que par son auteur, admin exclu : toute lecture passe par `NotesService.listForTeam` / `readableNotesScope`.

Équipe du cabinet (#71) : `ORGANIZATION_TEAM_ROLES` (`admin`, `advisor` ; `expert` = plateforme), `#services/team_members_service` (`changeRole`, `setDisabled`, `reassignCandidates`, licences `assertAdvisorSeatAvailable` / `MAX_LICENSES_ADVISORS`), `EmployeesService.assertCandidateSeatAvailable` (`MAX_LICENSES_CANDIDATES`), `OrganizationTeamController`, chemins `ORGANIZATION_MEMBER_PATHS`, erreurs `team_errors.ts`. Les limites de licences se vérifient dans les services, jamais seulement dans le front. Toute transition d'une fiche existante vers `active` passe par `EmployeesService` (`restore`, `completeOnboarding`, `changeTrackingStatus`), jamais par `applyUpdate` ni un `status` reçu du client ; le super admin partage les contrôles de `TeamMembersService` (`applyRole`, `applyDisabled`, `assertNotLastAdmin`), seule exception : désactiver ou supprimer l'unique compte d'un cabinet (#214). Concurrence (#173) : licences et dernier admin se vérifient sous `lockOrganization(trx, id)` (`#utils/organization_lock`, `organizations … FOR NO KEY UPDATE` via `#utils/row_lock`, jamais `forUpdate()` sur une ligne parente) dans la transaction qui écrit ; une violation d'index unique attendue passe par `onUniqueViolation` (`#utils/unique_violation`) vers une erreur de domaine, jamais une 500 ; tests de course dans `tests/functional/concurrency/`.

Référencement : `noindex` par défaut partout (`SEO_INDEXING`, `config/seo.ts`), rendu dans le layout Edge via le global `seo` (`start/view.ts`) et `GET /robots.txt` (pas de fichier dans `public/`).

IA côté navigateur (import de CV, cartographie, ciblage) : uniquement via `POST /dashboard/ai/*` (`AiAssistController`, `throttleAi`, client `createServerAiClient`) — jamais de SDK ni de clé `VITE_*` dans le bundle.

Profil et onboarding candidat (#226, `docs/ONBOARDING.md`) : champ absent = conservé, champ facultatif vidé (`null`) = effacé, jamais de `if (payload.x)`. Lignes de parcours : règles uniques `#shared/helpers/employee/career_items`, appliquées par le formulaire (`useProfileReview`, `ProfileIssuesSummary`) et par le serveur (`careerItemsRule`) — une ligne commencée est signalée, jamais ignorée. Compétence désignée par son nom : uniquement `findOrCreateSkills` (`#services/skills_catalog_service` : catalogue global, puis cabinet, casse et espaces ignorés, création sous verrou) ou `EmployeeSkillService.addByName`, jamais `Skill.firstOrCreate`. Compte candidat sans fiche : `CandidateProfileNotFoundError`, rendue en page 404 `errors/candidate_profile_missing` par `handler.ts`, jamais une redirection.

E-mails de compte (#169) : une adresse = un compte sur toute la plateforme, casse ignorée (index unique `users (lower(email))`). Tout service qui crée un compte ou en change l'adresse passe par `#services/user_email_service` (`assertAvailable` → `EmailAlreadyUsedException` 409, `isTaken`, `findByEmail`) — jamais de contrôle borné à l'organisation ni sensible à la casse.

Mots de passe (#68) : `#services/passwords_service` — oubli (`/auth/forgot-password`, lien haché 1 h `PasswordResetToken`, même réponse que le compte existe ou non), changement connecté (`PUT /dashboard/password`, e-mail de confirmation), lien envoyé par le super admin ; jamais de mot de passe généré ni affiché. Longueur (#227) : `#shared/constants/password` et `#validators/auth/password_rules` seulement — `newPasswordRule` (8 caractères) pour un mot de passe choisi, `existingPasswordRule` (sans minimum) pour la connexion et le mot de passe actuel.

Accès aux exercices du candidat (#100) : `#services/exercise_access_service` (`resolve(employee)` → `ExerciseAccess` de `shared/types/exercise/access.ts`, `canAccess`, `shouldRunAiAnalysis`) — B2B par le plan d'accompagnement (`lockedReason: 'plan'`), B2C par le forfait (`EntitlementsService`, exercices gratuits `B2C_FREE_EXERCISE_TYPES`, `lockedReason: 'payment'`). Lectures pures dans `#shared/helpers/exercise_access` ; politique IA documentée dans `docs/AI_JOBS.md` ; composants B2C dans `inertia/components/dashboard/b2c/`.

Plan d'accompagnement (#219) : `support_plan_steps.completed` et sa date `completed_at` (#220) ne sont écrits que par `#services/support_plan_completion_service`, dans la transaction qui modifie le résultat ou les exercices (`recomputeForExercise`, `recomputeAfterExercisesChange`) ; étape avec exercices = calculée (tous terminés, un brouillon ne compte pas), étape sans exercice = validée ou rouverte à la main (`POST …/steps/:stepId/complete|reopen`, `setManually`, 409 sinon). `sortOrder` sans trou : `SupportPlanStepsService.destroy` renumérote sous verrou de la fiche, numéro annoncé par `nextStepNumber` (`#shared/helpers/support_plan`). Vue d'étape via `#services/support_plan_step_details_service` (`forTeam` avec notes du RDV et des exercices, `forCandidate` : étape verrouillée → 404, résultats terminés seulement). Progression de l'accueil candidat : `exerciseCompletion` (`#shared/helpers/exercise_access`), exercices ouverts en B2B, catalogue entier en B2C. Écriture par un expert (#218) : seulement sur un candidat qui lui est assigné (`canManageSupportPlan`, 404 sinon), même règle à l'écran via la prop `canManagePlan`. Pour un particulier, une étape n'ouvre ni ne ferme aucun exercice ni résultat (forfait seul, `requiresPaidPlan` pour l'affichage) ; `B2cSupportPlan` sur l'accueil, une seule notification quand une écriture ouvre et date l'étape. `support_plan_steps.notes` est interne : jamais envoyé au candidat (`mapSupportPlanStepForCandidate`, `employeeToObject`).

Rendez-vous (#237) : étape datée (`support_plan_steps.scheduled_at`) ; `status` n'est écrit que par `SupportPlanStepsService.setAppointmentStatus` (transitions pures `nextAppointmentStatuses`, `#shared/helpers/appointment`) et par un nouvel horaire, qui remet `scheduled` ; sans effet sur verrou, validation ni exercices. Rappel de la veille au candidat seulement : `#services/appointment_reminders_service`, une fois par horaire (`reminded_for`, pris par `UPDATE` conditionnel avant l'envoi). Changement fait par un autre que le conseiller : `TeamNotificationsService.appointmentChanged` (`email: false`). Export `.ics` : `#services/appointment_calendar_service` + `#utils/ics_event`, droits de `SupportPlanStepDetailsService`.

Verrouillage des résultats B2C (#101) : toute page candidat qui sérialise des résultats passe par `redactEmployeePayload` / `redactExerciseResults` (`#mappers/results_access_mapper`) avec l'`ExerciseAccess` du candidat — jamais un simple flou CSS ; synthèse et export PDF via `EmployeeSynthesisService.candidateCanView`, téléchargement via `PdfExportDownloadsService` (404) ; textes de l'expert (`expertCommentsShared`, `executiveSummaryOverride`) à `null` pour un particulier, page et PDF, tant que la synthèse n'est pas partagée (`expertTextsVisible`, `canSeeExpertTexts` ; `pdf_exports.contains_expert_texts` écarte alors les PDF qui les contiennent) ; IA assistée via `AiAssistService.assertResultsAccess` (`ResultsLockedError` 403). Prop partagée `billing` (prix, `paymentsEnabled`) et carte `ResultsLockedCard`. L'export RGPD n'est pas expurgé (`docs/RGPD.md` §4).

Demande d'accompagnement par un expert (#103) : `#services/expert_requests_service` (`supportViewFor`, `createForUser`, `listForEmployee`), modèle `ExpertRequest` (FK `employee_id` en CASCADE, une seule demande `pending` par candidat), erreurs `app/exceptions/expert_request_errors.ts`, notification des super admins `expert_request_created` via `CandidateNotificationsService.expertRequested` (id du candidat seulement). Constantes `shared/constants/expert_request.ts`, types `shared/types/expert_request/`. Back-office (#105) : `#services/platform_team_service` (`listMembers`, `findEligibleExpert`, `invite` — `PLATFORM_TEAM_ROLES` de `shared/constants/roles.ts`, via `SuperAdminUsersService.createUserWithInvite({ allowPlatformOrganization: true })`), `ExpertRequestsService.assign` / `decline` / `listForAdmin` (notifications `expert_assigned`, `candidate_assigned`, `expert_request_declined`), `SuperAdminExpertRequestsController` (`/dashboard/super-admin/expert-requests`, `/team`). Changer ou retirer l'expert d'un particulier (#236) : uniquement `#services/expert_assignment_service` (`replace`, `remove`, fiche et conversation dans une transaction, `currentExpertUserId` = expert affiché, 409 s'il a changé). Particuliers et paiements (#107) : `#services/super_admin_b2c_service` (`listCandidates`, `stats`, `homeStats` — l'accueil super admin passe par lui), `#services/super_admin_payments_service` (`list` filtrée/paginée, `grant` → `EntitlementsService.grantManual`, `revoke`), `SuperAdminBillingController` (`/dashboard/super-admin/b2c`, `/payments`), chemins `BILLING_ADMIN_PATHS`.

Paiement du forfait (#102, `docs/STRIPE.md`) : `#services/billing/checkout_service` (`start`, `reconcile`, `offerFor`), passerelle `#services/billing/stripe_payment_gateway` (interface `payment_gateway.ts`) résolue par le conteneur — en test `swapFakeStripe()` / `restoreStripe()` (`#tests/support/fake_stripe`), aucun appel réseau ; `PaymentsService.markPaid` idempotent (un encaissement confirmé n'est jamais ignoré, même sur une ligne `canceled`/`failed` ; une session `complete` n'est jamais annulée, une session `open` abandonnée est expirée chez Stripe avant de l'être, #211) ; carte uniquement ; flag `STRIPE_ENABLED` (`config/billing.ts`), clés et garde de démarrage dans `config/stripe.ts`. Jamais de Stripe.js ni de nom de candidat dans `metadata`. Codes promo (#139) : gérés et saisis **dans Stripe** (`allow_promotion_codes`), jamais de table ni de champ local ; recoupement sur `amount_subtotal` vs `grossAmountCents` (`amount_cents` encaissé + `discount_cents`), `no_payment_required` = réglé (`isCheckoutSettled`, `#shared/helpers/billing/checkout_session`), libellé relu au mieux par `#services/billing/promotion_codes_service`.

Webhook Stripe (#104) : `POST /webhooks/stripe` (`start/routes/webhooks.ts`, exempté de CSRF dans `config/shield.ts`, seule route JSON hors `/dashboard/ai/*` avec la balise `POST /client-errors` #178), `#services/billing/stripe_webhooks_service` (signature via la passerelle, idempotence par `stripe_events` sans payload, `processed_at` posé en fin de traitement), transitions idempotentes de `#services/billing/payments_service` (`markPaid`, `markFailed`, `markCanceled`, `refund`), hooks `EntitlementsService.onResultsUnlocked` (jobs IA des exercices complétés sans analyse + `results_unlocked`) / `onResultsRevoked` (`results_access_revoked`). Événements et chemins dans `shared/constants/billing.ts` ; doc `docs/STRIPE.md`.

Notifications (#221) : un type = un lien par espace destinataire dans `NOTIFICATION_LINKS` (`#shared/helpers/notification_links`, `meta.href` obligatoire dans `NotifyInput`, garde `tests/unit/hygiene/notification_links.spec.ts`). Équipe d'une fiche : uniquement via `#services/team_notifications_service` (`teamRecipientIds` : conseiller actif, sinon admins actifs du cabinet ; particulier sans expert → personne), toujours `candidat #<id>`, `meta.employeeId` et un lien, jamais le nom, l'e-mail ni le nom de fichier. `SendNotificationEmailJob` revérifie que le compte est actif à l'envoi ; lien absolu via `appUrl`. Candidat prévenu d'une analyse seulement si `ExerciseAccessService.canReadAnalysis`.

Vérification d'e-mail (#98) : `#services/email_verification_service` — lien `OnboardingToken` haché 7 j envoyé à l'inscription d'un particulier, `GET /auth/verify-email/:token` (`silentAuth`, `throttleOnboarding`), renvoi `POST /dashboard/candidat/email-verification/resend` (`throttleEmailVerification`), prop partagée `user.emailVerified` et bandeau `EmailVerificationBanner` pour les `b2c` ; l'activation B2B (`OnboardingTokensService.consume`) vérifie aussi l'adresse. Prérequis au paiement (`EmailNotVerifiedError`), jamais au parcours gratuit. Usage explicite par jeton (`OnboardingToken.purpose`, `ONBOARDING_TOKEN_PURPOSES` : `activation`, `email_verification`, `email_change`), obligatoire à la création et contrôlé à la lecture (`findForOnboarding` / `findForEmailVerification`) ; tout service qui enregistre un mot de passe choisi appelle, dans sa transaction, `OnboardingTokensService.invalidateOnPasswordChange` (liens d'activation et demande de changement d'adresse en cours ; la simple vérification d'adresse reste valable). Changement d'adresse, conseiller comme candidat (B2B et B2C) : uniquement `EmailVerificationService.requestEmailChange`, qui exige le mot de passe actuel (`PasswordsService.assertCurrentPassword`, contrôlé avant la disponibilité de l'adresse ; inutile si l'adresse ne change pas ou pour annuler) et prévient l'adresse actuelle dès la demande, confirmé par lien ; côté candidat `POST`/`DELETE /dashboard/candidat/profile/email-change` (`EmailChangeForm`, `PendingEmailNotice`), jamais `email` dans la mise à jour du profil ou de l'onboarding.

Chat candidat ↔ expert (`docs/CHAT.md`) : `#services/chat_service` (`conversationForCandidate`, `candidatePage`, `sendAsCandidate`, `listForExpert`, `expertPage`, `sendAsExpert`, `claim`, `release`, `transfer`, `canSubscribe`), modèles `ChatConversation` (une par candidat, FK `employee_id` en CASCADE) / `ChatMessage`, erreurs `app/exceptions/chat_errors.ts`, constantes `shared/constants/chat.ts`, types `shared/types/chat/`. Réservé à l'équipe de l'organisation plateforme (403 sinon) ; l'expert de la fiche (`employees.advisor_id`) prime, sinon l'expert qui a pris la conversation, sinon file commune ; conversation d'un autre expert → 404, l'admin voit tout. Éligibilité d'un expert (ni désactivé ni supprimé, #216) définie seulement dans `PlatformTeamService` (`eligibleExpertIds`, `findEligibleExpert`, `lockEligibleExpertIds` avant toute prise) ; désactivation ou changement de rôle → prises effacées dans la même transaction, `employees.advisor_id` conservé. `throttleChatMessage` (30/min par compte), canal Transmit `chat/conversations/:id` autorisé par `canSubscribeToChatConversation`, messages diffusés par le process web ; le bus Transmit Postgres `LISTEN/NOTIFY` (`TRANSMIT_TRANSPORT=postgres`, `#utils/postgres_transmit_transport`, #172) relaie toute diffusion entre process (jobs du worker → web, plusieurs instances web), `memory` en test. Notification `chat_message_received` sans nom de candidat ; messages exportés (`chatMessages`) et purgés par `candidate:purge` (cascade), durée dans `RETENTION_PERIODS`.

RGPD (`docs/RGPD.md`) : aucun nom ni e-mail de candidat dans un prompt IA — passer les données par `pseudonymizeForAi` (`#shared/helpers/ai/exercise_profile`). Sous-traitants, durées de conservation et contact : `shared/constants/legal.ts` (source des pages `/confidentialite` et `/securite`). Droits d'accès/effacement : en libre-service depuis le profil candidat (`/dashboard/candidat/data/*`, `#services/candidate_data_requests_service` : export ZIP, demande d'effacement notifiée aux super admins), traités par `node ace candidate:export <id>` (`--without-private-notes` écarte les notes privées des conseillers, politique `PRIVATE_NOTES_IN_EXPORT`, #97) / `node ace candidate:purge <id>` (`app/commands/`, enregistrées via `app/commands/main.ts` dans `adonisrc.ts` — jamais dans `./commands`, cf. commentaire du fichier ; `#services/candidate_data_service`).

Rétention automatique (#195, `docs/RGPD.md` §3) : durées uniquement dans `#shared/constants/retention` (reprises par les textes publics et les jobs). `users.last_activity_at` n'est écrite que par `#services/user_activity_service` (`recordLogin`, `recordVisit` au plus une fois par 24 h depuis `AuthMiddleware`, jamais pendant une prise d'identité ; `freshActivity()` à fusionner quand on enregistre déjà le compte). `#services/inactive_accounts_service` n'efface que des particuliers `b2c` de la plateforme, inactifs depuis 3 ans et réellement avertis depuis 30 jours, conditions relues sous verrou via `purgeCandidate(id, { confirm })` ; paiement ou demande en attente, accompagnement en cours, compte désactivé → exclus et signalés. Toute nouvelle donnée qui doit empêcher l'effacement s'ajoute à `withoutBlocker`. Dossiers de cabinet : jamais de purge automatique. `#services/data_retention_service` : notifications et demandes de contact, par lots.

---

## Conventions impératives

### Package manager

Toujours `pnpm`, jamais `npm run` ou `yarn`.

### Design system

Tokens et règles dans `DESIGN.md` (racine) : rôles de couleur nommés (jamais `slate-*`/`rose-*`/`brand-*` dans du code nouveau, cliquet `tests/unit/hygiene/design_tokens.spec.ts`), `bg-primary` (encre) pour l'action, `Button variant="secondary"` (blanc bordé de jaune) pour le bouton secondaire et sur `bg-ink`, `text-accent` (corail foncé) pour liens/focus/sur-titres, `text-coral` pour la marque seulement (U du nom, décor), police unique Nunito, logo SVG `ui/Logo` (identité jumpUjob), teintes `tint-x`/`tint-x-ink` pour classer et `tint-x-bold` pour illustrer seulement (jamais de texte dessus), casse de phrase (pas d'uppercase micro-texte, pas de `font-black`), rayons `lg/xl/2xl/full` seulement, ombres `shadow-card`/`shadow-raised`. Primitives dans `inertia/components/ui/`, blocs marketing dans `inertia/components/marketing/`, seul bloc illustratif `LandscapeArt`.

### Tests obligatoires

- Tout bugfix → test de non-régression (avant ou avec le fix).
- Tout nouveau/modifié composant/page → test dans `tests/inertia/`.
- Tout nouveau/modifié model/service/controller → test dans `tests/unit/`.
- Tâche non terminée tant que les tests ne passent pas.
- Chaque modèle a sa factory (`database/factories/<modele>_factory.ts`, garde `tests/unit/hygiene/model_factories.spec.ts`) ; chaque fichier de `app/services`, `app/controllers`, `app/utils`, `app/mappers`, `shared/helpers`, `shared/constants` a un test miroir `<nom>.spec.ts` (garde `tests/unit/hygiene/mirror_tests.spec.ts`, liste blanche réservée aux fichiers de types purs).
- Les tests backend tournent sur **PostgreSQL** (`pnpm test:db:up` avant `pnpm test`), jamais SQLite.
- Tests HTTP (`tests/functional/`) : isolation par `truncateDb()` (`#tests/utils/db`), pas de transaction globale (invisible aux handlers).
- Tests E2E (`tests/e2e/`, `docs/E2E.md`) : données par scénario (`harness.scenario(...)`, jamais de base partagée entre specs), sélecteurs accessibles en français (`getByRole`, `field()`), `visit()` avant toute interaction (hydratation), `signOutBrowser()` pour changer de compte, jamais de `waitForTimeout`. Les fakes et routes `/__e2e/*` n'existent que dans `tests/e2e/server/start.ts`, jamais dans `app/` ni `start/`. Un sous-dossier de `tests/e2e/specs/` = une zone (projet Playwright) ; nouvelle zone → entrée dans `AREA_RULES` de `scripts/ci_e2e_plan.mjs`.
- `.env.test`, le service `postgres_test` du compose et le bloc `env:` de `.github/workflows/ci.yml` doivent rester alignés.
- La matrice de shards de la CI est générée (`scripts/ci_test_shards.mjs`) : ne jamais écrire de filtre `--files` à la main dans le workflow.

### Contrôleurs fins, services, erreurs de domaine

Référence : `notes_controller.ts` + `notes_service.ts` + `note_errors.ts` (règle `thin-controllers-domain-errors`).

- Contrôleur = utilisateur → ressource via service → `validateUsing` → service → flash + redirection. Fiche candidat avec ses relations (pages, dossier) : `#services/employee_details_service`. Service injecté (`@inject()`).
- **Aucun accès Lucid dans un contrôleur** : `.query()`, `Model.find*/create*/firstOrCreate`, `.save()`, `.delete()`, `load*`, `preload`… vont dans `app/services/`. Garde `tests/unit/hygiene/controllers_thin.spec.ts` (`.query(` et autres accès Lucid, sans exception ni ligne de base depuis #245). Écritures multiples (ex. étape + exercices, `#services/support_plan_steps_service`) dans une seule `db.transaction`.
- Lectures scopées `user.organizationId` dans le service ; ressource d'une autre organisation → 404, jamais 403.
- Erreurs métier dans `app/exceptions/<domaine>_errors.ts`, jamais inline : elles étendent `DomainException` (`status` + `code` `E_*` ajouté à `ignoreCodes`) et `handler.ts` les rend (flash + redirect back en Inertia, `{ message }` + statut sinon). Pas de `try/catch` de traduction dans le contrôleur. Option `field` de `DomainException` : l'erreur s'affiche aussi sous ce champ. Sans `field`, le refus arrive en flash et Inertia appelle quand même `onSuccess` : un `onSuccess` qui ferme, vide la saisie ou annonce un succès passe par `useRefusal().whenAccepted` + `RefusalAlert`.
- Types d'entrée/sortie des services dans `shared/types/<domaine>/`, jamais inline dans `app/`.
- Validators : `vine.create(...)` — `vine.compile` est déprécié.

### Mutations Inertia (règle `inertia-no-fetch-json`)

- Écrans Inertia : `useForm` / `router.post|put|patch|delete` (`preserveScroll: true`, `only: [...]`), jamais `fetch`/`axios` + JSON ni CSRF manuel.
- Contrôleurs appelés par ces écrans : `response.redirect().back()`, jamais `response.json({ ok: true })`. JSON réservé à `/dashboard/ai/*`, exports et SSE.
- Navigation interne : `AppLink` (`~/components/ui/AppLink`) ou `<Link>`, jamais `<a href="/…">` (ESLint). Exceptions — lien externe, `mailto:`/`tel:`, téléchargement, `target="_blank"` — avec un `eslint-disable-next-line` motivé au-dessus de l'attribut `href`.
- `inertia/` n'importe du backend que `#shared/*` (ESLint `no-restricted-imports`, `import type` toléré).
- Composants : un composant métier par fichier ; au-delà de ~300 lignes (ESLint `max-lines`, avertissement), extraire.

### Enums & constantes

```ts
export const MY_STATUSES = { PENDING: 'pending', DONE: 'done' } as const
export type MyStatus = (typeof MY_STATUSES)[keyof typeof MY_STATUSES]
```

Ne jamais utiliser de chaînes magiques. Contrainte `CHECK` SQL synchronisée avec l'enum TS.

### Nouveau modèle → factory + seeder obligatoires

Cf. règle `enums-factories-seeders`.

### Colonnes sensibles

Toute colonne dont le nom contient `password|token|secret|hash|key` porte `serializeAs: null` (garde `tests/unit/hygiene/secret_model_columns.spec.ts`).

### Transformers

- Un transformer par modèle métier dans `app/transformers/`.
- Étend `BaseTransformer<Model>` de `@adonisjs/core/transformers`.
- Pas de requêtes BDD dans les transformers : tout doit être préchargé (`preload`).
- Ne jamais exposer `password`, tokens ou secrets.

### Composants React

- `inertia/components/**/*.tsx` → **pas** d'export default.
- `inertia/pages/**/*.tsx` → export default (imposé par Inertia).

### Auth & formulaires

- Auth 100% via Inertia (`useForm`, `router.post/put`).
- Pas de `fetch`/`axios` pour les endpoints auth déjà couverts par Inertia.
- État session via `usePage().props.user`, pas de polling JSON.

### Rôles & routes

- Contrôle d'accès via middleware sur les routes, pas dans les contrôleurs.
- Ne pas dupliquer les `if (role !== …)` si le middleware couvre déjà la route.

### Helpers partagés

- Logique réutilisable → `shared/helpers/<domaine>.ts`.
- Chaque fichier helper → fichier test miroir dans `tests/inertia/helpers/`.
- Pages/composants importent depuis `#shared/helpers/...`, ne dupliquent pas.

### Documentation en priorité

Avant d'implémenter : consulter [AdonisJS docs](https://docs.adonisjs.com/) puis [Inertia docs](https://inertiajs.com/).

### Fonctions dépréciées

Ne jamais utiliser de fonctions dépréciées du framework.

### Boucles (règle `prefer-array-methods`)

Éviter `for` / `for…of` / `forEach` quand une méthode de tableau exprime l'intention : `map`, `filter`, `find`, `some`, `every`, `flatMap`, `reduce`, `Map.groupBy`, `Object.fromEntries`. La boucle reste admise pour des `await` à enchaîner dans l'ordre, un itérateur asynchrone, ou une sortie anticipée qu'aucune méthode n'exprime. Pas de `forEach` (garde ESLint `@unicorn/no-array-for-each`, #196 — ne pas se fier à son `--fix`, qui produit un `for…of`).

---

## Workflow agent

1. **Lire les fichiers existants** (et un voisin du même type) avant de modifier.
2. **Plan d'abord** pour toute tâche non triviale.
3. **Tests** selon les règles ci-dessus ; tâche non terminée tant que `pnpm test` / `pnpm test:inertia` ne passent pas.
4. **Pas de `console.log`** commité : logger Adonis.
5. **Migrations** : `down()` toujours implémenté ; ne jamais modifier une migration déjà jouée ; ne jamais éditer `database/schema.ts`.
6. **Changelog** : toute modification notable ajoute `docs/changelog/YYYY-MM-DD-HHMM-slug.md` (convention dans `docs/changelog/README.md`).
7. **Une issue = une branche = une PR** : corps rempli depuis `.github/pull_request_template.md`, `Closes #<issue>` **en anglais** (GitHub ignore « Ferme #123 »). `main` est squashée : deux sujets dans une PR donnent un commit qui les mélange. Checklist : `docs/process/pr-checklist.md`.
8. **Pre-commit** : husky + lint-staged formatent les fichiers indexés (Prettier). Ne pas contourner avec `--no-verify`.

Outils Claude : agents `.claude/agents/` (`reviewer` en lecture seule, `backend`, `frontend`, `tests`) et skills `.claude/skills/` (`new-domain`, `add-field`, `new-job`, `new-inertia-page`). Règles détaillées : `.claude/rules/*.mdc` (copie identique dans `.cursor/rules/`, à garder alignée).

---

## Ne jamais faire

- `Model.query()` / requête Lucid dans un contrôleur (→ service).
- Classe d'erreur ou type de service défini inline (→ `app/exceptions/<domaine>_errors.ts`, `shared/types/<domaine>/`).
- Contrôle de rôle dupliqué dans un contrôleur quand le middleware de route le couvre.
- Lecture non scopée `organizationId`, ou 403 sur une ressource d'une autre organisation (→ 404).
- `fetch`/`axios` + JSON dans `inertia/**` pour une mutation, `response.json()` sur une route appelée par l'UI Inertia.
- `<a href="/…">` pour une navigation interne.
- Nom ou e-mail de candidat dans un prompt IA ; SDK IA ou clé `VITE_*` dans le bundle.
- `request.ip()` pour une clé de rate limiting (→ `clientIp()`).
- Colonne secrète sérialisable, secret ou `.env` commité.
- `npm` / `yarn`, SQLite en test, filtre `--files` écrit à la main dans la CI, `removeOnComplete: false`.
- Fonction dépréciée du framework (ex. `vine.compile`).
- Boucle `for` qui remplit un tableau ou une `Map` là où `map` / `filter` / `reduce` / `Map.groupBy` suffit.

---

## Queues

Workers disponibles : `default`, `ai`, `pdfs`, `analytics`.

Jobs existants (aucun sur `analytics` depuis #228) :

- `analyze_exercise_qualitative_job.ts` → queue `ai`
- `generate_employee_synthesis_pdf.ts` → queue `pdfs`
- `send_notification_email_job.ts` → queue `default` (e-mail d'une notification, compte revérifié à l'envoi)
- `purge_expired_pdf_exports_job.ts` → queue `pdfs` (planifié chaque nuit : PDF expirés)
- `purge_expired_contact_blocks_job.ts` → queue `default` (planifié, `start/scheduler.ts`)
- `process_pending_file_deletions_job.ts` → queue `default` (planifié chaque heure : outbox `pending_file_deletions`, #175)
- `sweep_stale_payments_job.ts` → queue `default` (planifié chaque heure : paiements `pending` anciens recoupés avec Stripe, effets de déblocage manquants, #212)
- `send_appointment_reminders_job.ts` → queue `default` (planifié chaque heure de 9 h 05 à 19 h 05, Paris : rappel des rendez-vous du lendemain, #237)
- `purge_expired_notifications_job.ts` → queue `default` (planifié chaque nuit : notifications de plus d'un an, #195)
- `purge_expired_contact_requests_job.ts` → queue `default` (planifié chaque nuit : demandes de contact, 3 ans, #195)
- `sweep_inactive_accounts_job.ts` → queue `default` (planifié chaque nuit : comptes particuliers inactifs, avertissement puis effacement, #195)
- `recover_stale_pdf_exports_job.ts` → queue `pdfs` (planifié toutes les 10 min, exports PDF bloqués, #174)

Export PDF de synthèse (#174, `docs/QUEUES.md`) : création uniquement via `EmployeeSynthesisService.requestPdfExport` (organisation de la fiche) ; le job prend l'export par `UPDATE … WHERE status = 'pending'` (`claimPendingPdfExport`, rejouable sans effet), motif d'échec affiché générique (`PDF_EXPORT_FAILED_MESSAGE`, détail via `reportError`) ; balayage `#services/stale_pdf_exports_service`. Téléchargement candidat = `candidateCanView`, B2B compris ; un seul export actif par fiche (`PdfExportInProgressError` 409) ; « Régénérer » si `content_fingerprint` (`#utils/synthesis_fingerprint`) diffère du contenu actuel : tout champ ajouté au PDF s'ajoute à l'empreinte (#222). Dossier ZIP conseiller (PDF générés dans la requête) limité par `throttleDossierDownload` (10/h par compte).

Suivi des erreurs : Sentry si `SENTRY_DSN` (`config/error_tracking.ts`, `#services/error_tracking_service`) — 5xx via `HttpExceptionHandler.report()`, jobs en échec définitif via `watchQueueFailures`. Envoyer par `reportError` (utilisateur = id seulement), jamais `Sentry.*` directement. Vérif : `node ace error-tracking:test`. Nettoyage (#178) : `scrubEvent` et `scrubBreadcrumb` (`beforeBreadcrumb`, catégorie `console` écartée, intégration Console retirée) passent toute URL par `scrubUrl` / `scrubUrlsInText` (`#shared/helpers/error_tracking/scrub_url`) — jetons des liens e-mail (`TOKEN_PATH_PREFIXES` de `#shared/constants/error_tracking` : onboarding, reset de mot de passe, vérification d'e-mail) et segments d'allure secrète (32 caractères ou plus, alphabet base64/JWT) → `:token`, query string et fragment retirés ; toute nouvelle route à jeton s'ajoute à `TOKEN_PATH_PREFIXES` (garde `tests/unit/hygiene/token_routes.spec.ts`). Erreurs React : `ErrorBoundary` → `reportClientError` (`~/services/client_error_reporter`, `navigator.sendBeacon`) → `POST /client-errors` (`silentAuth`, puis `clientErrorBeacon` avant tout comptage : 204 si pas `Sec-Fetch-Site: same-origin`, réponse JSON forcée ; `throttleClientErrors` + `throttleClientErrorsGlobal`, exempté de CSRF, `ClientErrorsService`, 204) → `reportError` : ni SDK ni DSN dans le bundle, id utilisateur lu dans la session, jamais dans le corps. Une boundary `variant="section"` dans `DashboardLayout` et `PublicLayout` garde la navigation, propose « Réessayer » et se remet à zéro sur `router.on('navigate')` vers un autre chemin seulement ; la boundary racine (`page`, autour d'`App`) ne se remet jamais à zéro (rechargement complet seulement : rerendre `App` ramènerait `initialPage`).

Fichiers (PDF, logo, documents candidat) : Cloudinary est le seul stockage (`config/cloudinary.ts`, `#services/cloudinary_service`, `docs/CLOUDINARY.md`) — `public_id` dérivé d'ids (jamais de nom de candidat), fichiers candidat privés (`authenticated`, téléchargement relayé par le serveur), jamais de disque local ni de `node:fs` ; exports via `#services/pdf_storage_service` ; toute suppression de fichier candidat passe par l'outbox `#services/file_deletion_outbox_service` (`enqueue` dans la transaction, puis `destroy` — jamais un `catch` muet, #175) ; documents candidat via `#services/candidate_documents_service` (table `media` polymorphe, `#services/media_service`) ; logo d'organisation (seul fichier public, `upload`) via `#services/branding_service`, `Referrer-Policy` posée par `#middleware/security_headers_middleware`. En test : `swapFakeCloudinary()` / `restoreCloudinary()` (`#tests/support/fake_cloudinary`), aucun appel réseau. Garde `tests/unit/hygiene/file_storage.spec.ts` (ni Drive ni S3). Purge nocturne `PurgeExpiredPdfExportsJob` (`start/scheduler.ts`).

Variables d'env : déclarées dans `start/env_schema.ts` (+ `.env.example`, validé par `tests/unit/config/env_schema.spec.ts`), lues via `env.get` (`#start/env`) — jamais `process.env` dans `app/`, `config/`, `database/`, `start/` ; `NODE_ENV` via `app.inProduction`/`app.inTest`. En test : `overrideEnv`/`withEnv` (`#tests/utils/env`). Garde-fous de démarrage en production (#177) : `MAIL_PROVIDER=resend` et `MAIL_FROM_EMAIL` exigés (`config/mail.ts`, `console` seulement avec `MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true`, sortie hors dev réduite à l'adresse masquée et au type d'e-mail, via le logger Adonis), expéditeur via `resolveFromAddress` (`#services/mail/from_address`) — jamais de copie locale ; TLS Postgres vérifié par défaut (`buildSslConfig`, `DB_SSL_CA` ; paramètres TLS de `DB_URL` retirés ; `DB_SSL_REJECT_UNAUTHORIZED=false` refusé au démarrage en production).

Rétention de `queue_jobs` : `QUEUE_JOB_RETENTION` (`config/queue.ts`, 7 j succès / 30 j échecs, 1 000 par queue) — jamais `removeOnComplete: false`.

Nouveau job → constantes de statut + contrainte CHECK + factory + seeder si visible en UI.
