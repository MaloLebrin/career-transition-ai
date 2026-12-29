# 2026-12-29 — Synthèse des particuliers : les textes de l'expert attendent le partage

Un particulier au forfait réglé ouvre sa synthèse sans attendre un partage (#101). Les commentaires et le résumé rédigés par son expert n'y apparaissent plus tant que la synthèse est en brouillon ; il les voit dès qu'elle est partagée. Le parcours B2B ne change pas.

- **Page et PDF.** `EmployeeSynthesisService.buildForCandidate` met `expertCommentsShared` et `executiveSummaryOverride` à `null` pour un particulier dont la synthèse n'est pas partagée. La page affiche le message existant « Aucun commentaire partagé pour le moment. ».
- **PDF déjà générés.** Nouvelle colonne `pdf_exports.contains_expert_texts`, renseignée à la génération. En brouillon, un PDF qui contient ces textes est introuvable (404) pour le particulier ; l'équipe garde l'accès. Les exports antérieurs valent `true` : le particulier en génère un nouveau si sa synthèse n'est pas partagée.
- **Nouveau PDF au changement de partage.** La page propose « Générer le PDF » quand le dernier PDF ne correspond plus à l'état du partage.
- **Export RGPD.** Inchangé (`docs/RGPD.md` §4).
- **Migration.** `1791000001780_add_contains_expert_texts_to_pdf_exports`.
- **Tests.** `tests/functional/candidat/synthesis_expert_texts.spec.ts` (brouillon, partagée, partage retiré, B2B), tests unitaires des services et du job, scénario E2E `b2c-synthesis`.
