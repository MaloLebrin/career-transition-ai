# 2026-12-30 — Plan d'accompagnement : étapes, numéros, notes et progression (#219)

Une étape pouvait rester « Validée » après la réinitialisation ou l'ajout d'un exercice, les RDV
gardaient un trou après une suppression, et la progression du candidat comptait des exercices qu'il
ne pouvait pas ouvrir.

- **Validation.** Calcul centralisé dans `SupportPlanCompletionService`, dans la transaction qui
  écrit : résultat enregistré, exercice réinitialisé, ajouté ou retiré. Un brouillon ne valide rien.
- **RDV sans exercice.** Le conseiller le valide ou le rouvre à la main (`complete`, `reopen`). Avec
  des exercices, l'action est refusée (409) et `completed` n'est plus accepté à la mise à jour. Un RDV
  validé à la main qui reçoit un exercice repasse au calcul ; un RDV qui perd son dernier exercice
  redevient « À faire ».
- **Numérotation.** La suppression renumérote les RDV suivants dans la même transaction ; la modale
  annonce le numéro que le serveur crée. Le plan s'affiche dans l'ordre des RDV.
- **Données existantes.** Migration `1791000001810` : plans renumérotés et validation réalignée pour
  les étapes avec exercices, dates de mise à jour conservées. Son `down()` ne fait rien : les anciens
  numéros ne sont pas conservés.
- **Vue du RDV, conseiller.** Une zone de notes par exercice commencé, plus celle du RDV, accessible
  même sans résultat. Un brouillon est signalé avec son avancement.
- **Vue du RDV, candidat.** Un RDV verrouillé répond 404 ; un brouillon n'est plus présenté comme un
  résultat.
- **Progression.** En B2B, sur les exercices ouverts seulement ; sans exercice ouvert, un message
  remplace le pourcentage. Inchangée pour un particulier.
- **Tests.** Unit (calcul, numérotation, migration), functional, concurrence, Vitest et E2E.
