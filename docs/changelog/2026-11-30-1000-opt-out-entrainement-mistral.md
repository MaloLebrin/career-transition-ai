# 2026-11-30 — RGPD : opt-out d'entraînement Mistral confirmé (#24)

Dernière action de l'issue #24 : l'utilisation des prompts pour l'entraînement
des modèles est désactivée dans la console Mistral. Les pages `/confidentialite`
et `/securite`, qui affirmaient déjà qu'aucune donnée n'est utilisée pour
l'entraînement, sont désormais conformes à la réalité du compte.

- **Checklist.** Case cochée et datée dans `docs/RGPD.md` §1, avec un rappel :
  revérifier l'opt-out à chaque changement de plan ou de compte Mistral.
- **Déjà livré.** Pseudonymisation des prompts (`pseudonymizeForAi`, #40),
  sous-traitants et durées dans `shared/constants/legal.ts`, export et purge
  d'un candidat (`candidate:export`, `candidate:purge`, #87).
- **Code.** Aucun changement.
