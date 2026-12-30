# 2026-12-30 — Synthèse PDF : partage retiré, régénération et exports (#222)

Un candidat de cabinet pouvait encore télécharger le PDF de sa synthèse après le retrait du partage,
et aucun nouveau PDF n'était proposé quand la synthèse changeait.

- **Téléchargement.** Même règle que l'affichage (`candidateCanView`), vérifiée à chaque fois :
  partage retiré → 404 pour le candidat. Le conseiller et l'admin gardent l'accès.
- **Régénération.** Proposée au candidat et au conseiller dès qu'un résultat, une analyse, les
  commentaires, le résumé ou le profil ont changé (empreinte `pdf_exports.content_fingerprint`,
  migration `1791000001850`). Un PDF antérieur, au contenu inconnu, peut aussi être régénéré.
- **Ancien fichier.** Téléchargeable pendant la génération et après un échec, tant que l'accès est
  permis ; supprimé par la purge nocturne existante (30 jours).
- **Un export à la fois** par candidat, quel que soit le demandeur : 409 sinon.
- **Notification.** Pas de « PDF prêt » au candidat si le partage a été retiré pendant la génération.
- **Particulier au forfait réglé.** Inchangé : les textes de l'expert restent masqués, à l'écran et
  dans le PDF, tant que la synthèse n'est pas partagée ; le reste est toujours visible.
- **Exports PDF.** La page n'annonce plus de mise à jour automatique au super admin, et la limite aux
  propres exports de chacun pour l'équipe.
- **Tests.** Unit, functional, concurrence, Vitest et E2E.
