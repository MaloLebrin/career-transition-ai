// Réglages de `pnpm release` propres à ce dépôt (scripts/release.mjs est commun
// à plusieurs dépôts et ne se modifie pas ici).

export default {
  /** Langue des notes de la Release GitHub. */
  locale: 'fr',
  /** Ce que déclenche le tag, affiché avant la confirmation. */
  effect:
    'Ce tag ne déploie rien : aucun workflow ne l’écoute. Mise à jour du serveur à la main (docs/DEPLOYMENT.md, § 3.1).',
  /** Workflow à suivre une fois le tag poussé (aucun pour l'instant). */
  workflow: null,
  /** La Release GitHub est créée par le script (`gh`), pas par un workflow. */
  publishRelease: true,
}
