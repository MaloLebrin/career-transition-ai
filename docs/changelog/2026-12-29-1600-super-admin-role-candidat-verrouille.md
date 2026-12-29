# 2026-12-29 — Super admin : le rôle d'un candidat ne se modifie plus (#215)

Dans la liste des utilisateurs, un compte candidat proposait le même sélecteur de rôle que les
membres d'un cabinet. Le changer lui retirait son espace candidat, sans retour possible depuis
l'interface.

- **Cause.** `SuperAdminUsersService.updateRole` n'écartait que son propre compte et les super admins.
- **Correctif.** Refus (`SuperAdminRoleLockedError`, 422) pour tout compte de rôle `employee` ou relié
  à une fiche candidat (`employees.user_id`) ; le rôle reste inchangé.
- **Interface.** La ligne d'un candidat affiche son rôle, sans sélecteur.
- **Tests.** Non-régression unit (candidat avec ou sans fiche, compte relié à une fiche), functional
  (flash en Inertia, 422 sinon) et Vitest (pas de sélecteur).
