# 2026-12-29 — Synthèse candidat : seulement les champs utiles

La page de synthèse du candidat ne reçoit plus que les champs qu'elle affiche. Rien ne change à l'écran.

- **Page.** `employee` est réduit à `name` et `currentRole` (`CandidateSynthesisEmployee`) ; `latestCompletedByType`, inutilisé, n'est plus envoyé.
- **Service.** `buildForCandidate` sérialise la fiche avec `mapEmployeeForCandidate`, sans passer par le payload du conseiller. Le PDF utilise ce même payload ; son contenu ne change pas.
- **Garde.** `CandidateEmployeeDto` et `CandidateSynthesisPayload` typent `never` les champs réservés à l'équipe : le typecheck refuse un payload conseiller à leur place.
- **Tests.** `tests/functional/candidat/private_notes.spec.ts` parcourt les pages de l'espace candidat (B2B et B2C) et vérifie leurs props ; toute nouvelle page s'y ajoute.
