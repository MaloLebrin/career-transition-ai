# 2026-12-29 — Changement d'adresse e-mail : mot de passe actuel et avis dès la demande

Demander un changement d'adresse exige désormais le mot de passe actuel, pour les candidats (B2B et B2C) comme pour l'équipe du cabinet, et l'adresse actuelle est prévenue dès la demande.

- **Mot de passe actuel.** Contrôlé dans `EmailVerificationService.requestEmailChange`, avant la disponibilité de la nouvelle adresse, par `PasswordsService.assertCurrentPassword` (partagé avec le changement de mot de passe). Refusé : erreur sous le champ, ni jeton ni e-mail. Annuler une demande ne l'exige pas.
- **Profil conseiller.** Le champ n'apparaît que si l'adresse change ; modifier le nom seul reste possible sans lui. Un mot de passe faux n'enregistre rien, nom compris.
- **Avis à l'adresse actuelle.** Envoyé une fois le lien de confirmation parti, avec la nouvelle adresse masquée et la marche à suivre si la demande ne vient pas de la personne. Son échec est journalisé et remonté, sans bloquer la demande. L'avis envoyé après confirmation masque désormais lui aussi la nouvelle adresse.
- **Erreurs sous le champ.** `DomainException` accepte un `field` : le changement de mot de passe affiche lui aussi son erreur sous « Mot de passe actuel ».
- **Saisie conservée.** `current_password` n'est jamais gardé avec les anciennes valeurs d'un formulaire refusé.
- **Quota.** Inchangé : 5 demandes par quart d'heure et par compte, refus compris.
