# 2026-12-29 — Le candidat confirme sa nouvelle adresse e-mail

Un candidat peut changer son adresse e-mail depuis son profil, avec le même parcours que les conseillers (#143) : la nouvelle adresse ne remplace l'actuelle qu'après un clic sur le lien qui lui est envoyé.

- **Profil candidat.** Nouvelle carte « Adresse e-mail » : adresse actuelle, demande de changement, état « Confirmation en attente » et annulation. Remplace le choix précédent d'une adresse non modifiable.
- **Particulier non vérifié.** Le bandeau « Confirmez votre adresse e-mail » mène à cette carte : une adresse mal saisie à l'inscription se corrige, et la confirmation de la nouvelle vaut vérification.
- **Un seul parcours.** `POST` et `DELETE /dashboard/candidat/profile/email-change` passent par `EmailVerificationService`. La mise à jour du profil et l'onboarding ne portent plus l'adresse. À la confirmation, compte et fiche sont alignés en B2B comme en B2C, et l'ancienne adresse reçoit un avis.
- **Quota.** Les demandes partagent le compteur du renvoi de lien : 5 par quart d'heure et par compte.
- **Composant partagé.** `PendingEmailNotice` sert au conseiller et au candidat.
