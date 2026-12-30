# 2026-12-30 — Organisations : nom et slug en doublon (#223)

Choisir le slug d'une autre organisation donnait une erreur 500, et « Cabinet X » pouvait
coexister avec « cabinet x » selon l'écran utilisé.

- **Slug saisi.** Déjà pris : « Ce slug est déjà utilisé par une autre organisation. » sous le
  champ, saisie conservée (création et fiche super admin, paramètres du cabinet).
- **Slug généré.** Toujours une valeur libre, même en cas de créations simultanées, pour un nom
  sans lettre latine (`organisation`, `organisation-2`…) ou trop long pour la colonne. Changer
  la casse de son nom n'ajoute plus de suffixe au slug.
- **Nom.** Même règle partout, inscription comprise : casse et espaces de bord ignorés. Une
  organisation peut toujours changer la casse de son propre nom.
- **Doublons existants.** Aucune migration : rien n'est renommé ni fusionné, et une organisation
  en doublon reste modifiable. Le contrôle se fait sous un verrou
  (`#services/organization_identity_service`) plutôt que par un index unique.
- **Tests.** Service, écrans, réponses HTTP, courses (`tests/functional/concurrency/`) et E2E.
