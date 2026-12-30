# 2026-12-29 — Expert désactivé : ni assignable, ni destinataire, conversations libérées (#216)

Un expert de la plateforme dont l'accès était retiré restait proposé à l'assignation, affiché
« Activé », notifié, et ses conversations n'étaient visibles d'aucun autre expert.

- **Une seule règle d'éligibilité** (`PlatformTeamService`) : organisation plateforme, rôle de
  l'équipe, ni désactivé ni supprimé. File du chat, accès, canal temps réel, notifications et
  demandes d'accompagnement en découlent. Les conversations déjà bloquées se débloquent à la
  lecture : **aucune migration**.
- **Départ d'un expert** : ses prises sont effacées dans la transaction de la désactivation ou du
  changement de rôle. `employees.advisor_id` est conservé : les candidats à réassigner sont comptés
  dans l'équipe, et l'expert réactivé les retrouve.
- **Concurrence** : prise, transfert et assignation relisent l'éligibilité sous le verrou de
  l'organisation.
- **Admin de la plateforme** : « Libérer » et « Transférer » sur une conversation, avec
  confirmation.
- **Notifications** : `NotificationService.notify` n'écrit plus rien pour un compte désactivé ou
  supprimé, quel que soit son rôle.
- **Réglages › Mon Équipe** : la liste restait figée après « Retirer l'accès » (copie en état
  local) ; elle suit désormais les données renvoyées par le serveur.
- **Tests.** Unit, functional, concurrence, Vitest et première spec E2E de la zone `particulier`.
