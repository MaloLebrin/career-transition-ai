# 2026-12-31 — Accessibilité : fenêtres et liste au clavier, contrastes, courbe de vie en texte (#243)

Partie code de #243. L'audit RGAA et la déclaration d'accessibilité restent à faire : ce lot n'affirme aucune conformité.

- **Fenêtres** : `ConfirmModal`, `LogoutModal`, `CreateUserModal`, `AddAdvisorModal` et `StepDetailModal` passent sur `ui/Modal` : focus initial, focus piégé, Échap, retour du focus au bouton d'origine, nom accessible. Aucune ne se ferme pendant un envoi. Elles s'affichent désormais au-dessus de l'en-tête. `Modal` gagne `compact` (confirmation courte, sans croix) et la taille `2xl` ; `ConfirmModal` perd `closeOnBackdrop`, devenue inutile.
- **Liste des candidats** : le nom est un lien vers la fiche, au focus visible ; le clic sur la ligne reste possible à la souris.
- **Contrastes** : les textes trop pâles des douze pages exemptées passent à `text-muted` ou `text-success`. `KNOWN_VIOLATIONS` est vide : les pages parcourues par la suite ne montrent plus de violation détectable par axe.
- **Mobile** : à 320 px, les boutons empilés de `CreateUserModal` et `CreateOrganizationModal` retrouvent leurs 40 px (20 à 24 px avant), `AssignExpertForm` passe de 36 à 40 px, et les champs d'`OrganizationEditForm` ne sortent plus de leur carte.
- **Courbe de vie** : pendant l'exercice, le graphique est doublé d'un résumé et de la liste des points en texte (`#shared/helpers/exercise/life_curve_text`) ; les champs et les boutons de suppression ont un nom.
- **Tests** : parcours au clavier et mesures à 320 px dans `tests/e2e/specs/acces/clavier.spec.ts`.
