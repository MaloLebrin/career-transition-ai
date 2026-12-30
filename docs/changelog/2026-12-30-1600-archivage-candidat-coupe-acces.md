# 2026-12-30 — Archiver un candidat coupe son accès et ses notifications (#213)

Un candidat archivé restait pleinement actif : il se connectait, recevait des notifications et
occupait la barre latérale du conseiller.

- **Accès.** Connexion refusée avec un message qui renvoie vers le conseiller (seulement si le mot
  de passe est correct), session ouverte coupée à la requête suivante, liens d'activation, de mot
  de passe et de vérification d'e-mail refusés sans être consommés.
- **Notifications.** Plus aucune notification ni e-mail, y compris par un job déjà en file.
- **Restauration.** Elle rend l'accès sans perte de données, si une licence est libre, et ne
  réactive jamais un compte désactivé par ailleurs.
- **Activation.** Un candidat archivé avant son activation ne peut plus la terminer, même avec une
  licence libre (il le pouvait depuis #263) : il faut d'abord restaurer sa fiche.
- **Espace conseiller.** La barre latérale exclut les fiches archivées, le renvoi d'invitation y est
  refusé, et la fenêtre de confirmation dit ce qui va se passer.
- **Particuliers.** Archiver la fiche d'un particulier ne coupe ni sa connexion ni ses
  notifications : il a pu payer son accès.
