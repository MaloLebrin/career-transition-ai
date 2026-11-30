# 2026-11-30 — Modale accessible `ui/Modal` et fin des `alert()` (#180)

Cinq modales maison étaient de simples `<div className="fixed inset-0 …">` : pas de rôle
`dialog`, pas de piège du focus, pas d'Échap, des boutons fermer réduits à une icône sans
nom. Les erreurs passaient par `alert()`, qui bloque la page et que les lecteurs d'écran
annoncent mal.

- **Primitive.** `inertia/components/ui/Modal.tsx` sur le `Dialog` de Headless UI : titre
  obligatoire (`aria-labelledby`), description facultative (`aria-describedby`), bouton
  « Fermer » libellé (`closeLabel`), focus piégé puis rendu à l'élément déclencheur, Échap
  et clic sur le fond, `dismissible={false}` pendant un envoi, focus initial par
  `initialFocus` ou `data-autofocus`. Tokens de `DESIGN.md` (`bg-surface`, `shadow-raised`,
  `rounded-2xl`, fond `bg-ink/60`).
- **Modales migrées.** `ui/NoteModal`, `modals/AddEmployeeModal` (titre en casse de phrase :
  « Inviter un talent »), `modals/StepEditorModal`, `dashboard/employee/profile/AddSkillModal`
  et `profile/AddSkillModal` (l'ancienne modale inline de `ProfilePage`, extraite par #201).
  Toutes sont non fermables pendant l'envoi (la modale candidat suit le `processing` de
  `SkillForm` via `onProcessingChange`) et passent en export nommé, comme `SkillForm`.
  `modals/StepDetailModal` n'est plus importée nulle part : non migrée.
- **Profil.** `htmlFor` sur « Type de poste » (`ExperienceCard`) et « À propos de moi »
  (`ProfileInfoTab`) ; boutons de niveau 1 à 5 avec `aria-pressed` et un libellé
  (« 3 — Confirmé », « Excel : niveau 4 — Avancé ») dans la modale et l'onglet Compétences ;
  bouton « Retirer <compétence> » libellé et révélé au focus clavier ; fermer la modale
  d'ajout efface le brouillon.
- **Fin des `alert()`.** Compétence en double (`ProfilePage`), ciblage sans cible nommée
  (`TargetingTool`) et échec du rapport PDF de la fiche conseiller (`EmployeeDetailHeader`) :
  message en ligne `role="alert"`. `generateComprehensivePDF` laisse désormais remonter
  l'erreur à l'appelant au lieu de l'afficher lui-même (l'appelant la journalise). Le message
  du ciblage disparaît dès qu'une cible est nommée. Règle ESLint `no-alert` sur
  `inertia/**` (seule exception : le `window.confirm` hérité de la liste des organisations,
  motivé par un `eslint-disable`).
- **Design tokens.** Lignes de base du cliquet baissées (`dashboard` 275, `modals` 59,
  `profile` 47).
- **Tests.** Spec `Modal` (rôle `dialog`, nom et description, focus initial, Échap, bouton
  « Fermer », non fermable pendant un envoi) ; specs des modales migrées réécrites avec des
  requêtes par rôle (`dialog`, `group`, `alert`, `aria-pressed`).
