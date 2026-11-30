# 2026-11-30 — Découpage de ProfilePage et LifeCurveTool

`pnpm lint` signalait deux avertissements `max-lines` (300 lignes) : `ProfilePage.tsx` (596 lignes)
et `LifeCurveTool.tsx` (313 lignes). Les deux fichiers sont découpés en composants métier, un par
fichier, sans changement de comportement ni de rendu.

- **Profil carrière.** `ProfilePage` garde l'état du formulaire et les traitements ; le rendu passe
  par `ProfileHeader` (retour, mise à jour par CV, sauvegarde), `ProfileTabs`, `ProfileInfoTab`,
  `ProfileCareerTab` (avec `ExperienceCard` et `EducationCard`), `ProfileSkillsTab` et
  `AddSkillModal` (`inertia/components/profile/`).
- **Courbe de vie.** `LifeCurveTool` garde l'état, le brouillon et le minuteur ; le rendu passe par
  `LifeCurvePointForm`, `LifeCurveChart`, `LifeCurveReflectionStep` et
  `LifeCurveReflectionQuestion` (`inertia/components/exercises/life_curve/`).
- **Comportement.** Classes recopiées à l'identique (cliquet `design_tokens.spec.ts` inchangé :
  profile 60, exercises 225) ; captures Playwright avant/après identiques au pixel près (profil :
  3 onglets et modale ; courbe de vie : vide, graphique, analyse ; bureau et mobile). Seul
  changement de code hors découpage : import du type `Employee` depuis `~/types/employee` (il
  n'était pas exporté par `~/types`) et `endDate ?? ''` passé au `DatePicker` (qui traite déjà
  `undefined` et `''` de la même façon).
- **Tests.** Un spec Vitest par composant extrait (`tests/inertia/components/profile/`,
  `tests/inertia/components/exercises/life_curve/`) ; les specs existants de `ProfilePage`,
  `LifeCurveTool` et `OnboardingFlow` passent sans modification.
