# 2026-12-30 — Actions visibles au doigt et contrastes des bandeaux candidat

Sur téléphone, les boutons « Modifier » et « Supprimer » du profil restaient invisibles : ils n'apparaissaient qu'au survol de la souris. Des textes des bandeaux sombres du candidat étaient aussi illisibles ou trop pâles.

- **Actions toujours visibles.** Expériences et formations du profil (`ProfileItemActions`), notes (`NoteCard`), feuille de route du conseiller (`SupportPlanStepActions`) et retrait d'une compétence à l'onboarding (`ProfileSkillsTab`). Cible de 40 px, libellé qui nomme l'élément (« Modifier la formation … »), atteignables au clavier.
- **Accueil du candidat.** Le titre « Hello … » était sombre sur sombre et le bouton « Ma synthèse » blanc sur blanc (1:1) : ils passent à 18:1.
- **Profil du candidat.** L'initiale et « Objectif … » utilisent le corail prévu pour les fonds sombres (`text-accent-on-ink`) : de 2,2:1 et 2,9:1 à 6,0:1 et 7,9:1.
- **Note avec un long lien.** Il élargissait la fiche conseiller à 338 px sur un écran de 320 px ; il passe maintenant à la ligne.
- **Tests.** E2E en contexte tactile (390 et 320 px), au clavier, et contraste mesuré dans le navigateur (`tests/e2e/pages/readability.ts`).
