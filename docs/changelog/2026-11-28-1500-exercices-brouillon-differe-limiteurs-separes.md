# 2026-11-28 — Exercices : brouillon différé et limiteurs séparés (#170)

L'enregistrement automatique des exercices envoyait un POST de brouillon à chaque
frappe. Au-delà d'une soixantaine de caractères par minute, le candidat voyait
« Trop de tentatives » pendant la saisie, et le clic « Terminer » pouvait recevoir
un 429 : ni résultat ni analyse IA. Le brouillon part désormais après une pause.

- **Cause.** Les outils (`ValuesTool`, `SkillMappingTool`, `MotivationTool`,
  `CircleOfControlTool`, `DISCTool`, `LifeCurveTool`) appelaient `onSaveDraft` à
  chaque changement d'état, et brouillon et résultat final partageaient
  `throttleExerciseSave` (60/min).
- **Hook `useExerciseDraft`** (`inertia/hooks/use_exercise_draft.ts`) : envoi
  différé de 1,5 s (plafonné à 10 s en saisie continue), dédoublonné par clé JSON,
  brouillon en attente envoyé au démontage, hydratation unique depuis
  `initialDraftPromise` (l'état hydraté n'est pas renvoyé), `cancel()` appelé avant
  le résultat final. `useExerciseTimer` remplace le calcul de durée copié dans huit
  outils.
- **Hook `useExercises({ employee, basePath, onComplete })`** : fusion de
  `useCandidateExercises` et `useAdvisorExercises`. Les brouillons partent en visite
  Inertia asynchrone (ils n'interrompent plus le résultat final) ; `inertiaPost` se
  résout dans `onFinish` (`success` / `error` / `cancelled`) : une visite annulée ne
  laisse plus l'écran « analyse en cours » bloqué.
- **Aucun travail perdu.** Le brouillon en attente part aussi quand l'onglet est
  masqué ou fermé (`visibilitychange`, `pagehide`) ; un rechargement avec un
  brouillon non confirmé demande confirmation. Un brouillon refusé ou annulé
  (429, clic « Retour » pendant l'envoi) est gardé et renvoyé. « Terminer » passe
  par `draft.submit()` : le brouillon est suspendu pendant l'envoi, abandonné si le
  résultat est enregistré, renvoyé aussitôt si le résultat est refusé.
- **Résultat refusé = échec.** Une redirection portant un flash `error` (erreur de
  domaine, exercice verrouillé) n'est plus prise pour un succès : pas de navigation,
  l'exercice reste à l'écran (`preserveState`) avec le message.
- **Côté conseiller.** `showDashboard` transmet la fiche du candidat aux pages
  `dashboard/shared/exercises/*` : sans elle, ni brouillon ni résultat n'était
  enregistré.
- **Date du résultat.** Jour à Paris (`todayInAppTimeZone`, `#shared/helpers/date`),
  et non en UTC : un exercice terminé à 00 h 30 n'est plus daté de la veille.
- **Limiteurs.** `throttleExerciseDraft` (60/min) et `throttleExerciseResult`
  (20/min) ont des compteurs distincts : l'autosave n'épuise jamais le quota de
  « Terminer ».
- **Types.** Props des outils typées par `ExerciseToolProps<TResult, TDraft>` et
  les brouillons de chaque exercice (`shared/types/exercise/tool.ts`), au lieu de
  `any`.
- **Tests.** Vitest avec timers simulés (100 modifications rapides → un seul POST,
  envoi au démontage, onglet masqué ou fermé, brouillon refusé renvoyé, résultat
  refusé → brouillon renvoyé, hydratation, promesse résolue après annulation, flash
  `error`, date à Paris) ; functional :
  le résultat final passe quand le quota de brouillon est épuisé, et a son propre
  quota ; la page d'exercice du conseiller reçoit la fiche du candidat.
