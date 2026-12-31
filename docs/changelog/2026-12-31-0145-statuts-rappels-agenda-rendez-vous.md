# 2026-12-31 — Rendez-vous : statuts, notifications, rappel et agenda (#237)

Première moitié de #237. Un rendez-vous restait « planifié » quoi qu'il arrive, et le candidat n'apprenait ni son déplacement ni son annulation.

- **Statuts** : terminé, absent (heure passée seulement), annulé (avec confirmation), et retour à « planifié » ; `PUT …/employees/:id/steps/:stepId/appointment-status`, `SupportPlanStepsService.setAppointmentStatus`. Un nouvel horaire remet « planifié ». Sans effet sur le verrou, la validation ni les exercices. `status` n'est plus accepté à la création ni à la modification d'une étape.
- **Notifications** : au candidat pour un rendez-vous déplacé ou annulé (y compris étape supprimée ou date retirée, s'il était à venir) ; au conseiller ou à l'expert de la fiche, dans l'application seulement, si le changement vient d'un autre. Types `appointment_rescheduled`, `appointment_cancelled`, `appointment_reminder`.
- **Rappel** : e-mail la veille, au candidat seulement, une fois par horaire (`support_plan_steps.reminded_for`, `SendAppointmentRemindersJob`, [QUEUES.md](../QUEUES.md)).
- **Agenda** : fichier `.ics` d'un rendez-vous, pour le candidat et son équipe, sur les droits de lecture existants (404 sinon).
- **Correctifs** : une étape ouverte et datée en même temps envoyait deux notifications ; celle d'un rendez-vous sur une étape verrouillée menait un candidat de cabinet à une page 404, elle mène à l'accueil.
