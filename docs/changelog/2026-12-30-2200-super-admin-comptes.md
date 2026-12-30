# 2026-12-30 — Super admin : filtre, lien de mot de passe et propriétaire d'une organisation (#229)

Les actions du super admin sur les comptes suivent désormais un périmètre et une définition du propriétaire uniques.

- **Filtre « Super admin » retiré** de la liste Utilisateurs : elle écarte l'organisation plateforme, seule à porter des super admins, donc le filtre était toujours vide. Un ancien lien `?role=super_admin` affiche la liste complète. Rôles filtrables : `USER_LIST_ROLE_FILTERS`.
- **Lien de mot de passe et prise d'identité** bornés dans les services aux comptes gérés depuis les écrans du super admin (`isManagedBySuperAdmin` : cabinets clients et particuliers). Hors périmètre, le compte est introuvable (404 pour le lien).
- **Propriétaire d'une organisation** : premier administrateur actif, jamais un candidat, un conseiller ni un expert (`organizationOwnerIds`, une requête pour toute la page, partagée par la liste et la fiche). Sans administrateur actif, l'écran le dit, ne propose aucune action de compte et mène aux comptes du cabinet.
- **Suppression d'une organisation** : `window.confirm` remplacé par une modale (`DeleteOrganizationModal`) qui nomme l'organisation et affiche le refus du serveur. Le tableau ne coupe plus ses actions sur petit écran.
- **Tests** : première spec E2E de la zone `super-admin`.
