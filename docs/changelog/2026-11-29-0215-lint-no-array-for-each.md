# 2026-11-29 — Lint : `forEach` interdit, règle des boucles outillée (#196)

La règle `prefer-array-methods` (`.claude/rules/prefer-array-methods.mdc`)
n'était vérifiée par aucun outil : un `forEach` passait `pnpm lint`.

- **Lint.** `@unicorn/no-array-for-each` activé sur tout le dépôt, tests compris
  (`eslint.config.js`). Le plugin `unicorn` était déjà chargé par
  `@adonisjs/eslint-config`.
- **Migration à la main**, pas par `--fix` (qui remplacerait chaque `forEach` par
  un `for…of`) :
  - `MotivationTool` : calcul des scores extrait dans `motivationScores`
    (`#shared/helpers/exercise/motivation_resume`, type `MotivationScores`),
    sans boucle ni variable mutée ; numéro du duel en cours calculé par
    `motivationDuelNumber` (formule fermée, plus de boucle `for (let i…)`), et
    plus de 20 / 21 / 22 en dur (`MOTIVATION_COUNT`, `MOTIVATION_DUEL_COUNT`) ;
  - `computeDiscFromSelections` : comptes par `filter` + `Object.fromEntries` ;
  - `withYearLabels` (parcours à état) et les rappels de reconnexion du bus
    Transmit : `for…of`, effet de bord ou `reduce` moins lisible ;
  - tests : une seule assertion sur un `map` quand c'est possible (anneaux DISC,
    écarts de la frise, hygiène `team_employee_scope`…), `for…of` pour des
    assertions en série.
- **Docs.** Règle `prefer-array-methods` (copies Claude et Cursor) et `CLAUDE.md`
  citent la garde ESLint.
- **Tests.** `motivationScores` (matrice complète, cellules ignorées, égalités),
  `motivationDuelNumber` (1 à 231, consécutifs, passage de ligne),
  comptes DISC avec sélections vides ou invalides, fin de l'exercice Motivations
  (scores et classement enregistrés). Aucun changement de comportement.
