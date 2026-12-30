# 2026-12-30 — Règles de compte alignées entre cabinet et particulier (#227)

- **Mot de passe.** 8 caractères au moins partout où il est créé ou changé
  (`shared/constants/password.ts`, `newPasswordRule`), contre 6 à l'inscription d'un cabinet. La
  connexion et la saisie du mot de passe actuel n'imposent aucune longueur : un ancien mot de passe
  de 6 ou 7 caractères fonctionne toujours.
- **CGU.** Case obligatoire à l'inscription d'un cabinet, acceptation datée avec la version du texte
  (`terms_accepted_at`, `terms_version`), comme pour un particulier. Aucune acceptation n'est
  ajoutée aux comptes existants, qui ne sont pas bloqués.
- **Compte désactivé.** Après une réinitialisation, le message dit que le compte est désactivé au
  lieu d'annoncer une connexion possible. « Mot de passe oublié » répond toujours la même chose.
- **Lien d'activation périmé.** Conseil adapté au candidat ou au membre d'équipe, neutre si le lien
  est inconnu, avec « Mot de passe oublié » pour obtenir un nouveau lien.
- **Liste d'attente.** Type de demande `waitlist` : l'adresse seule, sur `/particuliers` et
  `/tarifs`, filtrable dans la boîte du super admin. Mêmes protections que le formulaire de contact.
  Les demandes existantes gardent leur type.
- **Migration.** `1791000001910` : contrainte de type étendue, `name` et `message` facultatifs pour
  ce type seulement. Le retour arrière garde les adresses, sous le type `contact`.
