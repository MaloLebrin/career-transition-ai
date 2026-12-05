# 2026-11-30 — Contrôleurs fins : garde Lucid élargie et plan d'accompagnement transactionnel (#181)

La garde `controllers_thin.spec.ts` ne comptait que les `.query(` : `Model.create`,
`find*`, `.save()`, `.delete()`, `loadCount`… passaient inaperçus. Le contrôleur des
rendez-vous supprimait puis recréait les exercices d'une étape hors transaction : un échec
au milieu laissait un rendez-vous sans exercices (cas réel : un exercice envoyé deux fois
violait l'index unique après la suppression, d'où une 500).

- **Garde.** Second compteur dans `tests/unit/hygiene/controllers_thin.spec.ts` : méthodes
  statiques d'un modèle (`Model.find*`, `create*`, `firstOrCreate`, `updateOrCreate`…),
  `.save()`, `.delete()`, `.refresh()`, `load*`, `preload`, `related`. Ligne de base
  séparée (`LUCID_BASELINE`), même cliquet (on ne la relève jamais). Après migration :
  `.query(` 37 → 19 (6 contrôleurs → 3), autres accès sur 8 contrôleurs → 4
  (`employees`, `exercise_results`, `dashboard`, `employee_skills` restent à migrer).
- **Plan d'accompagnement.** `#services/support_plan_steps_service` (`create`, `update`,
  `destroy`, `setLocked`) : étape et exercices écrits dans une seule `db.transaction`,
  candidat lu dans `teamEmployeeScope` (`EmployeeNotFoundError`, 404), rendez-vous d'un autre
  candidat → `SupportPlanStepNotFoundError` (404, `support_plan_step_errors.ts`).
  Notifications du candidat envoyées après validation de la transaction seulement. Types
  d'entrée dans `shared/types/support_plan_step/inputs.ts`.
- **Rôles.** Les `response.forbidden` en ligne du contrôleur disparaissent. Ils excluaient
  aussi l'expert, que `advisorOrAdmin()` laisse passer : la règle passe sur la route,
  `advisorOrAdmin({ allowExpert: false })`, sans changement de comportement. Un expert
  reçoit désormais la page 403 standard (ou `{ message }` en JSON).
- **Validation.** `associatedExercises` refuse les doublons (`distinct()`, 422).
  Synthèse : `updateSynthesisValidator` (`vine.create`, textes rognés, 20 000 caractères
  au plus) remplace les `request.input` ; écritures dans `EmployeeSynthesisService`
  (`updateAdvisorContent`, `share`, `unshare`).
- **Super admin.** Usage des exercices (page et CSV) dans
  `#services/super_admin_exercise_usage_service` (paramètres lus par
  `parseExerciseUsageParams`) ; options d'organisation, renvoi d'invitation
  (`resendOnboardingInvitationById`) et suppression d'organisation
  (`SuperAdminOrganizationsService.destroy`, sous `lockOrganization`) dans les services.
  Erreurs `PlatformOrganizationLockedError` (422) et `OrganizationNotEmptyError` (409) :
  mêmes messages qu'avant, mais rendues par `handler.ts` (flash + retour à la page
  précédente au lieu d'une redirection forcée vers la liste).
- **Organisation du cabinet.** `OrganizationsService.update(organizationId, …)` charge
  l'organisation ; les `if (!auth.user) return response.unauthorized()` redondants avec
  `auth()` sont retirés.
- **Tests.** Spec du service (rollback à la création et à la recréation des exercices, 404
  autre organisation / autre candidat, notifications), contrôleur réduit à la délégation,
  garde qui détecte un `Model.create`, option `allowExpert`, expert refusé et doublon 422
  en functional, nouvelles méthodes des services super admin et de la synthèse.
- **Relecture (code review).**
  - _Synthèse._ Les erreurs de validation s'affichent sous le champ refusé (`ui/Textarea`,
    `role="alert"`, message en français « Ce texte dépasse 20 000 caractères. »), les champs
    portent `maxLength` (`SYNTHESIS_TEXT_MAX_LENGTH`, `shared/constants/employee_synthesis.ts`) :
    un texte trop long n'est plus perdu sans message. Un texte fait d'espaces est enregistré
    à `null`.
  - _Courses._ Le rendez-vous est verrouillé (`FOR NO KEY UPDATE`) avant le remplacement de
    ses exercices : deux modifications simultanées s'enchaînent au lieu d'une 500 sur
    l'index unique. Le partage de la synthèse est un `UPDATE … WHERE share_status <>
'shared'` atomique (une seule notification au double clic) et `getOrCreateRow` relit la
    ligne gagnante sur l'index unique (`onUniqueViolation`). La suppression d'organisation
    traduit la violation de clé étrangère (23503, `#utils/foreign_key_violation`) en 409.
  - _Dates._ `isoDateString()` (`app/validators/iso_date_rule.ts`) valide `dueDate`,
    `scheduledAt` et `endedAt` des rendez-vous (422 au lieu d'une 500) ; le service lève
    `SupportPlanStepInvalidDateError` (422) en dernier recours. L'usage des exercices
    n'accepte que des dates `YYYY-MM-DD` existantes (`isCalendarDate`), sinon la période
    par défaut : plus de 500 ni de guillemet dans le nom du CSV.
  - _Tests._ Courses dans `tests/functional/concurrency/advisor_writes.spec.ts` (elles
    échouent sans les correctifs), page Synthèse (erreur affichée puis effacée, `maxLength`),
    règle de date, helpers et services.
