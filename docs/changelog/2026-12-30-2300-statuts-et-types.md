# 2026-12-30 — Statut du suivi et types d'exercice jamais atteints (#228)

Les statuts de fiche inutilisables deviennent utiles, les types d'exercice sans écran disparaissent du code.

- **Statut du suivi** : le conseiller, pour ses candidats, et l'administrateur, pour tout le cabinet, passent une fiche en « Actif », « En pause » ou « Terminé » (`PUT /dashboard/conseiller/employees/:id/status`, `EmployeeStatusCard`). Simple étiquette : ni accès, ni notifications, ni licence. Refusé pour une fiche archivée ou en onboarding.
- **Restauration** : une fiche sortie des archives retrouve le statut qu'elle avait (`employees.status_before_archive`). Une fiche archivée avant cette version revient « Actif », comme avant.
- **Types `competencies` et `cv_analysis` retirés** (constantes, prompts, titres de PDF, tests). Aucune donnée ni contrainte SQL modifiée : les anciennes lignes éventuelles ne sont plus montrées, ne bloquent plus une étape du plan, et restent dans l'export RGPD et le dossier ZIP (« Ancien exercice »).
- **Repli « Motivations » supprimé** : un type inconnu était présenté comme l'exercice Motivations.
- **Job `LogExerciseUsageExport` supprimé** : il n'écrivait qu'une ligne de log, désormais écrite directement. Un job encore en file au déploiement passe une fois en échec, sans conséquence (`docs/QUEUES.md`).
