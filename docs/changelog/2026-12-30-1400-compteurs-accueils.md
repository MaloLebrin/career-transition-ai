# 2026-12-30 — Compteurs justes sur les accueils conseiller et super admin (#220)

Modifier une étape déjà validée la recomptait dans le mois, un candidat invité était compté « actif »,
les fiches archivées gonflaient l'accueil et la plateforme figurait parmi les clients.

- **Étapes ce mois-ci.** Nouvelle colonne `support_plan_steps.completed_at`, écrite avec `completed`
  par `SupportPlanCompletionService` : posée à la validation, effacée à la réouverture, inchangée
  quand l'étape est modifiée. Mois civil à l'heure de Paris (`#utils/app_month`).
- **Candidats invités.** Une fiche créée par le cabinet naît au statut `onboarding` (aussi le défaut
  SQL) et passe à `active` à la fin de l'onboarding.
- **Fiches archivées.** Exclues de l'accueil conseiller. « Voir les N candidats » mène à la liste
  filtrée « Hors archivés » (`?status=unarchived`), de même total.
- **Super admin.** Plateforme exclue des organisations, des utilisateurs et de l'usage des exercices
  (tableau, filtre, CSV). Compteurs et listes partagent `#services/client_scope_service` ; le libellé
  « Organisations actives » devient « Organisations clientes ».
- **Définitions.** Écrites une seule fois, sur `AdvisorHomeStats` et `SuperAdminHomeStats`.
- **Données existantes.** `1791000001840` date les étapes déjà validées de façon approchée : dernier
  exercice terminé de l'étape, sinon dernière modification. `1791000001841` passe en `onboarding` les
  fiches jamais activées encore `active` ; archivées et activées intactes, licences identiques. Son
  `down()` ne rétablit que le défaut SQL.
