# 2026-12-30 — Exercices : reprise et nouvelle tentative sans perte (#217)

Rouvrir un exercice pouvait afficher un écran vide, puis effacer le résultat terminé et son analyse à
la validation ; certaines saisies n'étaient jamais enregistrées alors que l'écran l'annonçait.

- **Règle.** Rouvrir un exercice terminé montre les réponses enregistrées et n'écrit rien. Repartir de
  zéro passe par « Recommencer », avec confirmation. Le résultat terminé et son analyse restent en
  place jusqu'à la validation de la nouvelle tentative.
- **Tentative à part.** Colonnes `exercise_results.attempt_data` et `attempt_updated_at` (migration
  `1791000001790`, réversible) : même ligne que le résultat, donc ni compteur, ni progression, ni
  analyse IA en plus ; réinitialisation et purge l'emportent avec elle, l'export RGPD la contient.
  Un brouillon ordinaire sur un exercice terminé est refusé (409), jamais ignoré en silence.
- **Outils.** Chaque outil relit la forme qu'il enregistre (cartographie : `rows` et `mapping`).
  Brouillons pour Ciblage, Personnalité et l'étape 2 de la courbe de vie. Le DISC terminé s'ouvre sur
  sa synthèse, les Motivations sur le classement. La cartographie refuse un tableau vide.
- **Erreurs visibles.** Un brouillon refusé et une assistance IA indisponible (Ciblage, Cartographie)
  s'affichent à l'écran au lieu de finir dans la console.
- **Lisibilité.** Titre de la carte sombre de la cartographie en `text-on-ink`.
- **Tests.** Vitest par outil et pour `ExerciseSession`, unit, functional et concurrence sur les
  tentatives, E2E : terminé, rouvert, recommencé, quitté, repris, validé.
