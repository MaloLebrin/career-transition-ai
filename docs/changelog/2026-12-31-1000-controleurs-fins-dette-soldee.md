# 2026-12-31 — Contrôleurs fins : dette Lucid soldée (#245)

Dernier point de l'épic #245. Les deux contrôleurs qui lisaient encore la base directement
passent par les services. Rien ne change à l'écran : mêmes pages, messages, redirections, 404 et
droits d'accès.

- **Contrôleurs.** `EmployeesController` et `ExerciseResultsController` n'ont plus aucun accès
  Lucid. Fiche candidat avec ses relations : nouveau `EmployeeDetailsService` (`forTeam`,
  `forOwnProfile`, `forDossier`, `withExerciseResults`), toujours borné par `teamEmployeeScope`.
  Le reste rejoint les services existants : `EmployeesService.updateForTeam`,
  `NotesService.listShared`, `availableSkills` (catalogue de compétences).
- **Requêtes.** Aucune page n'en fait davantage ; la mise à jour d'une fiche n'en fait plus que 4
  au lieu de 9 (elle chargeait des relations inutiles).
- **Garde.** `controllers_thin.spec.ts` n'a plus de ligne de base : tout accès Lucid dans un
  contrôleur fait échouer le test.
- **Types.** Entrées et sorties des services encore déclarées dans `app/services/` déplacées dans
  `shared/types/<domaine>/`. Restent en place les interfaces de fournisseurs, les formes de lignes
  SQL et les types techniques privés.
- **Tests.** `employee_pages.spec.ts` fige le contenu des pages d'une fiche, les 404, l'ordre des
  contrôles et le nombre de requêtes, relevés sur l'ancien code ; tests des nouvelles méthodes.
