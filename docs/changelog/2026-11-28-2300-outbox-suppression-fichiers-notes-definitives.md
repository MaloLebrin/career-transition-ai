# 2026-11-28 — RGPD : outbox des suppressions Cloudinary, purge nocturne robuste, notes supprimées pour de bon (#175)

Après un `candidate:purge`, un PDF dont la suppression Cloudinary échouait
restait indéfiniment sur le stockage : la ligne `pdf_exports` partait en
cascade avec la fiche, et la purge des exports expirés, censée le rattraper, ne
parcourt que ces lignes. La purge nocturne s'arrêtait aussi à la première
erreur Cloudinary. Enfin, une note supprimée par un conseiller restait en base
sans limite, absente de l'export RGPD.

- **Outbox.** Nouvelle table `pending_file_deletions` (modèle
  `PendingFileDeletion`, `#services/file_deletion_outbox_service`). Les purges y
  inscrivent leurs fichiers dans la transaction qui supprime les lignes, puis les
  détruisent ; un échec reste inscrit, est signalé (`reportError`) et ne bloque
  pas les fichiers suivants (même si l'inscription de l'échec échoue elle
  aussi). Signalement borné : premier échec puis 24e tentative.
  `ProcessPendingFileDeletionsJob` (chaque heure) retente l'outbox. La
  suppression d'un document (`MediaService.delete`) inscrit aussi son fichier
  dans la transaction, et la purge RGPD lit les exports PDF sous verrou dans
  sa transaction.
- **Export en vol.** La purge inscrit aussi la clé attendue de chaque export
  PDF ; un fichier absent reste 24 h dans l'outbox
  (`FILE_DELETION_ABSENT_GRACE_HOURS`), le temps qu'un job de génération en
  cours le téléverse et qu'il soit supprimé au passage suivant.
- **Export perdu (#174).** Le fichier d'un export balayé ou supprimé pendant
  sa génération (`discardLostFile`) passe aussi par l'outbox.
- **Seeder.** `PendingFileDeletionSeeder` (deux fichiers fictifs, rejouable).
- **Purge nocturne.** `purgeExpiredPdfExports` passe par l'outbox : chaque
  fichier est traité à part, la clé est retirée même si Cloudinary échoue, et le
  job a 3 tentatives au lieu d'une.
- **Notes.** Suppression définitive (`NotesService.delete`) ; la migration
  `1791000001751_hard_delete_notes` efface les notes masquées et retire la
  colonne `notes.deleted_at`.
- **Docs.** `docs/RGPD.md` (§3, §4, §5), `docs/CLOUDINARY.md`, `docs/QUEUES.md`.
- **Tests.** `candidate:purge` avec un `deletePdf` en échec → fichier dans
  l'outbox puis retiré par le job ; base en échec → rien d'inscrit ni supprimé ;
  purge nocturne qui continue après une erreur ; notes supprimées absentes de la
  base, de l'export et de la purge.
