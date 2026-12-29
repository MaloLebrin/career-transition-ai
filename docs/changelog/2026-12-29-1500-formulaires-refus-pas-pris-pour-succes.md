# 2026-12-29 — Formulaires : un refus n'est plus pris pour un succès

Plusieurs fenêtres se fermaient, ou vidaient la saisie, alors que le serveur venait de refuser l'action. Même défaut que celui corrigé sur le profil le même jour, recherché dans tous les écrans.

- **Cause.** Une erreur métier sans champ revient en bandeau et redirection : pour Inertia l'envoi a réussi, et `onSuccess` est appelé.
- **Erreurs sous le champ.** Adresse déjà utilisée, candidat déjà existant, nom d'organisation ou de compétence déjà pris désignent leur champ (`DomainException.field`). Concerne l'invitation d'un candidat, d'un collaborateur ou d'un membre de l'équipe interne, la création d'un compte ou d'une organisation, la modification d'un compte et le catalogue de compétences.
- **Refus sans champ.** Licence atteinte, rendez-vous ou note supprimés entre-temps, conversation reprise par un autre expert : la fenêtre reste ouverte avec la saisie et le motif. Solution commune : `useRefusal` et `RefusalAlert`. Le comportement de `handler.ts` ne change pas.
- **Notes.** Un refus passait inaperçu, car le rechargement effaçait le bandeau. Les messages d'erreur des notes sont désormais en français.
- **Tests.** Vitest (fenêtres, chat, notes, `useRefusal`), functional (champ désigné par chaque refus) et E2E (`conseiller/candidates`, `conseiller/notes`).
