# 2026-11-30 — Tests E2E : parcours du candidat B2B

Troisième lot de la suite Playwright (`docs/E2E.md`), zone `candidat`.

- **Onboarding.** Lien d'invitation lu dans l'e-mail (création réelle par `EmployeesService`),
  choix du mot de passe, assistant obligatoire tant qu'il n'est pas terminé, profil enregistré ;
  lien à usage unique, mots de passe différents refusés.
- **Profil.** Identité, expériences (ajout, modification, suppression), formations, compétence
  créée à la volée.
- **Documents.** Dépôt d'un CV, téléchargement relayé par le serveur, suppression, type refusé.
- **Exercices.** Les 8 exercices complétés dans le navigateur (Motivations et ses 231 duels,
  Valeurs, DISC, Personnalité, Courbe de vie, Ciblage, Cartographie, Cercle de contrôle), reprise
  d'un brouillon, exercice d'une étape verrouillée, feuille de route.
- **Synthèse.** Fermée tant qu'elle n'est pas partagée ; partagée : commentaires visibles, notes
  internes du conseiller absentes de la page et du PDF ; génération et téléchargement du PDF.
- **RGPD.** Archive ZIP de ses données, demande d'effacement.
- **Défauts relevés** (tableau « Défauts connus » de `docs/E2E.md`) : sur un profil vide, impossible
  d'ajouter une première expérience ou formation (tests en `test.fail`) ; progression DISC sur 15
  blocs au lieu de 24 ; liste du Combobox qui reste ouverte après « Créer ».
- **Harnais.** Scénarios `b2b-invited`, `b2b-with-plan`, `b2b-synthesis`, `b2b-candidate
{ withHistory }`.
