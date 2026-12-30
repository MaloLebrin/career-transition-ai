# 2026-12-30 — Périmètre du conseiller et notes privées (#230)

Un conseiller ne voit et ne modifie que ses candidats, l'admin du cabinet voit tout. Une note privée
n'est lue que par son auteur, admin compris parmi ceux qui ne la voient pas.

- **Cause.** Les listes d'un conseiller se limitaient à ses candidats, mais l'URL d'un candidat d'un
  collègue s'ouvrait, en lecture comme en écriture, et « PDF générés » montrait tout le cabinet. Les
  notes « privées » étaient envoyées à toute l'équipe, et réinitialiser un exercice effaçait celles
  des autres.
- **Correctif.** `teamEmployeeScope` porte la règle partout : candidat d'un collègue → 404. Les notes
  privées sont filtrées dans la requête (`NotesService.listForTeam`), le formulaire dit qui lira la
  note, et une réinitialisation détache les notes privées des autres au lieu de les effacer.
- **Admin.** Colonne « Conseiller », filtre « Tous les candidats / Mes candidats / Sans conseiller
  actif » et bloc « Conseiller » sur la fiche pour confier un candidat à un membre actif
  (`PUT /dashboard/conseiller/employees/:id/advisor`).
- **Notifications.** Un PDF demandé par un conseiller qui ne suit plus le candidat prévient l'équipe
  actuelle de la fiche.
- **Avant la mise en production.** Une fiche sans conseiller actif n'est plus visible que de l'admin :
  la requête de contrôle est dans la PR.
- **Tests.** `advisor_scope.spec.ts` parcourt chaque route conseiller qui prend un id (conseiller
  assigné, collègue, admin, autre organisation) ; scénario E2E `team_scope.spec.ts` avec deux
  conseillers du même cabinet.
