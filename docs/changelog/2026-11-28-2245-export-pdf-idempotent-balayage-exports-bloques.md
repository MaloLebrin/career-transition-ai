# 2026-11-28 — Export PDF de synthèse : job idempotent, exports bloqués rattrapés (#174)

Un job de génération rejoué après coup régénérait le PDF et renvoyait la
notification ; un export dont le dispatch s'était perdu, ou dont le worker
avait redémarré en pleine génération, restait « en cours » pour toujours ; le
message technique de l'erreur s'affichait à l'utilisateur.

- **Idempotence.** `GenerateEmployeeSynthesisPdf` prend l'export par un passage
  conditionnel `pending → processing` (`claimPendingPdfExport`) et sort aussitôt
  si l'export n'est plus en attente (terminé, en échec, supprimé, déjà pris).
  La valeur de `started_at` posée à la prise sert de jeton : succès, échec et
  remise en attente ne s'écrivent que si le job détient encore l'export (un
  export balayé ou relancé pendant une génération lente n'est plus écrasé, et
  le fichier orphelin est retiré). Un job redistribué après l'arrêt de son
  worker reprend l'export au lieu d'attendre le balayage. `failed()` ne touche
  plus un export qu'un autre job est en train de générer.
  Toute erreur après la prise remet l'export en `pending` pour le nouvel
  essai ; diffusions et notifications « PDF prêt » ne sont jamais bloquantes :
  leur échec ne rejoue plus la génération. Un conseiller qui est à la fois demandeur et conseiller
  rattaché ne reçoit plus deux notifications identiques (`pdfExportRecipients`).
- **Message d'erreur.** Essais épuisés : statut `failed` avec un motif générique
  (`PDF_EXPORT_FAILED_MESSAGE`) ; le détail part dans le logger et le suivi des
  erreurs (`reportError`, id de l'export seulement).
- **Contrôleur fin.** `generateShareablePdfAdvisor` passe par
  `EmployeeSynthesisService.requestPdfExport` : l'export et la synthèse se
  rattachent à l'organisation de la fiche, plus à celle du demandeur. Fiche
  hors périmètre : 404 (avant : flash « synthèse non partagée »).
- **Exports bloqués.** Nouveau balayage `RecoverStalePdfExportsJob` (toutes les
  10 minutes, `#services/stale_pdf_exports_service`) : `pending` depuis plus de
  15 minutes → remis en file ; `processing` depuis plus de 15 minutes →
  `failed`, relançable depuis la fiche. Une diffusion ou une mise en file en
  échec n'interrompt plus le balayage (la mise en file est signalée à
  `reportError` et l'export repris au passage suivant).
- **Dossier ZIP.** `GET /dashboard/conseiller/employees/:id/dossier`, qui génère
  tous les PDF dans la requête, est limité à 10 téléchargements par heure et
  par compte (`throttleDossierDownload`).
- **Tests.** Bus temps réel en panne, export balayé ou terminé par un autre
  job pendant la génération, `failed()` face à un doublon, reprise après arrêt
  du worker, balayage malgré une diffusion ou une mise en file en échec. Job rejoué sur un export terminé ou déjà pris (aucun PDF, aucune
  notification), motif générique et détail transmis au suivi des erreurs,
  échec de notification sans rejeu, balayage (`processing` ancien → `failed`,
  `pending` ancien → généré), contrôleur via `requestPdfExport`, quota du dossier.
