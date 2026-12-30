# Jobs d’analyse IA (exercices)

Ce document décrit **comment le job d’analyse qualitative** est déclenché, comment le **déclencher à la main** depuis le code, et ce qu’il faut côté **queue** et **variables d’environnement**.

## Job concerné

| Fichier                                                                                           | Queue | Payload                        |
| ------------------------------------------------------------------------------------------------- | ----- | ------------------------------ |
| [`app/jobs/analyze_exercise_qualitative_job.ts`](../app/jobs/analyze_exercise_qualitative_job.ts) | `ai`  | `{ exerciseResultId: number }` |

Le job charge l’`ExerciseResult`, vérifie que le statut est **terminé** (`completed`), appelle le fournisseur IA configuré, puis enregistre le texte dans `exercise_results.qualitative_analysis` et la date dans `exercise_results.analyzed_at`. Le job est le **seul** à écrire ces colonnes : le client n'envoie jamais d'analyse ni de score (#168).

### Statut de l’analyse (#171)

`exercise_results.qualitative_analysis_status` (`QUALITATIVE_ANALYSIS_STATUSES` de `shared/constants/exercises.ts`, contrainte `CHECK` synchronisée) :

| Statut        | Sens                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| `null`        | Aucune analyse demandée (brouillon, exercice B2C verrouillé, résultats antérieurs sans analyse)                    |
| `pending`     | Posé à la mise en file (`ExerciseResultsService`, `EntitlementsService.dispatchAnalysis`) et à chaque essai        |
| `done`        | Texte enregistré dans `qualitative_analysis`                                                                       |
| `failed`      | Tous les essais ont échoué : relance manuelle possible par le conseiller ou par le candidat                        |
| `unavailable` | Aucun fournisseur IA configuré (`AI_PROVIDER=none`) : rien n’a été lancé, l’analyse pourra l’être plus tard (#225) |

Chaque mise en file passe par `requestQualitativeAnalysis(exerciseResultId)` (exporté par le job) : statut `pending` et nouvel identifiant `qualitative_analysis_request_id`, repris dans le payload (`requestId`). Un job **dépassé** par une demande plus récente (nouvelle soumission, déverrouillage B2C, relance) ne fait rien : il s’arrête au démarrage, écarte une analyse obtenue entre-temps, et son `failed()` ne touche pas au statut de la nouvelle demande.

Si le job ignore le résultat à l’exécution (brouillon, droit B2C retiré), un `pending` est levé (`done` s’il existe déjà un texte, sinon `null`).

### Échec du fournisseur IA : retries, puis `failed` (#171)

- Une erreur de `provider.completeText` (clé invalide, 5xx, réseau, réponse vide…) est **relancée** : le job échoue et la queue le **réessaie** (`ANALYSIS_MAX_RETRIES` = 2, soit 3 essais au total) avec un délai **exponentiel** (`analysisRetryBackoff` : ~30 s puis ~1 min avec gigue, plafond 5 min ; 1 ms en test).
- Après le dernier essai, le hook `failed()` du job pose `qualitative_analysis_status = 'failed'` (seulement si la demande traitée est toujours `pending` ; une analyse précédente éventuelle reste affichée) et envoie l’erreur d’origine à `reportError` (tags `queue`/`job`, `extra.exerciseResultId` — ni nom, ni payload). `watchQueueFailures` voit aussi l’échec définitif ; c’est le même objet d’erreur, que Sentry ne capture qu’une fois.
- **Aucun texte d’erreur** n’est écrit dans `qualitative_analysis` : il compterait comme « analyse existante » pour la politique B2C (un exercice gratuit en échec reste donc analysable).
- **Relance manuelle** : sur la page de résultat conseiller (`/dashboard/conseiller/employees/:id/exercises/results/:type`), le bandeau `QualitativeAnalysisStatusNotice` affiche « en cours » (`pending`) ou l’échec avec un bouton **Relancer l’analyse** → `POST …/results/:type/analysis/retry` (`ExerciseResultsService.retryFailedAnalysis`). La relance vise la même ligne que la page (dernier résultat du type, `findLatestResult`) ; seule une analyse `failed` d’un résultat terminé est relançable, et le droit B2C est revérifié (`QualitativeAnalysisNotRetryableError`, 409) ; candidat hors périmètre → 404.
- **Relance par le candidat** (#225) : même bandeau sur la page de l’exercice, `POST /dashboard/candidat/exercises/:type/analysis/retry` (`ExerciseResultsService.retryAnalysisForCandidate`, toujours sur sa propre fiche). Conditions : accès à l’exercice et `ExerciseAccessService.shouldRunAiAnalysis` ; au plus `CANDIDATE_ANALYSIS_MAX_RETRIES` (3) relances d’une analyse `failed` (`exercise_results.qualitative_analysis_retry_count`, remis à zéro quand les réponses changent) et `throttleAnalysisRetry` (10/h par compte). La relance du conseiller n’est ni comptée ni bloquée par ce plafond.
- **Double clic** : `claimQualitativeAnalysis` prend l’analyse par un seul `UPDATE … WHERE qualitative_analysis_status = <statut lu>` ; la requête perdante reçoit `QualitativeAnalysisInProgressError` (409).
- Le motif technique de l’échec n’est jamais envoyé au navigateur. Un échec ne pose pas `analyzed_at` : il ne consomme pas l’analyse gratuite du particulier.

### Aucun fournisseur configuré : `unavailable` (#225)

`resolveAiTextCompletionProvider()` rend `null` et `isAiAnalysisConfigured()` est faux : aucun job n’est enfilé (`saveResult`, déblocage du forfait), le résultat passe en `unavailable` (`markAnalysisUnavailable` ; une analyse encore valable reste `done`). Aucun texte, `analyzed_at` nul, aucune notification, rien dans le PDF, analyse gratuite intacte. Un job déjà en file à ce moment s’arrête de la même façon. L’écran indique « L’analyse IA n’est pas disponible pour le moment. ».

Une fois un fournisseur configuré, le bandeau propose **Lancer l’analyse** (conseiller et candidat, sans compter comme une relance) ; aucun lancement en masse n’est fait automatiquement.

---

## 1. Déclenchement automatique (flux métier)

Aujourd’hui, le job est enfilé **sans action manuelle** lorsqu’un résultat d’exercice est sauvegardé en statut **complété** :

- Fichier : [`app/services/exercise_results_service.ts`](../app/services/exercise_results_service.ts) (`saveResult`)
- Condition : `input.status === exerciceResultStatusValues.COMPLETED`, et un fournisseur IA configuré (sinon statut `unavailable`, aucun job)
- Appel :

```ts
await AnalyzeExerciseQualitativeJob.dispatch({
  exerciseResultId: resultRow.id,
}).toQueue('ai')
```

Les formulaires Inertia **candidat** et **conseiller** qui appellent `ExerciseResultsController` → `saveResult` déclenchent donc ce flux après validation.

### Politique B2C (#100)

Le `dispatch` est conditionné par `ExerciseAccessService.shouldRunAiAnalysis(employee, type, hasExistingAnalysis)` :

| Compte                                            | Analyse lancée ?                                                                                         |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| B2B (candidat d'un cabinet)                       | Toujours, à chaque résultat complété (inchangé)                                                          |
| B2C, forfait réglé                                | Toujours                                                                                                 |
| B2C, exercice gratuit (`B2C_FREE_EXERCISE_TYPES`) | **Une seule fois** : pas de relance si `analyzed_at` est déjà posé (#168)                                |
| B2C, exercice verrouillé                          | Jamais (le contrôleur refuse d'ailleurs l'écriture ; déblocage au paiement, #104)                        |
| B2C, forfait réglé a posteriori                   | Au déblocage (#104), un job par exercice complété sans analyse (`EntitlementsService.onResultsUnlocked`) |

Réponses modifiées (#168) : quand un résultat terminé est réenregistré avec d'autres réponses (`data`), `ExerciseResultsService.saveResult` efface `qualitative_analysis` (elle décrivait les anciennes réponses) mais garde `analyzed_at`. L'analyse est relancée si la politique ci-dessus le permet ; sinon (exercice gratuit déjà analysé) le résultat reste sans analyse, et sera analysé au déblocage du forfait.

Nouvelle tentative (#217) : refaire un exercice terminé écrit dans `attempt_data` / `attempt_updated_at` de la même ligne (`ExerciseResultsService.saveDraft` avec `newAttempt`), sans toucher à `data`, au statut ni à l'analyse, et sans mise en file. Seule la validation (`saveResult`) remplace `data`, vide la tentative et suit la règle ci-dessus.

Plan d'action du ciblage (#236) : `ExerciseResultsService.updateTargetActions` n'écrit que `data.targets[].actions`, sans toucher à l'analyse ni enfiler de job ; les actions sont exclues du prompt (`withoutTargetActions`) et de la comparaison des réponses.

Le job notifie l'équipe de la fiche (`ai_synthesis_ready`, `#services/team_notifications_service` : conseiller actif, sinon admins actifs du cabinet, lien vers le résultat) **et** le candidat, B2B comme B2C (`ai_analysis_ready_candidate`, lien vers `/dashboard/candidat/exercises/:type/result`, page qui affiche l'analyse, #236 ; les anciens liens vers `/exercises/:type` restent valides), seulement s'il peut la lire : `ExerciseAccessService.canReadAnalysis` (étape ouverte ou forfait, #221).

« L'analyse IA se prépare en arrière-plan » n'est affiché après l'enregistrement que si un job a été enfilé (`saveResult` → `analysisQueued`, #221).

---

## 2. Déclencher le job manuellement (code serveur)

Depuis un **controller**, un **service**, une **commande Ace** ou un **script** qui s’exécute dans le contexte Adonis :

```ts
import AnalyzeExerciseQualitativeJob from '#jobs/analyze_exercise_qualitative_job'

// Remplace par l’id réel de la ligne exercise_results
await AnalyzeExerciseQualitativeJob.dispatch({
  exerciseResultId: 123,
}).toQueue('ai')
```

**À respecter :**

- La ligne `exercise_results` doit **exister**.
- Son `status` doit être **`completed`** au moment où le worker exécute le job (sinon le job se termine sans erreur mais **sans** mettre à jour l’analyse).
- Pour relancer une analyse `failed`, préférer `ExerciseResultsService.retryFailedAnalysis` (pose `pending`, revérifie le droit B2C).
- Si tu dispatches **juste après** un `save()` en `completed`, l’ordre est bon : le worker lira la bonne ligne.

Tu peux encapsuler le même `dispatch` dans une **commande Ace** (`node ace make:command`) ou un script one-off booté avec l’app Adonis si tu veux un raccourci CLI.

---

## 3. Exécution du job : worker et `QUEUE_DRIVER`

### Mode `database` / `redis` (production ou worker séparé)

Les jobs enfilés ne s’exécutent que si un **worker** tourne :

```bash
node ace queue:work --queue=ai
```

Sans worker, les entrées restent dans la file (adapter database) jusqu’au traitement.

### Mode `sync` (déploiement sans worker)

Si `QUEUE_DRIVER=sync`, le job s’exécute dans le même processus que le `dispatch` (pas de `queue:work`). À l’enregistrement d’un exercice terminé, la requête **n’attend pas** la fin de l’appel IA : la redirection part tout de suite et l’analyse continue en arrière-plan. Le conseiller est notifié quand le texte est prêt. Les essais et leur délai se déroulent aussi dans ce processus (un redémarrage les perd : l’analyse reste alors `pending`).

En test (`app.inTest`), le `dispatch` est attendu pour rester dans la transaction de test.

---

## 4. Configuration IA (`AI_PROVIDER`)

Le job utilise [`resolveAiTextCompletionProvider()`](../app/services/ai/resolve_ai_text_provider.ts) :

| `AI_PROVIDER`    | Prérequis         | Comportement                                                                            |
| ---------------- | ----------------- | --------------------------------------------------------------------------------------- |
| `mistral`        | `MISTRAL_API_KEY` | API Chat Completions Mistral (`MISTRAL_MODEL` optionnel, défaut `mistral-small-latest`) |
| `none` ou absent | —                 | Aucune analyse lancée, statut `unavailable` (voir plus haut)                            |

En cas d’exception (clé invalide, erreur HTTP, réseau) ou de réponse vide, le job **n’écrit rien** (ni texte ni `analyzed_at`) : il échoue et réessaie, puis passe l’analyse en `failed` (voir « Échec du fournisseur IA » plus haut). Le SDK Mistral ne réessaie pas lui-même (stratégie `none`) : les essais sont ceux de la queue.

---

## 5. Ce qui n’est **pas** ce job

Les écrans **ciblage**, **import CV** et **cartographie** appellent des endpoints serveur authentifiés (`POST /dashboard/ai/cv`, `/dashboard/ai/skill-mapping`, `/dashboard/ai/targets` — `AiAssistController`, `#services/ai_assist_service`, limités par `throttleAi` à 20/min par utilisateur) via [`inertia/helpers/ai`](../inertia/helpers/ai/index.ts). Ils utilisent les mêmes `AI_PROVIDER` / `MISTRAL_API_KEY` que le job (`createServerAiClient`) ; aucune clé n'est embarquée dans le bundle. Appels synchrones (hors queue), contrairement à `AnalyzeExerciseQualitativeJob`.

---

## Références

- [Documentation queues du projet](QUEUES.md)
- [Doc officielle AdonisJS — Queues](https://docs.adonisjs.com/guides/digging-deeper/queues)
