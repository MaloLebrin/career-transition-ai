# 2026-12-30 — Plan d'accompagnement : l'expert gère celui de ses particuliers (#218)

La fiche d'un particulier montrait à l'expert les boutons du plan, puis chaque action répondait 403.

- **Cause.** Les routes du plan excluaient le rôle `expert` depuis #181, qui avait repris un
  ancien contrôle sans raison métier. L'écran ne le savait pas.
- **Expert.** Il gère le plan des candidats qui lui sont assignés, 404 sinon. Les actions
  s'affichent seulement si le serveur les accepte (`canManageSupportPlan`). Un expert de
  cabinet suit la même règle ; rien ne change pour les conseillers et les admins.
- **Forfait.** Une étape n'ouvre rien : un exercice du forfait peut être proposé, il reste fermé
  sans paiement et il est signalé à l'expert comme au particulier.
- **Particulier.** Ses étapes et rendez-vous s'affichent sur son accueil, en plus du catalogue
  d'exercices. Une étape ouverte et datée en une fois ne donne qu'une notification, et le lien
  d'un rendez-vous encore verrouillé mène à l'accueil.
- **Confidentialité.** Les notes internes d'une étape ne sont plus envoyées dans les pages du
  candidat, particulier ou suivi par un cabinet.
- **Tests.** Routes du plan par rôle, particulier payé et non payé, notifications, composants,
  parcours E2E expert → particulier.
