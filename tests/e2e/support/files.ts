/** Fichiers à déposer depuis un spec (`setInputFiles`), sans fixture sur disque. */

/** PDF minimal valide : le serveur contrôle le type réel des octets, pas l'extension. */
export const PDF_FILE = {
  name: 'cv-claire-moreau.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'
  ),
}

/** Exécutable déguisé : extension refusée par le formulaire et par le serveur. */
export const EXECUTABLE_FILE = {
  name: 'programme.exe',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from('MZ\x90\x00\x03\x00\x00\x00'),
}
