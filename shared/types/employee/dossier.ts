/** Fichier joint au dossier ZIP d'un candidat, en plus des PDF. */
export interface DossierExtraEntry {
  name: string
  content: string | Buffer
}
