# 2026-12-30 — Candidat : résultat par exercice, synthèse à l'écran et plan d'action (#236)

Le candidat, de cabinet ou particulier, retrouve à l'écran ce que ses exercices ont produit.

- **Page de résultat** `/dashboard/candidat/exercises/:type/result` : graphiques, analyse IA ou son état, « Refaire l'exercice ». Elle s'ouvre à la fin de l'exercice, depuis l'accueil, la liste, la feuille de route et la notification d'analyse ; les anciennes notifications restent valides.
- **Accès** : résultats terminés du candidat seulement, 404 sinon. Cabinet : l'exercice doit être ouvert par une étape du plan. Particulier sans forfait : carte du forfait, aucune réponse envoyée par le serveur.
- **Synthèse à l'écran** : mêmes rubriques et mêmes règles de partage et de paiement que le PDF, toujours téléchargeable (`mapCandidateSynthesis`).
- **Ciblage** : plan d'action par cible (libellé, échéance facultative, fait ou non), modifiable sur la page de résultat, repris dans le PDF et son empreinte. Cocher une action ne relance aucune analyse. Les secteurs suggérés s'ajoutent comme cibles. Sans migration : les anciens résultats restent valides.
- **« Terminé »** sur l'accueil du particulier suppose désormais un exercice validé, plus un brouillon rempli à 100 %.
