# 2026-12-29 — Profil : plus de message de succès quand la nouvelle adresse est refusée

Dans les réglages du conseiller, demander une adresse déjà utilisée affichait « Action effectuée avec succès ! » en même temps que l'erreur, et le formulaire revenait à l'adresse actuelle.

- **Cause.** `EmailChangeConflictError` et `EmailChangeLinkNotSentError` n'étaient rattachées à aucun champ : le serveur n'envoyait qu'un bandeau d'erreur, et sans erreur de champ `useForm` considère l'envoi comme réussi (`onSuccess`).
- **Correctif.** Les deux erreurs désignent le champ `email` (`DomainException.field`) : message sous le champ, saisie conservée, pas de succès. Même effet sur le formulaire du candidat, qui vidait la saisie refusée ; « Cette adresse est déjà celle de votre compte. » s'y affiche aussi sous le champ.
- **Ancien succès.** `ProfileForm` l'efface dès l'envoi suivant, et un minuteur précédent ne masque plus un nouveau succès.
- **Inchangé.** Adresse déjà prise ou mot de passe faux : rien n'est enregistré, nom compris. Lien de confirmation non envoyé : le nom est enregistré, l'adresse non.
- **Tests.** Functional (`conseiller/profile`, `candidat/email_change`), Vitest (`ProfileForm`) et E2E (`conseiller/settings`).
