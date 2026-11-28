# 2026-11-28 — Unicité globale des e-mails de compte (#169)

L'unicité des adresses de compte n'était garantie que par organisation
(`unique(organization_id, email)`), alors que la connexion et le mot de passe
oublié cherchent un compte sur toute la base. Un cabinet pouvait donc inviter une
adresse déjà utilisée par un autre cabinet ou par un particulier : selon le cas,
l'un des deux comptes ne pouvait plus se connecter, ou le lien de
réinitialisation partait vers le mauvais compte.

- **Base.** Nouvelle migration `1791000000007_make_users_email_globally_unique` :
  index unique `users_email_lower_unique` sur `users (lower(email))`, retrait de
  la contrainte composite et de l'index non unique `users_email_lower_index`
  devenu redondant (`down()` les rétablit). Elle échoue avec un message clair
  (ids des comptes concernés) s'il existe des doublons, sans dédoublonner :
  requête de détection dans `docs/PRODUCTION_CHECKLIST.md`.
- **Contrôle partagé.** `#services/user_email_service` (`assertAvailable`,
  `isTaken`, `findByEmail`) : global et insensible à la casse, utilisé par
  l'inscription (cabinet et particulier), l'invitation d'un conseiller, la
  création d'utilisateur et d'organisation par le super admin, la création et
  l'invitation d'une fiche candidat, le profil candidat et le changement
  d'e-mail confirmé par lien. `EmailAlreadyUsedException` (409) étend
  désormais `DomainException`.
- **Fiche candidat.** L'invitation ne réutilise un compte existant que s'il
  s'agit d'un compte candidat du même cabinet ; sinon elle est refusée (409)
  au lieu de créer un doublon (la recherche était sensible à la casse).
- **Requêtes concurrentes.** `UserEmailService.guardWrite` traduit la
  violation de l'index unique (adresse prise entre le contrôle et l'écriture)
  en `EmailAlreadyUsedException` (409) au lieu d'une 500, sur toutes les
  créations et modifications d'adresse ; la confirmation d'un changement
  d'e-mail la traduit en `EmailChangeConflictError` (clé de verrou normalisée
  comme le service partagé).
- **Fiche candidat (suite).** Renvoyer le lien d'une fiche dont l'adresse est
  celle d'un compte déjà rattaché à une autre fiche répond 409
  (`EmployeeAlreadyExistsException`) au lieu d'une violation de
  `employees.user_id` ; la recherche de fiche existante à la création ignore la casse.
- **Boîte des demandes de contact.** `ambiguousAccount` (plusieurs comptes pour
  une adresse) retiré du service, du type, du composant `ContactRequestSenderActions`
  et de `CLAUDE.md` : l'état est désormais impossible.
- **Divulgation assumée.** Refuser une adresse déjà utilisée ailleurs révèle
  qu'un compte existe sur la plateforme (message neutre « Cet email est déjà
  utilisé. », sans dire où) : conséquence inhérente à l'unicité globale.
- **Connexion / mot de passe oublié.** `findForLogin` et
  `PasswordsService.requestReset` lisent l'unique compte de l'adresse, sans
  heuristique « un seul compte correspond ».
- **Tests.** Adresse d'une autre organisation ou de casse différente refusée
  (conseiller, super admin, fiche candidat), tests unitaires du contrôle
  partagé et de l'index ; les tests qui créaient des doublons inter-organisations
  sont retirés (état désormais impossible).
