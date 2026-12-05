# 2026-11-30 — Pages Inertia mortes supprimées, fiche conseiller découpée (#179)

Quinze pages de `inertia/pages/` n'étaient rendues par aucun contrôleur ni aucune route : des
copies anciennes de pages vivantes, à 0 % de couverture, sur lesquelles une correction pouvait
atterrir par erreur. Elles sont supprimées, et une garde empêche d'en créer de nouvelles. La fiche
candidat du conseiller (553 lignes) et `ProfilePage` sont découpées, sans changement de rendu ni de
comportement.

- **Pages supprimées (1 441 lignes).** `dashboard/EmployeeDetail`, `ConseillerHome`,
  `ConseillerExercise`, `ExerciseResultDetail`, `Employees` et les dix pages de
  `dashboard/exercises/` (les pages vivantes sont `dashboard/shared/exercises/*`). Aucune chaîne
  ne les nommait dans `app/`, `start/` ou `shared/`. Le spec `exercises/List.spec.tsx` part avec
  elles. Aucun composant, hook ni export n'est devenu orphelin (`pnpm knip:inertia` et
  `knip:inertia:exports` inchangés).
- **Garde « aucune page morte ».** `tests/unit/hygiene/inertia_pages.spec.ts` vérifie que chaque
  page de `inertia/pages/` est nommée en chaîne littérale dans `app/` ou `start/` (`inertia.render`,
  `renderInertia` ou une table de noms comme `EXERCISE_TYPE_TO_PAGE`). knip ne peut pas le voir,
  car toutes les pages sont des points d'entrée.
- **Fiche conseiller.** `pages/dashboard/conseiller/employees/Detail.tsx` passe de 553 à 105
  lignes : hook `useSupportPlanSteps(employeeId)` (éditeur d'étape, verrou, suppression
  confirmée), helper pur `#shared/helpers/support_plan` (`normalizeExerciseType`,
  `resultsForStep`, `latestResultPerType`), et composants `EmployeeDetailHeader`,
  `AdvisorNotesField`, `SupportPlanRoadmap`, `SupportPlanStepCard`, `SupportPlanStepActions`,
  `SupportPlanStepExercises`, `LatestExerciseResults` et `EmployeeSkillsCard`
  (`inertia/components/dashboard/advisor/employees/detail/`).
- **Profil carrière.** `ProfilePage` délègue son état à `useProfileForm` (infos, parcours,
  compétences, application d'un CV extrait) et l'import de CV à `useCvExtraction`. Les composants
  de `dashboard/employee/profile/` ne sont pas réutilisés : ils enregistrent chaque modification
  sur le serveur, alors que `ProfilePage` (onboarding) garde tout en local jusqu'à « Sauvegarder ».
- **Super admin.** `admin/users/Index.tsx` passe par `SUPER_ADMIN_PATHS` (nouveaux `userRole` et
  `userResendOnboarding`) au lieu d'URL en dur.
- **Cliquet design tokens.** Les classes de la fiche sont déplacées telles quelles :
  `components/dashboard` passe de 227 à 278 (+51) et `inertia/pages` de 365 à 218 (−147).
- **Tests.** Un spec par hook, composant et helper extrait. Les specs existants de `Detail`,
  `ProfilePage`, `OnboardingFlow` et `admin/users/Index` passent sans modification. Les captures
  Playwright avant/après (profil : 3 onglets et modale ; fiche : résultats, et feuille de route
  au survol) sont identiques au pixel près.
