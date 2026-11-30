# 2026-11-30 — Correctifs des défauts relevés par la suite E2E

Les parcours Playwright (`docs/E2E.md`) ont mis au jour plusieurs défauts réels ; chacun est
corrigé avec un test de non-régression, et la tolérance ou le `test.fail` E2E correspondant est
retiré.

- **Profil vide.** _Cause_ : le formulaire d'ajout d'expérience / de formation n'était rendu que
  si la liste n'était pas vide ; le bouton se désactivait sans rien afficher. _Correctif_ :
  formulaire sorti de la liste (`ExperiencesCard`, `EducationsCard`). _Tests_ : Vitest et
  parcours E2E (première expérience, première formation).
- **Progression DISC.** _Cause_ : `discProgress` divisait par 15 alors que le questionnaire
  compte 24 blocs (100 % dès le 15ᵉ). _Correctif_ : constante partagée `DISC_BLOCK_COUNT`,
  vérifiée contre `DISC_BLOCKS`. _Tests_ : Vitest et Japa (`exercise_progress`).
- **Avatar de l'en-tête.** _Cause_ : image `api.dicebear.com` avec le nom complet en paramètre
  (donnée personnelle chez un tiers), bloquée par la CSP. _Correctif_ : pastille d'initiales
  locale (`initialsOf`, `#shared/helpers/user/initials`). _Tests_ : helper, composant, smoke E2E
  sans tolérance CSP.
- **Combobox.** _Cause_ : « Créer « … » » était un bouton posé dans la liste, qui restait ouverte
  et rendait la modale inerte. _Correctif_ : vraie option (clic ou Entrée). _Tests_ : Vitest et
  E2E sans contournement.
- **Mouvement réduit.** Le rebond infini du bouton « Suivant » des Valeurs passe sous
  `motion-safe:` ; la suite E2E tourne en `reducedMotion: 'reduce'`.
- **Hydratation en mouvement réduit.** _Cause_ : `RevealGroup`, `RevealItem`, `Parallax` et
  `useMockupStep` branchaient leur premier rendu client sur `prefers-reduced-motion`, que le
  serveur ignore : chaque page marketing levait une erreur d'hydratation (arbre régénéré) chez
  les utilisateurs à mouvement réduit. Révélé par la suite E2E passée en mouvement réduit.
  _Correctif_ : `useHydratedReducedMotion` (`~/hooks/use_hydrated_reduced_motion`) rend d'abord
  comme le serveur puis bascule après le montage. _Tests_ : rendu serveur puis hydratation à
  mouvement réduit sans erreur (Vitest), pages publiques E2E.
- **Vite (dev).** `optimizeDeps.entries` analyse toutes les pages au démarrage : plus de
  ré-optimisation des dépendances en cours de navigation, qui rechargeait les pages ouvertes.
