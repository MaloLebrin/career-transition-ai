# 2026-12-30 — Notifications : bon destinataire, lien, aucun nom de candidat (#221)

Des notifications d'équipe et leurs e-mails affichaient le nom du candidat et l'identifiant technique de l'exercice, sans lien pour agir. Si le conseiller était absent ou désactivé, personne n'était prévenu.

- **Destinataires.** Conseiller actif, sinon admins actifs du cabinet (`#services/team_notifications_service`). Particulier : son expert, sinon les admins de la plateforme si l'expert est inactif ; personne s'il n'a pas d'expert. Jamais une autre organisation.
- **E-mail.** Le job revérifie à l'envoi que le compte est actif et ajoute le lien absolu, bâti sur `APP_URL`.
- **Aucun nom.** « candidat #12 » et un lien remplacent le nom et le nom du fichier PDF. Les notifications déjà en base ne sont pas réécrites (`docs/RGPD.md`).
- **Liens.** Un type = un lien par rôle (`NOTIFICATION_LINKS`), exigé à la compilation et contrôlé par une garde.
- **Analyse IA.** La page d'un exercice affiche son analyse au candidat ; le candidat d'un cabinet est prévenu s'il peut la lire. « L'analyse IA se prépare » n'apparaît que si elle est lancée.
- **Demande d'effacement.** La commande technique n'est montrée qu'aux super admins.
- **Libellés.** « La courbe de vie » au lieu de « life curve » (notifications, messages, étapes du plan).
- **Expéditeur.** `resolveFromAddress()` sans repli propre à chaque service.
- **Tests.** `tests/functional/notifications/delivery.spec.ts`, `tests/unit/hygiene/notification_links.spec.ts`, `tests/unit/services/team_notifications_service.spec.ts`.
