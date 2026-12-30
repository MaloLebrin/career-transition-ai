# 2026-12-30 — Analyse IA : jamais de texte de substitution, relance par le candidat (#225)

Sans fournisseur IA (`AI_PROVIDER=none`), un texte de substitution était enregistré comme
une vraie analyse : statut `done`, notification, présence dans le PDF, analyse gratuite du
particulier consommée. Et une analyse en échec ne pouvait être relancée que par le conseiller.

- **Sans fournisseur.** Aucun job n'est lancé, rien n'est enregistré ni notifié. Nouveau statut `unavailable` ; l'écran indique que l'analyse n'est pas disponible. Elle peut être lancée depuis l'exercice une fois un fournisseur configuré.
- **Relance par le candidat.** Bouton « Relancer l'analyse » sur la page de l'exercice, B2B et particulier, s'il a droit à cette analyse : 3 relances au plus par jeu de réponses, 10 par heure et par compte, un seul lancement en cas de double clic. La relance du conseiller est inchangée.
- **Migration.** `1791000001870` ajoute le statut et le compteur de relances, et retire les textes de substitution déjà enregistrés (égalité stricte avec ce texte : aucune autre analyse n'est modifiée). Le `down()` ne remet pas ces textes.
- **`quantitativeScore`.** Jamais calculé ni affiché : retiré du code. La colonne et ses données restent en base.
- **Tests.** Fournisseur IA simulé `swapFakeAiProvider()` ; job, relances, limites, double clic, migration, écrans et parcours E2E.
