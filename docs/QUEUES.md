# Queues & scheduler (AdonisJS, adapter Database)

## Vue d’ensemble

L’application utilise le package expérimental **`@adonisjs/queue`** ([doc officielle](https://docs.adonisjs.com/guides/digging-deeper/queues)) avec l’**adapter Database** (PostgreSQL via Lucid).

Objectifs :

- Déplacer les traitements lents/hors requête HTTP (ex. exports, envois d’emails, analyses IA).
- Garder une API réactive côté utilisateur.
- Exécuter des tâches récurrentes via un scheduler.

## Configuration

- **Package** : `@adonisjs/queue` (et sa dépendance `@boringnode/queue`).
- **Config** : `config/queue.ts`
  - `default: env.get('QUEUE_DRIVER', 'database')`
  - `adapters.database.connectionName` : `postgres` (en test, `QUEUE_DRIVER=sync` : l'adaptateur database n'est pas utilisé)
  - `locations: [app.makePath(app.inProduction ? 'app/jobs/**/*.js' : 'app/jobs/**/*.ts')]` — motif **absolu**, résolu depuis la racine de l'app (`build/` en production) : `@boringnode/queue` globbe relativement au `cwd`, le worker doit donc trouver ses jobs qu'il soit lancé depuis la racine ou depuis `build/`
  - `worker.concurrency = 5`, `idleDelay = '2s'`, `gracefulShutdown = true`
- **Env** : `.env`

```bash
QUEUE_DRIVER=database
```

- **Commands / providers / preload** : `adonisrc.ts`
  - `commands`: `() => import('@adonisjs/queue/commands')`
  - `providers`: `() => import('@adonisjs/queue/queue_provider')`
  - `preloads`: inclut `#start/scheduler` en environnement `web`

- **Tables SQL** : migration `1773043557052_create_queue_tables.ts`
  - crée `queue_jobs` et `queue_schedules`.

### Rétention des jobs terminés

`defaultJobOptions` de `config/queue.ts` (constante `QUEUE_JOB_RETENTION`) :

| Statut      | `removeOn…`        | Conservation                                                                  |
| ----------- | ------------------ | ----------------------------------------------------------------------------- |
| `completed` | `removeOnComplete` | 7 jours, 1 000 jobs max **par queue**                                         |
| `failed`    | `removeOnFail`     | 30 jours, 1 000 jobs max **par queue** (colonne `error` : message de l'échec) |

- Sans cette option, `@boringnode/queue` supprime un job dès qu'il se termine
  (`true` par défaut) : aucune trace d'un échec. `false` garderait tout,
  indéfiniment — à ne jamais utiliser (taille de la base, polling du worker).
- L'élagage est fait par l'adaptateur **à la fin de chaque job de la même
  queue** (âge puis nombre) : une queue inactive garde son historique jusqu'au
  job suivant, dans la limite des 1 000 lignes. Pas de tâche planifiée.
- Priorité : `static options` du job > `queues.<nom>.defaultJobOptions` >
  global. Aucun job ne surcharge la rétention aujourd'hui.
- Borne : au plus `4 queues × 2 statuts × 1 000` lignes terminées.
- Test : `tests/unit/hygiene/queue_retention.spec.ts` (vrai adaptateur Knex
  sur PostgreSQL).

```sql
-- Derniers échecs, pour diagnostic
SELECT queue, error, to_timestamp(finished_at / 1000) AS finished
FROM queue_jobs WHERE status = 'failed' ORDER BY finished_at DESC LIMIT 20;
```

## Exemples de jobs

### Queue “analytics”

Aucun job ne l'utilise aujourd'hui ; son worker reste lancé (`docker/entrypoint.sh`,
`pnpm dev:worker:all`). La trace d'un export d'usage des exercices est une ligne du logger
Adonis écrite par `SuperAdminController.exerciseUsageExport` (ids et période, aucune donnée
personnelle).

### Retirer un job

Un job encore en file dont la classe n'existe plus passe une fois en `failed`
(`E_JOB_NOT_FOUND`), sans nouvel essai ni arrêt du worker, puis disparaît avec la rétention
des échecs. C'est le cas d'un `LogExerciseUsageExport` (#228) en attente au moment du
déploiement : rien à faire, seule sa ligne de log est perdue.

### Job “pdfs” (synthèse partageable – PDF individuel)

Job : `app/jobs/generate_employee_synthesis_pdf.ts`

- **Payload** : `{ pdfExportId }`
- **Queue** : `pdfs`
- **But** : générer un **PDF partageable** (synthèse) pour un candidat, sans bloquer la requête HTTP.
- **Entrées** :
  - Ligne `pdf_exports` : `employee_id`, `user_id`, `organization_id`, `advisor_user_id`, etc.
- **Sorties** :
  - Écrit le PDF privé sur Cloudinary (`#services/pdf_storage_service` → `#services/cloudinary_service`)
  - Met à jour `pdf_exports` (`file_path` = clé relative `exports/pdf_export_<id>.pdf`, `file_name`, `mime_type`, `size`, `contains_expert_texts` : le PDF contient les commentaires ou le résumé de l'expert)
  - Met à jour `pdf_exports.status` : `pending → processing → completed/failed`
- **Idempotence** (#174) : le job prend l'export par un passage conditionnel `UPDATE … SET status = 'processing' WHERE id = ? AND status = 'pending'` (`claimPendingPdfExport`) et sort aussitôt si l'export n'est plus `pending` (rejoué après `completed`, doublon remis en file par le balayage). La valeur de `started_at` posée à la prise sert de jeton : succès, échec et remise en attente ne s'écrivent que si l'export est encore `processing` avec ce jeton. Un export balayé ou relancé pendant une génération lente n'est donc pas écrasé ; le fichier écrit est retiré, sauf si un autre job a terminé le même export. Un job redistribué après l'arrêt de son worker (`stalledCount > 0`) reprend l'export resté `processing` (`reclaimStalledPdfExport`). Toute erreur après la prise remet l'export en `pending` pour le nouvel essai (2 au plus). Essais épuisés : `failed()` pose `failed` sur un export resté `pending` (jamais sur un `processing`, détenu par un autre job), avec le motif générique `PDF_EXPORT_FAILED_MESSAGE` ; le détail technique part dans le logger et `reportError` (id de l'export seulement). Diffusions temps réel et notifications « PDF prêt » ne sont jamais bloquantes.
- **Suivi temps réel** :
  - Des événements sont diffusés via Transmit (SSE) sur les channels `users/{id}/pdf-exports` et `organizations/{orgId}/pdf-exports`
  - Badge de menu et page **Exports PDF** (menu conseiller « PDF générés ») : seuls les exports suivis par le connecté (canal `users/{id}/pdf-exports`) se mettent à jour sans refresh. Le super admin n'a pas de canal : sa page demande de la recharger (#222)

#### Déclenchement (Inertia)

- **Conseiller** : `POST /dashboard/conseiller/employees/:id/synthesis/pdf`
- **Candidat** : `POST /dashboard/candidat/synthesis/pdf`

Ces endpoints passent par `EmployeeSynthesisService.requestPdfExport` (seul point de création, organisation de la fiche) : création de la ligne `pdf_exports` puis dispatch dans la queue `pdfs`. Les deux étapes ne sont pas atomiques : un export resté `pending` est rattrapé par le balayage `recover-stale-pdf-exports` ci-dessous.

**Un export à la fois** (#222) : demande et relance prennent la fiche sous verrou et refusent (`PdfExportInProgressError`, 409) si un export du même candidat est déjà `pending` ou `processing`, quel que soit le demandeur.

**Régénération** (#222) : le job enregistre dans `pdf_exports.content_fingerprint` l'empreinte du contenu repris (`#utils/synthesis_fingerprint` : profil, résultats retenus et leur analyse, commentaires et résumé visibles par le candidat). La page compare cette empreinte à celle du contenu actuel et propose « Régénérer » si elles diffèrent (`latestPdfJob.outdated`), ou si elle est inconnue (`null`, exports antérieurs). Les notes internes et le partage seul ne comptent pas en B2B. L'ancien fichier reste proposé pendant la génération et après un échec ; il n'est pas supprimé au remplacement mais par la purge nocturne `purge-expired-pdf-exports` (30 jours), via l'outbox de suppression.

**Notification** : le candidat n'est prévenu que s'il peut encore voir sa synthèse à la fin du job.

#### Téléchargement

Route :

- `GET /dashboard/pdf-exports/:id/download`

La route (`PdfExportDownloadsService`, `#services/pdf_export_downloads_service`) vérifie, dans cet ordre :

1. que l’export est dans la portée de l’utilisateur, **dans la requête** : super admin → tous ; conseiller, expert, admin → son organisation ; candidat → ceux de sa fiche (`employeeId`), tant qu'il peut voir la synthèse affichée (`EmployeeSynthesisService.candidateCanView`, vérifié à chaque téléchargement, #222) : partage retiré, forfait non réglé, ou synthèse en brouillon pour un PDF qui contient les textes de l'expert d'un particulier → 404. Hors portée ou inexistant → **404** (jamais 403, pour ne pas révéler l’existence d’un export d’une autre organisation) ;
2. que l’export est `completed` → sinon **409** ;
3. que le fichier existe dans le stockage → sinon **404**.

### Job “ai” (analyse qualitative d’exercice)

Voir **[AI_JOBS.md](AI_JOBS.md)**.

Rappel :

- Queue : `ai`
- Provider côté serveur : `AI_PROVIDER` (`mistral` / `none`)
- Variables associées : `MISTRAL_API_KEY`, `MISTRAL_MODEL` (optionnel)
- Déclenché à la complétion d'un exercice (politique B2C : [AI_JOBS.md](AI_JOBS.md)) et,
  pour un particulier, au règlement du forfait (#104, `EntitlementsService.onResultsUnlocked`,
  via le webhook Stripe ou la réconciliation) : un job par exercice complété sans analyse.
- Sans fournisseur (`AI_PROVIDER=none`), aucun job n'est enfilé : statut `unavailable` (#225). Relance d'un échec
  par le conseiller ou le candidat : [AI_JOBS.md](AI_JOBS.md).

## Lancer un worker

Les jobs **ne sont traités que si un worker tourne**.

Commande de base :

```bash
node ace queue:work
```

Ne pas préciser la queue ne lance que la queue `default`.

Options utiles :

- `--queue=analytics` : ne traiter que la queue `analytics`.
- `--queue=ai` : ne traiter que la queue `ai`.
- `--concurrency=10` : parallélisme.

### Notes prod

- En production, il faut **un process worker en plus** du serveur HTTP : service `worker` du compose de production (`deploy/compose.yml`, commande `worker` de l'entrypoint : `queue:work` sur toutes les queues). Voir [DEPLOYMENT.md](DEPLOYMENT.md).
- Plusieurs workers peuvent consommer la même queue en parallèle (à dimensionner selon charge et DB).
- **Temps réel (Transmit / SSE) depuis le worker** (#172) : le navigateur est connecté au process web, alors que les jobs diffusent depuis le **worker** (`pdf_export_events_service.ts` via `generate_employee_synthesis_pdf.ts`, `notification_service.ts` depuis un job…). `config/transmit.ts` relaie donc chaque `transmit.broadcast()` par Postgres `LISTEN/NOTIFY` (`TRANSMIT_TRANSPORT=postgres`, défaut, `#utils/postgres_transmit_transport`) : une connexion d'écoute par process, canal `transmit_broadcast`, aucun Redis. Charge > ~7,9 Ko (limite `NOTIFY`) : relais abandonné et journalisé, la page se met à jour au rechargement. `TRANSMIT_TRANSPORT=none` ne garde que la diffusion locale (tout en un process avec `QUEUE_DRIVER=sync`) ; `memory` sert aux tests (`tests/unit/jobs/generate_employee_synthesis_pdf.spec.ts` vérifie qu'un job atteint un abonné d'un autre process).

## Scheduler (tâches planifiées)

Le fichier `start/scheduler.ts` est préchargé (env `web`) et sert à définir les jobs récurrents. Chaque planification a un id fixe (`.id(...)`) : l'enregistrement dans `queue_schedules` est un upsert rejoué à chaque démarrage, et c'est le **worker** qui déclenche les jobs dus.

Planifications en place :

- `purge-expired-pdf-exports` : `PurgeExpiredPdfExportsJob` (queue `pdfs`), chaque nuit à 3 h (Europe/Paris), supprime les PDF générés il y a plus de `PDF_EXPORT_RETENTION_DAYS` (30) jours.
- `recover-stale-pdf-exports` : `RecoverStalePdfExportsJob` (queue `pdfs`), toutes les 10 minutes (#174, `#services/stale_pdf_exports_service`) : un export `pending` depuis plus de `PDF_EXPORT_STALE_MINUTES` (15) minutes est remis en file (dispatch perdu ; une mise en file impossible est signalée à `reportError` et l'export repris au balayage suivant) ; un export `processing` depuis plus de 15 minutes (worker arrêté pendant la génération) passe en `failed` avec le motif générique, relançable depuis la fiche. Une panne de diffusion n'interrompt pas le balayage.
- `purge-expired-contact-blocks` : `PurgeExpiredContactBlocksJob` (queue `default`), chaque nuit à 3 h 30 (Europe/Paris), lève les blocages d'adresses du formulaire de contact posés il y a plus de `CONTACT_BLOCK_RETENTION_YEARS` (3) ans.
- `process-pending-file-deletions` : `ProcessPendingFileDeletionsJob` (queue `default`), chaque heure à la 20e minute, retente les suppressions de fichiers Cloudinary restées dans l'outbox `pending_file_deletions` (#175, [CLOUDINARY.md](CLOUDINARY.md#suppression)).
- `sweep-stale-payments` : `SweepStalePaymentsJob` (queue `default`), chaque heure à la 40e minute (#212, `#services/billing/stale_payments_service`) : recoupe avec Stripe les paiements restés `pending` plus d'une heure et reprend les effets de déblocage qui n'ont pas abouti ; 50 lignes au plus par passage et par balayage ([STRIPE.md](STRIPE.md#paiements-sans-issue-212)).
- `send-appointment-reminders` : `SendAppointmentRemindersJob` (queue `default`), chaque heure de 9 h 05 à 19 h 05 (Europe/Paris) (#237, `#services/appointment_reminders_service`) : rappelle **au candidat seulement**, par notification et e-mail, son rendez-vous du lendemain (jour civil à Paris, changement d'heure compris).
  - **Un seul rappel par rendez-vous et par horaire** : `support_plan_steps.reminded_for` prend la valeur de `scheduled_at` par un `UPDATE` conditionnel **avant** l'envoi ; un rejeu ou un second worker ne trouve plus la ligne. Un envoi en échec la libère, le passage suivant réessaie. Un nouvel horaire remet la colonne à `null`.
  - **Rien** pour un rendez-vous annulé, terminé, absent, déjà passé, ou pris la veille ou le jour même (`remindedSlot`) ; ni pour un compte désactivé ou un candidat de cabinet archivé (un particulier archivé garde ses rappels).
  - Passages horaires : un worker arrêté le matin se rattrape dans la journée. Aucun passage de la journée = aucun rappel, jamais envoyé en retard.
- `purge-expired-notifications` : `PurgeExpiredNotificationsJob` (queue `default`), chaque nuit à 4 h (Europe/Paris), supprime les notifications de plus de `NOTIFICATION_RETENTION_YEARS` (1) an, lues ou non (#195).
- `purge-expired-contact-requests` : `PurgeExpiredContactRequestsJob` (queue `default`), chaque nuit à 4 h 10, supprime les demandes de contact et inscriptions en liste d'attente dont l'adresse n'a plus écrit depuis `CONTACT_REQUEST_RETENTION_YEARS` (3) ans (#195). Comme la précédente : lots de 500 lignes, 20 lots au plus par passage.
- `sweep-inactive-accounts` : `SweepInactiveAccountsJob` (queue `default`), chaque nuit à 4 h 30, efface les comptes particuliers inactifs déjà avertis, puis avertit ceux dont l'échéance approche (#195, `#services/inactive_accounts_service`, règles dans [RGPD.md](RGPD.md) §3) ; 100 effacements et 100 e-mails au plus par passage. Rejouable : chaque compte est relu sous verrou avant effacement, l'avertissement pris par `UPDATE` conditionnel. Aucune durée n'est lue dans le payload.

Exemples d’API (selon la doc AdonisJS queue) :

- `MyJob.schedule(payload).cron('0 0 * * *').timezone('Europe/Paris')`
- `MyJob.schedule(payload).every('5m')`

Cas d’usage typiques :

- nettoyage périodique,
- génération de rapports,
- notifications planifiées.

## Commandes Ace (référence)

Les commandes suivantes sont fournies par `@adonisjs/queue` :

- `node ace queue:work`
- `node ace queue:scheduler:list`
- `node ace queue:scheduler:remove <id>`
- `node ace queue:scheduler:clear`

## Tests (stratégie recommandée)

Pour tester le dispatch de jobs sans exécuter un worker, utiliser l’outil de fake recommandé par la doc officielle :

- `QueueManager.fake()` avant l’action à tester.
- `fake.assertPushed(MyJob, { payload: {...} })` / `fake.assertNotPushed(MyJob)`.
- `QueueManager.restore()` en teardown.
