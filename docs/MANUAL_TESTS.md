# Plan de tests manuels – jumpUjob

Objectif : couvrir, par des scénarios concrets, l’ensemble des fonctionnalités décrites dans `FEATURES.md`.

Document utilisé comme **checklist de recette** : dérouler les sections concernées par la version, puis reporter le résultat dans le tableau du § 12. Une partie des parcours est aussi rejouée automatiquement ([E2E.md](E2E.md), « Couverture ») ; la recette reste utile pour ce qu’un navigateur piloté ne voit pas (vrai Stripe, vrais e-mails, rendu).

---

## 1. Landing & acquisition

### 1.1. Affichage landing

- **Préconditions**
  - Application démarrée.
- **Étapes**
  1. Aller sur l’URL publique principale.
- **Vérifications**
  - Le slogan sur l’IA et la méthodologie apparaît.
  - Les sections Méthodologie / IA sont visibles.
  - Le bouton « Commencer gratuitement » est présent (« Être prévenu de l'ouverture » si `B2C_REGISTRATION_ENABLED=false`) ; `/cabinets` propose « Demander une démo ».

### 1.2. Navigation landing → auth

- **Étapes**
  1. Cliquer sur « Commencer gratuitement », puis revenir et cliquer sur « Se connecter ».
- **Vérifications**
  - Le premier mène à `/inscription`, le second à `/auth/login`.
  - Le branding (logo, couleurs) reste cohérent.

---

## 2. Authentification

### 2.1. Inscription d’un particulier

Voir § 11.1 (`/inscription`, mot de passe d’au moins 8 caractères, case CGU). Un candidat de cabinet ne s’inscrit pas : il est invité par son conseiller.

### 2.2. Inscription d’un cabinet

- **Étapes**
  1. Aller sur `/auth/register` (`REGISTRATION_ENABLED=true`).
  2. Remplir organisation, nom, email et mot de passe (≥ 8 caractères), cocher la case des CGU, puis soumettre.
- **Vérifications**
  - En cas de champ manquant, message d’erreur approprié.
  - Case non cochée, ou mot de passe de moins de 8 caractères : erreur sous le champ, aucun compte créé (#227).
  - `users.terms_accepted_at` et `terms_version` sont renseignés ; rien ne change pour les comptes existants.
  - L’utilisateur est défini comme conseiller (possède accès au Bureau, voir §3).

### 2.3. Connexion

- **Scénario “succès”**
  - **Étapes**
    1. Sur la page de login, saisir email / mot de passe valides.
    2. Cliquer sur “Se connecter”.
  - **Vérifications**
    - Redirection vers le bon espace (Bureau pour conseiller, home pour talent).
- **Scénario “erreur identifiants”**
  - **Étapes**
    1. Saisir un mauvais mot de passe.
  - **Vérifications**
    - Affichage d’un message de type “Identifiants invalides”.
- **Ancien mot de passe de 6 ou 7 caractères (#227)**
  - La connexion fonctionne, et il est accepté comme « mot de passe actuel » pour en choisir un nouveau (8 caractères au moins).
- **Réinitialisation d’un compte désactivé (#227)**
  - « Mot de passe oublié » affiche la même réponse que pour toute adresse, sans envoyer d’e-mail.
  - Compte désactivé après l’envoi du lien : le nouveau mot de passe est enregistré, le message dit que le compte est désactivé et à qui s’adresser, la connexion reste refusée.
- **Lien d’activation qui ne sert plus (#227)**
  - Expiré ou déjà utilisé : « contactez votre conseiller » pour un candidat, « l’administrateur de votre organisation » pour un membre d’équipe. Lien inconnu : « la personne qui vous a invité ».
  - Le bouton « Mot de passe oublié » envoie un lien qui fonctionne, même pour un compte jamais activé.

### 2.4. Déconnexion

- **Étapes**
  1. Connecté en conseiller, cliquer sur “Quitter”.
  2. Dans la modale, cliquer sur “Annuler”.
  3. Recliquer sur “Quitter”.
  4. Cliquer sur “Se déconnecter”.
- **Vérifications**
  - Étape 2 : la modale se ferme, on reste connecté.
  - Étape 4 : la session est fermée, on retourne vers une page publique / login.
- **Au clavier, dans toute fenêtre de l’application** (#243)
  - À l’ouverture, le focus est sur « Annuler » (confirmation) ou sur le premier champ (formulaire).
  - Tab et Maj+Tab restent dans la fenêtre ; Échap la ferme et rend le focus au bouton qui l’a ouverte.
  - Pendant un envoi, ni Échap ni un clic sur le fond ne la ferment.

### 2.5. Session expirée

- **Préalable** : une session s'éteint après deux jours sans activité (`config/session.ts`). Pour ne pas attendre, supprimer le cookie `adonis-session` dans les outils du navigateur, page ouverte.
- **Étapes**
  1. Connecté en candidat, ouvrir « Mon profil », modifier un champ sans enregistrer, supprimer le cookie, puis enregistrer.
  2. Se reconnecter.
  3. Supprimer de nouveau le cookie, puis changer de page.
- **Vérifications**
  - Étapes 1 et 3 : retour à la page de connexion avec « Connectez-vous pour continuer. », sans page d'erreur.
  - Étape 2 : arrivée sur l'accueil de son espace, et non sur la page quittée ; la saisie non enregistrée est perdue, les données déjà enregistrées sont intactes.

---

## 3. Espace conseiller – Bureau

### 3.1. Vue Bureau

- **Préconditions**
  - Connecté en conseiller avec au moins 1 candidat.
- **Étapes**
  1. Aller sur le Bureau.
- **Vérifications**
  - La liste des candidats apparaît (au moins 1 entrée).
  - Les compteurs “Actifs”, “En attente d’onboarding” et “Étapes ce mois-ci” sont cohérents avec les données, fiches archivées exclues.
  - Les compteurs, la « Vue des accompagnements » et les prochains rendez-vous reflètent les dernières actions effectuées.

### 3.2. Navigation latérale

- **Étapes**
  1. Cliquer successivement sur “Bureau”, “Candidats”, “Réglages”, « PDF générés ».
- **Vérifications**
  - Chaque clic change bien le contenu principal.
  - Le menu reflète l’onglet actif (état visuel).

---

## 4. Gestion des candidats

### 4.1. Création de candidat

- **Étapes**
  1. Depuis le Bureau ou la page Candidats, cliquer sur “Nouveau candidat”.
  2. Remplir nom, email, rôle actuel.
  3. Soumettre.
- **Vérifications**
  - En cas de champ manquant, messages d’erreur.
  - En cas de succès : message “Candidat ajouté…”, redirection vers la liste ou le détail.
  - Le nouveau candidat apparaît bien dans la liste.

### 4.2. Invitation & onboarding

- **Étapes**
  1. Créer un candidat avec un email contrôlable.
  2. Récupérer le lien d’onboarding (via logs ou mail selon l’environnement).
  3. Ouvrir le lien.
- **Vérifications**
  - Le lien permet de définir un mot de passe.
  - Après validation, le talent peut se connecter avec ses identifiants.
  - En utilisant un lien volontairement corrompu → affichage d’une page “lien invalide” (ou équivalent).

### 4.2 bis. Archivage et restauration (#213)

- **Préconditions**
  - Un candidat du cabinet déjà activé, connecté dans un second navigateur.
- **Étapes**
  1. Sur sa fiche, cliquer sur « Archiver », lire la fenêtre de confirmation, puis confirmer.
  2. Dans le second navigateur, changer de page.
  3. Se reconnecter avec le bon mot de passe, puis avec un mauvais.
  4. Demander « Mot de passe oublié » pour cette adresse.
  5. Ouvrir la liste des candidats filtrée sur « Archivés », puis la fiche, et cliquer sur « Restaurer ».
  6. Se reconnecter en tant que candidat.
- **Vérifications**
  - La fenêtre annonce la coupure de la connexion et des notifications, et que rien n’est supprimé.
  - Étape 2 : retour à la page de connexion.
  - Étape 3 : bon mot de passe → « Votre accompagnement est archivé… Contactez votre conseiller » ; mauvais → message d’identifiants habituel.
  - Étape 4 : même réponse que d’habitude, aucun e-mail envoyé.
  - Le candidat archivé n’est ni à l’accueil ni dans la barre latérale ; « Renvoyer l’invitation » est masqué sur sa fiche.
  - Étape 6 : la connexion fonctionne, les données sont intactes.
  - Candidat archivé avant son activation : son lien renvoie vers la connexion avec le même message, et refonctionne après restauration s’il n’a pas expiré.
  - Compte désactivé puis fiche archivée et restaurée : le compte reste désactivé.
  - Particulier (`b2c`) archivé : il se connecte toujours et reçoit ses notifications.

### 4.2 ter. Statut du suivi (#228)

- **Préconditions**
  - Un candidat du cabinet déjà activé et un candidat encore en onboarding.
- **Étapes**
  1. Sur la fiche du candidat activé, bloc « Statut du suivi », choisir « En pause », puis « Enregistrer le statut ».
  2. Se connecter en tant que ce candidat.
  3. Archiver la fiche, puis la restaurer.
  4. Ouvrir la fiche du candidat en onboarding.
- **Vérifications**
  - Étape 1 : « Statut mis à jour. », et la liste filtrée sur « En pause » contient le candidat. Il quitte le compteur « Actifs » du bureau.
  - Étape 2 : la connexion fonctionne, aucune notification ; « En pause » figure sur son profil.
  - Étape 3 : pendant l’archivage, le statut ne peut pas être changé ; après restauration, la fiche est de nouveau « En pause » (une fiche archivée avant cette version revient « Actif »).
  - Étape 4 : le statut est affiché sans liste de choix.

### 4.3. Fiche candidat

- **Étapes**
  1. Depuis la liste des candidats, ouvrir la fiche d’un candidat complet.
- **Vérifications**
  - Bloc Profil : email, rôle actuel, rôle cible, statut.
  - Bloc “Bref / Résumé” présent avec le texte attendu.
  - Bloc Expériences : au moins une expérience listée avec poste, entreprise, dates, description.
  - Bloc Formations : au moins une formation.
  - Bloc Compétences : compétences avec niveaux.

- **États vides**
  - **Étapes**
    1. Créer un candidat de test sans expérience / formation / résumé.
    2. Ouvrir sa fiche.
  - **Vérifications**
    - L’affichage reste propre (messages d’état vide, pas d’erreur JS).

### 4.4. Plan d'accompagnement (#219)

- **Préconditions**
  - Conseiller connecté, candidat avec un RDV portant un exercice terminé et un RDV sans exercice.
- **Étapes**
  1. Sur la fiche, valider puis rouvrir le RDV sans exercice.
  2. Réinitialiser l'exercice terminé.
  3. Supprimer le premier RDV, puis cliquer sur « Ajouter un RDV ».
  4. Ouvrir « Détail et notes du RDV » et ajouter une note.
  5. Côté candidat, ouvrir l'accueil.
- **Vérifications**
  - Seul le RDV sans exercice propose « Valider » / « Rouvrir ».
  - Après la réinitialisation, le RDV de l'exercice repasse « À faire ».
  - Les RDV restants sont numérotés à partir de 1, sans trou ; le numéro annoncé est celui créé.
  - La progression du candidat ne compte que les exercices ouverts ; sans exercice ouvert, un
    message remplace la barre.

### 4.4 bis. Statut des rendez-vous, rappel et agenda (#237)

- **Préconditions**
  - Conseiller connecté, candidat activé avec un RDV passé et un RDV à venir (dans plus de deux jours), étapes ouvertes. Un admin du même cabinet. Worker lancé.
- **Étapes**
  1. RDV passé : « Terminé », « Remettre à planifié », puis « Absent ».
  2. RDV à venir : « Annuler », « Garder le rendez-vous », puis de nouveau « Annuler » et confirmer.
  3. Candidat : ouvrir l'accueil, la notification, et télécharger « Mettre à jour mon agenda ».
  4. Conseiller : modifier l'horaire du RDV annulé, puis enregistrer une seconde fois sans rien changer.
  5. Admin : annuler ce RDV depuis la fiche.
  6. Prendre un RDV dans deux jours et attendre la veille (à partir de 9 h 05) ; en prendre un autre pour le lendemain.
  7. Importer un fichier `.ics` dans un agenda, dont un de juillet et un de janvier.
- **Vérifications**
  - RDV à venir : ni « Terminé » ni « Absent ».
  - RDV annulé : absent des prochains rendez-vous de l'accueil conseiller, badge « RDV annulé » et date barrée dans le plan des deux côtés ; ses exercices restent ouverts. Le candidat n'a aucun bouton de statut.
  - Étape 4 : une seule notification, avec le nouvel horaire ; statut revenu à « planifié ».
  - Étape 5 : le conseiller est prévenu dans l'application, sans e-mail, avec `candidat #<id>`.
  - Étape 6 : un seul e-mail de rappel, sans titre ni consigne ni lieu ; aucun pour le RDV du lendemain, déjà annoncé.
  - Étape 7 : heure de Paris exacte dans les deux saisons ; le fichier d'un RDV annulé l'annule dans l'agenda, sans doublon (selon l'agenda, à retirer à la main).
  - À 320 px : boutons et confirmation entiers dans l'écran.

### 4.5. Périmètre du conseiller et notes privées (#230)

- **Préconditions**
  - Un cabinet avec un admin et deux conseillers A et B, un candidat suivi par chacun et un candidat sans conseiller.
- **Étapes**
  1. En A : ouvrir la liste, l'accueil et « PDF générés », puis coller l'URL de la fiche du candidat de B.
  2. En A, sur sa fiche : ajouter une note privée et une note partagée.
  3. En admin : ouvrir la même fiche, y ajouter une note privée.
  4. En admin : filtrer la liste sur « Sans conseiller actif », ouvrir la fiche et la confier à A.
  5. En admin : confier le candidat de A à B.
- **Vérifications**
  - A ne voit que ses candidats et leurs PDF ; l'URL du candidat de B répond 404 (synthèse, exercices et dossier ZIP compris).
  - Le formulaire de note dit qui pourra la lire. L'admin voit la note partagée de A, pas sa note privée, et inversement.
  - La fiche confiée apparaît chez A et sort du filtre « Sans conseiller actif ».
  - Après l'étape 5, B ouvre la fiche, A reçoit une 404 ; B lit les notes partagées de A, pas ses notes privées.

### 4.6. Départ d'un conseiller : accès retiré et réassignation (#71, #216)

- **Préconditions**
  - Un admin de cabinet, deux conseillers A et B ; A suit au moins un candidat et reste connecté dans un second navigateur.
- **Étapes**
  1. En admin, « Réglages » : « Retirer l’accès » de A, confirmer.
  2. Dans le navigateur de A, changer de page, puis tenter de se reconnecter.
  3. En admin, sur la ligne de A : choisir B dans « Réassigner ses candidats à… », puis « Réassigner ».
  4. En B : ouvrir la liste et la fiche d'un candidat repris.
  5. En admin : « Rétablir l’accès » de A.
- **Vérifications**
  - Étape 1 : A porte « Accès retiré » et « N candidat(s) à réassigner » ; ses fiches ne changent pas de main toutes seules.
  - Étape 2 : session coupée, connexion refusée avec « Ce compte est désactivé ».
  - Étape 3 : le badge « à réassigner » disparaît ; **tous** les candidats de A passent à B (pour un seul candidat : § 4.5, étape 5).
  - Étape 5 : A se reconnecte mais ne retrouve pas les candidats confiés à B. Refusé si toutes les licences conseiller sont prises.

---

## 5. Exercices & diagnostics (par talent)

> Pour chaque exercice, tester **démarrage, saisie minimale, brouillon, finalisation**.

### 5.1. Motivation

- **Étapes**
  1. Lancer l’exercice Motivation pour un candidat.
  2. Lire l’introduction.
  3. Répondre aux comparaisons jusqu’au résultat.
- **Vérifications**
  - Le classement final de motivations est affiché.
  - Le résultat est rattaché au bon candidat (visible dans ses données / résultats).

### 5.2. Valeurs

- **Étapes**
  1. Lancer l’exercice Valeurs.
  2. Sélectionner plusieurs valeurs, appliquer la logique proposée (classement/tri).
  3. Valider.
- **Vérifications**
  - Un top valeurs est affiché.
  - Le candidat possède bien un résultat Valeurs dans son dossier.

### 5.3. Personnalité / DISC

- **Étapes**
  1. Lancer l’exercice Personnalité / DISC.
  2. Compléter le questionnaire.
  3. Valider.
- **Vérifications**
  - Un profil comportemental est calculé.
  - Un résumé du type de profil est présent (phrases signifiantes, pas seulement des scores).

### 5.4. Courbe de vie

- **Étapes**
  1. Lancer Courbe de vie.
  2. Ajouter plusieurs points (événements).
  3. Sauvegarder.
- **Vérifications**
  - La courbe est visuellement cohérente.
  - Les points ajoutés sont visibles en ré-ouvrant l’exercice.

### 5.5. Ciblage & plan d’action

- **Scénario manuel**
  - Ajouter plusieurs cibles à la main (nom, type, commentaires) puis valider.

- **Scénario IA**
  - Fournir au moins un profil avec compétences et rôle cible.
  - Lancer les suggestions IA.

- **Vérifications**
  - Des cibles IA sont proposées et peuvent être intégrées à la liste.
  - Après validation, la liste de cibles est mémorisée pour le candidat.

### 5.6. Cartographie des compétences

- **Étape 1 – Récit**
  - Rédiger un récit d’expérience (texte suffisamment long).
  - Lancer la restructuration par l’IA.
  - Attendre l’apparition de la table “Validation des Acquis”.

- **Étape 2 – Validation**
  - Ajouter une ligne manuelle (mission/activité/preuve).
  - Modifier au moins une ligne issue de l’IA.
  - Valider la cartographie.

- **Vérifications**
  - La cartographie finale est cohérente.
  - Elle est associée au bon candidat et ré-ouvrable.

### 5.7. Cercle de contrôle

- **Étapes**
  1. Lancer l’exercice.
  2. Saisir plusieurs préoccupations et les répartir dans les cercles (Contrôle / Influence / Hors contrôle).
  3. Enregistrer.
- **Vérifications**
  - Les éléments sont affichés dans les bons cercles à la réouverture.

### 5.7 bis. Page de résultat et plan d'action du candidat (#236)

- **Étapes**
  1. Candidat : terminer un exercice, puis revenir sur sa page de résultat depuis l'accueil, la liste des exercices et la notification d'analyse.
  2. Ciblage : ajouter un secteur suggéré comme cible, valider, puis ajouter, cocher et supprimer une action (échéance facultative) sur la page de résultat.
  3. Ouvrir à la main `/dashboard/candidat/exercises/<exercice>/result` pour un exercice non terminé, puis pour un exercice d'une étape verrouillée.
- **Vérifications**
  - Graphiques, analyse IA ou son état (en cours, échouée avec relance, indisponible), « Refaire l'exercice ».
  - Une action cochée le reste après rechargement ; l'analyse et la date du résultat ne changent pas ; refaire le ciblage garde les actions des cibles conservées.
  - Étape 3 : page introuvable (404) dans les deux cas.
  - Particulier sans forfait, exercice du forfait déjà terminé : carte du forfait, aucune réponse dans la page ni dans les données reçues.
  - Une ancienne notification, qui mène à l'exercice, s'ouvre toujours.

### 5.7 ter. Synthèse à l'écran du candidat (#236)

- **Étapes** : partager la synthèse côté conseiller, l'ouvrir côté candidat, puis télécharger le PDF.
- **Vérifications**
  - Mêmes rubriques que le PDF : profil, parcours, compétences, résultats et analyses, plan d'action du ciblage, textes partagés.
  - Synthèse non partagée ou forfait non réglé : rien de tout cela, ni à l'écran ni dans les données reçues.
  - Une action cochée après la génération propose « Régénérer le PDF ».
  - À 320 px de large, aucun défilement horizontal.

### 5.8. Sauvegarde de brouillons

- **Étapes générales**
  1. Lancer un exercice long (par ex. Motivation ou Cartographie).
  2. Effectuer quelques saisies.
  3. Provoquer une sauvegarde (automatique ou par action).
  4. Fermer la page et revenir plus tard sur le même exercice.
- **Vérifications**
  - Le contenu précédemment saisi est restauré (texte, sélections, points…).
- **Exercice terminé (#217)**
  1. Rouvrir un exercice terminé : les réponses enregistrées s'affichent, bandeau « Exercice terminé ».
  2. « Recommencer », confirmer, saisir, quitter puis rouvrir : la nouvelle tentative est retrouvée.
  3. Avant validation, le conseiller voit toujours l'ancien résultat et son analyse ; après, le nouveau.

---

## 6. Reporting & supervision (Super Admin)

### 6.1. SuperAdminHome

- **Étapes**
  1. Se connecter en super admin.
  2. Ouvrir la page d’accueil super admin.
- **Vérifications**
  - Les compteurs d’organisations et d’utilisateurs sont égaux aux totaux des listes correspondantes.
  - Depuis un compte non super admin, l’accès est refusé (page “Accès réservé” ou équivalent).

### 6.2. Usage des exercices par organisation

- **Liste principale**
  - **Étapes**
    1. Aller sur la page “Usage des exercices”.
  - **Vérifications**
    - Chaque organisation affiche un total d’exercices complétés.
    - Les colonnes par type (Motivation, Valeurs, etc.) sont remplies.

- **Filtres**
  - **Étapes**
    1. Modifier la date “Du”.
    2. Modifier la date “Au”.
    3. Sélectionner une organisation spécifique.
  - **Vérifications**
    - Les totaux changent selon la période.
    - Le filtre d’organisation réduit bien la liste au cabinet choisi.

- **Drill-down**
  - **Étapes**
    1. Cliquer sur la ligne d’un cabinet.
  - **Vérifications**
    - Le tableau se met à jour pour refléter ce cabinet uniquement.
    - Les paramètres de filtre sont bien pré-remplis pour ce cabinet.

- **Export CSV**
  - **Étapes**
    1. Cliquer sur “Export CSV”.
  - **Vérifications**
    - Un fichier CSV est téléchargé.
    - Il contient au moins : id organisation, nom organisation, type exercice, count.

---

## 7. Organisations & utilisateurs

### 7.1. Organisations

- **Liste**
  - Affiche toutes les organisations avec nom, slug, nombre d’utilisateurs et de talents.

- **Création**
  - **Étapes**
    1. Cliquer sur “Créer une organisation”.
    2. Remplir nom et slug.
    3. Soumettre.
  - **Vérifications**
    - Slug déjà pris → « Ce slug est déjà utilisé par une autre organisation. » sous le champ, saisie conservée, fenêtre toujours ouverte (#223).
    - Nom déjà pris, casse et espaces de bord ignorés (« Cabinet X » / « cabinet x ») → « Une organisation avec ce nom existe déjà. » sous le champ.
    - Slug avec majuscule, accent, espace ou autre signe → « Le slug n’accepte que des minuscules sans accent… » sous le champ (#272).
    - Slug laissé vide → généré depuis le nom, avec un suffixe (`-2`, `-3`…) s’il est déjà pris.
    - En cas de succès → l’organisation apparaît dans la liste.

- **Modification** (fiche d’une organisation, et paramètres du cabinet côté admin)
  - Renommer sans toucher au slug, ou en le vidant → le slug est conservé et reste affiché (#272).
  - Slug ou nom d’une autre organisation → mêmes messages sous le champ, rien n’est enregistré.
  - Changer seulement la casse de son propre nom → accepté.

- **Propriétaire** (#229 : premier administrateur actif, même règle sur la liste et la fiche)
  - Cabinet avec plusieurs administrateurs → le badge « Propriétaire » est sur le plus ancien compte administrateur non désactivé.
  - Désactiver le seul administrateur d’un cabinet (page Utilisateurs) → la liste affiche « Aucun administrateur actif », sans impersonation ni lien de réinitialisation, même si le cabinet a des candidats ou des experts.
  - « Voir les comptes » ouvre la fiche, qui l’annonce aussi ; « Gérer ces comptes » ouvre la page Utilisateurs filtrée sur le cabinet.

- **Lien de réinitialisation** (#229)
  - Sur une organisation avec propriétaire → l’e-mail part au propriétaire.
  - `POST /auth/reset-password/:id` vers un super admin ou un membre de l’équipe interne → page introuvable, aucun e-mail.

- **Suppression** (#229)
  - « Supprimer » ouvre une fenêtre qui nomme l’organisation, focus sur « Annuler ». Au clavier : Tab reste dans la fenêtre, Échap la ferme et rend le focus au bouton.
  - Organisation vide → supprimée, la fenêtre se ferme.
  - Organisation avec comptes ou candidats → refus affiché dans la fenêtre, rien n’est supprimé.
  - À 320 px : la fenêtre tient dans l’écran, les actions du tableau s’atteignent en le faisant défiler.

- **Impersonation**
  - **Étapes**
    1. Sur une organisation, utiliser l’action d’impersonation.
    2. Cliquer « Revenir à mon compte » dans le bandeau bleu en haut de page (#143).
  - **Vérifications**
    - L’interface se comporte comme si on était admin de ce cabinet (accès à ses réglages, etc.).
    - Le bandeau « Vous naviguez en tant que … » est visible sur toutes les pages du tableau de bord.
    - Le retour rouvre l’espace super admin sans redemander le mot de passe ; le bandeau disparaît.
    - Prendre l’identité d’un autre super admin ou d’un compte désactivé est refusé ; un membre de l’équipe interne est introuvable (#229).

- **Changement d’e-mail (conseiller / admin, #143)**
  - **Étapes**
    1. Réglages → « Mon profil personnel » : saisir une nouvelle adresse et le mot de passe actuel, enregistrer.
    2. Ouvrir le lien reçu à la nouvelle adresse.
  - **Vérifications**
    - Mot de passe faux : erreur sous le champ, rien n’est enregistré (nom compris) ; modifier le nom seul ne le demande pas.
    - Adresse déjà utilisée : erreur sous le champ, saisie conservée, aucun message de succès, rien n’est enregistré (nom compris).
    - Lien de confirmation non envoyé (prestataire d’e-mail en panne), nom modifié en même temps : erreur sous le champ, saisie conservée, rien n’est enregistré (nom compris).
    - Dès la demande, l’adresse actuelle reçoit un avis où la nouvelle est masquée.
    - Avant le clic : l’adresse du compte est inchangée, « Confirmation en attente pour … » s’affiche.
    - Après le clic : la nouvelle adresse sert à la connexion, l’ancienne reçoit un second avis, nouvelle adresse masquée.
    - Le lien ne permet pas de définir un mot de passe via `/onboarding/:token`.
    - Changer ou réinitialiser le mot de passe pendant l’attente : « Confirmation en attente pour … » disparaît, le lien reçu est invalide, l’adresse est inchangée.
  - Côté candidat : même parcours depuis son profil, voir § 11.1.

### 7.2. Utilisateurs

- **Liste globale**
  - Affiche nom, email, rôle et organisation.

- **Recherche & filtre**
  - **Étapes**
    1. Chercher par nom ou email.
    2. Filtrer par rôle (talent, conseiller, expert, admin orga).
  - **Vérifications**
    - Les résultats correspondent aux filtres et à la recherche.
    - « Super admin » n’est pas proposé ; un ancien lien `?role=super_admin` affiche la liste complète, sans erreur (#229).

- **Changement de rôle**
  - **Étapes**
    1. Sur un conseiller, choisir un autre rôle (par ex. “Admin orga”) et confirmer.
  - **Vérifications**
    - Le rôle affiché est mis à jour.
    - Le comportement de l’utilisateur (accès aux écrans) change en conséquence.
    - Un candidat (« Talent ») affiche son rôle sans sélecteur.

### 7.3. Demandes d'accompagnement et équipe interne (B2C, #105)

- **Pré-requis** : `node ace db:seed` (particulier au forfait avec une demande en attente), compte super admin.

- **Inviter un expert interne**
  - **Étapes**
    1. `/dashboard/super-admin/team` → « Inviter un membre » (rôle Consultant Accompagnateur).
    2. Ouvrir le lien d'activation reçu (console mail en dev), choisir un mot de passe.
  - **Vérifications**
    - Le membre apparaît dans le tableau avec « Activé » et 0 candidat suivi.
    - Les rôles « Talent » et « Super admin » ne sont pas proposés.

- **Assigner un expert**
  - **Étapes**
    1. `/dashboard/super-admin/expert-requests` → sur la demande en attente, choisir l'expert, « Assigner ».
  - **Vérifications**
    - La demande passe « Acceptée » avec l'expert et le traitant.
    - Le particulier voit « Votre expert : X » sur son accueil et une notification.
    - L'expert reçoit « Nouveau candidat à accompagner » et voit le particulier dans `/dashboard/conseiller`.

- **Refuser une demande**
  - **Étapes**
    1. « Refuser la demande », saisir un motif, « Confirmer le refus ».
  - **Vérifications**
    - La demande passe « Refusée » avec le motif ; le particulier est notifié et peut redemander.

### 7.4. Particuliers et paiements (B2C, #107)

- **Pré-requis** : `node ace db:seed` (particuliers de démo, forfait réglé et non réglé), compte super admin.

- **Ouvrir un accès manuellement**
  - **Étapes**
    1. `/dashboard/super-admin/b2c` → sur le particulier non réglé, « Ouvrir l'accès », confirmer.
  - **Vérifications**
    - Le forfait passe « Réglé » ; `/dashboard/super-admin/payments` montre un paiement « Octroi manuel » à 0 €.
    - Le particulier reçoit « Vos résultats sont débloqués » et voit tous ses exercices.
    - Un second « Ouvrir l'accès » n'est plus proposé (409 côté serveur).

- **Changer ou retirer l'expert d'un particulier (#236)**
  - **Pré-requis** : un particulier suivi (§ 7.3), un second expert interne, quelques messages dans la conversation.
  - **Étapes**
    1. `/dashboard/super-admin/b2c` → « Changer d'expert », choisir l'autre expert, confirmer.
    2. « Retirer l'expert » : annuler, puis recommencer et confirmer.
  - **Vérifications**
    - Après le changement : le nouvel expert lit la fiche et tout l'historique du chat ; l'ancien reçoit une page introuvable sur les deux. Une note privée de l'ancien expert n'est pas visible du nouveau.
    - Le particulier, le nouvel expert et l'ancien sont prévenus ; les experts lisent « candidat #<id> », jamais un nom.
    - Après le retrait : la conversation est dans la file commune et le particulier peut refaire une demande d'expert.
    - Fiche ouverte dans deux onglets : après un changement dans l'un, l'autre est refusé (« l'expert a changé entre-temps ») au lieu d'écraser.
    - À 320 px de large, le tableau défile dans sa carte, pas la page.

- **Retirer un accès**
  - **Étapes**
    1. `/dashboard/super-admin/payments` → « Retirer l'accès » sur un paiement qui ouvre l'accès, saisir un motif, confirmer.
  - **Vérifications**
    - Le paiement affiche « Accès retiré » et le motif ; le particulier reçoit « Votre accès aux résultats a été retiré ».
    - Ses résultats du forfait sont de nouveau verrouillés, le téléchargement PDF renvoie 404.

- **Indicateurs**
  - **Vérifications**
    - L'accueil super admin et la page Particuliers affichent inscrits, forfaits réglés, chiffre d'affaires du mois (paiements Stripe payés ce mois, hors octrois manuels), demandes en attente.

### 7.5. Demandes de contact : bloquer un expéditeur

- **Pré-requis** : `node ace db:seed` (une adresse de démo bloquée), compte super admin.

- **Bloquer une adresse**
  - **Étapes**
    1. Envoyer un message depuis `/contact`.
    2. `/dashboard/super-admin/contact-requests` → « Bloquer l'expéditeur » sur la demande, confirmer.
    3. Renvoyer un message depuis `/contact` avec la même adresse.
  - **Vérifications**
    - La demande porte le badge « Expéditeur bloqué » et passe en « Archivée ».
    - Le second envoi affiche « Votre message a bien été envoyé. », sans nouvelle demande ni e-mail.
    - Limite connue : un alias (`nom+autre@…`) n'est pas bloqué.

- **Liste d’attente des particuliers (#227)**
  - **Étapes**
    1. `B2C_REGISTRATION_ENABLED=false` : sur `/particuliers` ou `/tarifs`, « Être prévenu de l’ouverture », saisir une adresse.
    2. `/dashboard/super-admin/contact-requests`, filtrer sur le type « Liste d’attente ».
  - **Vérifications**
    - Seule l’adresse est demandée ; l’inscrit reçoit une confirmation, l’équipe un e-mail « [Liste d’attente] ».
    - La demande apparaît avec le badge « Liste d’attente », sans nom ni message ; les anciennes demandes gardent leur type.
    - Adresse bloquée : même confirmation à l’écran, rien d’enregistré ni envoyé.
    - Quatrième envoi dans l’heure, formulaire de contact compris : refus de la limitation de débit.

- **Lever un blocage**
  - **Étapes**
    1. « Voir les adresses bloquées » → « Débloquer » sur l'adresse.
  - **Vérifications**
    - L'adresse disparaît de la liste ; un nouvel envoi depuis `/contact` crée bien une demande.

- **Désactiver le compte de l'expéditeur**
  - **Étapes**
    1. Envoyer un message depuis `/contact` avec l'adresse d'un particulier de démo.
    2. Sur la demande, « Désactiver le compte », confirmer ; tenter de se connecter avec ce compte.
    3. « Réactiver le compte », puis se reconnecter.
  - **Vérifications**
    - La carte affiche le nom et le rôle du compte, puis le badge « Compte désactivé ».
    - La connexion est refusée tant que le compte est désactivé, puis rétablie.
    - Pour un membre de l'équipe plateforme ou un super admin, aucun bouton de compte n'est proposé.

---

## 8. Jobs de fond

### 8.1. Exports PDF en arrière-plan

- **Scénario “aucun export”**
  - **Étapes**
    1. Accéder à la page **Exports PDF** (menu conseiller « PDF générés ») sans export actif.
  - **Vérifications**
    - Un message du type « Aucun export PDF pour le moment » est affiché.

- **Scénario “exports présents”**
  - **Étapes**
    1. Lancer une génération de PDF partageable depuis une synthèse.
    2. Revenir sur la page **Exports PDF**.
  - **Vérifications**
    - L’export apparaît avec un statut (pending/processing/completed/failed).

- **Mise à jour temps réel**
  - **Étapes**
    1. Lancer une génération en restant sur la page **Exports PDF**.
  - **Vérifications**
    - Conseiller : le statut de ses propres exports évolue sans rechargement complet.
    - Super admin : la page indique de la recharger pour voir les derniers changements.

---

## 9. PDF & exports

### 9.1. Rapport PDF

- **Scénario “dossier riche”**
  - **Étapes**
    1. Sur un candidat avec plusieurs exercices complétés, ouvrir sa page **Synthèse**.
    2. Cliquer sur **“Générer PDF (async)”**.
    3. Ouvrir la page **Exports PDF** (menu conseiller → « PDF générés ») et observer la ligne d’export apparaître.
    4. Attendre le statut `Terminé`.
    5. Télécharger le PDF depuis :
       - le lien “Télécharger” dans la table des exports, ou
       - la page Synthèse (bouton “Télécharger PDF”).
  - **Vérifications**
    - Page de couverture : nom candidat, date, branding.
    - Présence de synthèses pour motivations, valeurs, personnalité, compétences.
    - Page de systémie claire et lisible.

- **Scénario “dossier partiel”**
  - **Étapes**
    1. Générer un PDF pour un candidat avec peu de données.
  - **Vérifications**
    - Le PDF reste lisible et utilise des formulations de fallback (“En cours”, “Non défini”, etc.).

- **Scénario “candidat (talent) déclenche la génération”**
  - **Préconditions**
    - La synthèse est **partagée** par l’expert.
  - **Étapes**
    1. Se connecter en candidat.
    2. Aller sur `/dashboard/candidat/synthesis`.
    3. Cliquer sur **“Générer le PDF (async)”**.
    4. Revenir côté conseiller sur **Exports PDF** (« PDF générés ») et vérifier que la ligne se met à jour en temps réel.
  - **Vérifications**
    - L’export PDF apparaît et passe en `En cours`, puis `Terminé` (ou `Erreur` avec message).
    - Une fois terminé, le candidat peut télécharger le PDF depuis sa page Synthèse.
    - Conseiller : modifier les commentaires partageables ; « Régénérer » apparaît chez le candidat et le conseiller, l'ancien PDF reste téléchargeable.
    - Conseiller : « Désactiver le partage » ; l'ancien lien du PDF renvoie 404 au candidat et reste lisible par le conseiller et l'admin.

- **Confidentialité (essentiel)**
  - **Étapes**
    1. En expert, remplir des **notes internes** sur la synthèse (zone “Notes internes”).
    2. Générer un PDF partageable.
    3. Ouvrir le PDF téléchargé.
  - **Vérifications**
    - Les notes internes n’apparaissent **pas** dans le PDF partageable.

### 9.2. Exports CSV

- Couvert pour l’instant par le test “Usage des exercices” (voir §6.2).

---

## 10. Expérience utilisateur & messages métier

### 10.1. Bannières flash & erreurs

- **Étapes**
  1. Tenter de créer un candidat avec un email déjà utilisé dans l’organisation.
  2. Tenter de créer une organisation avec un slug déjà pris.
  3. Forcer une erreur d’auth (mauvais mot de passe).
- **Vérifications**
  - Chaque action affiche une bannière ou un message clair décrivant le problème.
  - Les messages disparaissent après rechargement ou peuvent être fermés (si prévu).

---

## 11. Parcours particulier (B2C, épic #90)

- **Pré-requis** : `B2C_REGISTRATION_ENABLED=true` (défaut hors production), `STRIPE_ENABLED=true` avec des clés **test** (`sk_test_…`, `whsec_…` de `stripe listen`, voir `STRIPE.md`), `MAIL_PROVIDER=console` (liens lus dans les logs), `node ace db:seed` (organisation plateforme, expert interne `expert.interne@example.fr`, particulier payé et non payé, demande d'accompagnement en attente), un compte super admin.

### 11.1. Inscription et vérification de l'e-mail (#93, #98)

- **Étapes**
  1. `/` → « Commencer gratuitement » → `/inscription` : nom, e-mail, mot de passe, case CGU.
  2. Valider ; suivre l'onboarding ; ouvrir le lien `/auth/verify-email/<token>` lu dans les logs.
- **Vérifications**
  - Compte créé dans l'organisation plateforme, sans conseiller ; bandeau « Confirmez votre adresse » sur l'accueil tant que le lien n'est pas ouvert, puis disparition.
  - Case CGU obligatoire ; e-mail déjà utilisé refusé ; `/inscription` indisponible quand `B2C_REGISTRATION_ENABLED=false`.

- **Changement d'adresse e-mail (tout candidat, B2B comme B2C)**
  - **Étapes**
    1. Particulier non vérifié : bandeau → « Adresse incorrecte ? La corriger » (même lien sur la page de l'offre) ; sinon « Mon profil » → carte « Adresse e-mail ».
    2. Saisir une nouvelle adresse et le mot de passe actuel, envoyer ; annuler la demande ; recommencer.
    3. Ouvrir le lien reçu à la nouvelle adresse.
  - **Vérifications**
    - Mot de passe faux : erreur sous le champ, aucun e-mail ; annuler ne le demande pas.
    - Dès la demande, l'adresse actuelle reçoit un avis où la nouvelle est masquée.
    - Avant le clic : adresse inchangée, « Confirmation en attente pour … » ; après « Annuler la demande », le lien reçu est invalide.
    - Changer ou réinitialiser le mot de passe pendant l'attente annule aussi la demande.
    - Après le clic : compte et fiche portent la nouvelle adresse, vérifiée (bandeau disparu) ; l'ancienne reçoit un second avis, nouvelle adresse masquée.
    - Au plus 5 demandes (refusées comprises) ou renvois de lien par quart d'heure.

- **Adresse mal saisie à l'inscription (#236)**
  - **Étapes**
    1. S'inscrire avec une adresse erronée ; dans l'onboarding, commencer à remplir le profil, puis « La corriger » dans le bandeau.
    2. Saisir la bonne adresse et le mot de passe, fermer la fenêtre, terminer l'onboarding.
    3. Ouvrir le lien reçu à la bonne adresse, puis l'ancien lien.
  - **Vérifications**
    - La saisie de l'onboarding est conservée ; le bandeau annonce la correction en attente.
    - Le premier lien confirme l'adresse, le second est invalide ; le paiement devient possible.

### 11.2. Exercices gratuits et verrouillage (#100, #101)

- **Étapes**
  1. Accueil B2C : Motivations et Valeurs en premier, badge « Gratuit » ; les autres « Inclus dans le forfait ».
  2. Terminer Motivations ; attendre la notification « Votre analyse IA est disponible » et l'ouvrir : l'analyse s'affiche au-dessus de l'exercice (#221). Avec `AI_PROVIDER=none` : « L’analyse IA n’est pas disponible pour le moment », sans notification ; avec une clé Mistral invalide : échec affiché, bouton « Relancer l’analyse », 3 relances au plus (#225).
  3. Ouvrir un exercice du forfait (ex. DISC) et la synthèse.
- **Vérifications**
  - Résultat et analyse IA de Motivations visibles ; exercice du forfait : page bloquée avec la carte « réservé au forfait » et le prix ; synthèse et export PDF refusés.
  - **Contrôle réseau** (onglet Réseau, réponses Inertia `X-Inertia`) : aucune prop ne contient `qualitativeAnalysis` ni `data` d'un exercice verrouillé ; les objets portent `locked: true`.

### 11.3. Paiement du forfait (#102, #104)

- **Étapes**
  1. `stripe listen --forward-to localhost:3333/webhooks/stripe` dans un terminal.
  2. `/dashboard/candidat/offre` : cocher CGV et renonciation au droit de rétractation, « Payer » → Stripe Checkout, carte `4242 4242 4242 4242`, date future, CVC quelconque.
  3. Retour sur `/dashboard/candidat/billing/success`.
- **Vérifications**
  - Flash de succès, tous les exercices débloqués, notification « Vos résultats sont débloqués », analyses IA des exercices déjà complétés lancées (worker `ai`).
  - `stripe listen` montre `checkout.session.completed` → 200 ; `stripe trigger checkout.session.completed` rejoué : 200 sans second effet.
  - E-mail non vérifié ou forfait déjà réglé : paiement refusé avec un message.
  - Page Stripe : carte seulement (Apple Pay / Google Pay possibles selon l'appareil), ni Link ni autre moyen de paiement (#211).
  - Revenir en arrière puis « Payer » de nouveau : même page Stripe, une seule session ouverte dans le tableau de bord (#211).
  - Page de retour (#212) : session expirée dans Stripe → « Ce paiement a été annulé » et « Réessayer le paiement » ; paiement remboursé → « Ce paiement vous a été remboursé » ; jamais « en cours » pour un paiement terminé.
  - Serveur arrêté pendant un paiement, webhook manqué (#212) : après une heure, le balayage (worker `default`, 40e minute) règle ou annule la ligne selon Stripe.
- **Codes promo (#139)** — prérequis : en mode test Stripe, un coupon `-20 %` (durée « une fois ») avec le code promotionnel `BIENVENUE20`, un coupon `100 %` avec le code `OFFERT100`, et un code expiré ou épuisé (date passée ou plafond 1 déjà consommé).
  1. Sur `/dashboard/candidat/offre`, vérifier la mention « Un code promo ? Saisissez-le à l'étape de paiement sécurisé. » (absente si `STRIPE_ENABLED=false`) et l'absence de champ de saisie.
  2. Sur la page Stripe, « Ajouter un code promotionnel » → `BIENVENUE20` : total 39,20 €, payer. Retour : flash de succès, résultats débloqués ; `/dashboard/super-admin/payments` affiche `39,20 €` et « Code BIENVENUE20 · −9,80 € » ; le CA du mois (accueil super admin, page Particuliers) augmente de 39,20 €.
  3. Nouveau particulier, code `OFFERT100` : Stripe termine **sans carte** ; retour avec flash de succès, résultats débloqués, paiement `0 €` « Gratuit · code OFFERT100 · −49 € », CA inchangé. Observer dans `stripe listen` `checkout.session.completed` avec `payment_status: no_payment_required` → 200. Noter si Stripe émet une facture à 0 € (wording de la page de succès à ajuster sinon).
  4. Code expiré ou épuisé : refusé par Stripe sur sa page, le paiement plein tarif reste possible.
  5. Export RGPD du particulier (`/dashboard/candidat/data/export`) : la pièce de paiement porte `discountCents`, `promoCode`, `stripePromotionCodeId`.

### 11.3 bis. Paiement différé

- **Préalable** : la page Stripe ne propose que la carte (#211), dont l'encaissement est immédiat. Le cas n'est donc **pas atteignable** en l'état ; il est couvert par `tests/e2e/specs/particulier/paiement.spec.ts`. À dérouler à la main le jour où un moyen différé (prélèvement SEPA…) est autorisé, avec les IBAN de test de la documentation Stripe (un qui réussit, un qui échoue).
- **Étapes**
  1. Payer avec l'IBAN de test qui réussit ; revenir sur la page de retour avant l'encaissement.
  2. Attendre `checkout.session.async_payment_succeeded` dans `stripe listen`.
  3. Avec un autre particulier, payer avec l'IBAN qui échoue et attendre `checkout.session.async_payment_failed`.
- **Vérifications**
  - Avant l'encaissement : « Votre paiement est en cours de confirmation », exercices du forfait toujours verrouillés.
  - Après le succès : résultats débloqués et notification, sans action du particulier.
  - Après l'échec : paiement « Échoué » côté super admin, exercices verrouillés, nouveau paiement possible.

### 11.4. Remboursement et retrait d'accès (#104, #107)

- **Étapes**
  1. Rembourser le paiement dans le tableau de bord Stripe (ou `stripe trigger charge.refunded` avec le `payment_intent` du paiement).
  2. Ou, en super admin, `/dashboard/super-admin/payments` → « Retirer l'accès » avec un motif.
- **Vérifications**
  - Paiement « Remboursé » (ou « Accès retiré ») ; le particulier reçoit « Votre accès aux résultats a été retiré » ; ses exercices du forfait sont de nouveau verrouillés, le téléchargement PDF renvoie 404.
  - Demande d'accompagnement en attente : clôturée (#212) ; expert déjà assigné : inchangé.
  - Octroi manuel (`/dashboard/super-admin/b2c` → « Ouvrir l'accès ») : mêmes effets qu'un paiement (§ 7.4).

- **Remboursement partiel**
  - **Étapes**
    1. Dans le tableau de bord Stripe, rembourser une partie seulement d'un paiement (par ex. 10 €).
    2. Rembourser ensuite le reste.
  - **Vérifications**
    - Étape 1 : `charge.refunded` → 200, sans effet ; le particulier garde son accès et le paiement reste « Payé », pour son montant d'origine (le montant remboursé ne se lit que dans Stripe).
    - Étape 2 : mêmes effets qu'un remboursement total.

### 11.5. Accompagnement par un expert (#103, #105)

- **Étapes**
  1. Particulier payé : `/dashboard/candidat/accompagnement` → message, disponibilités, « Envoyer ma demande ».
  2. Super admin : § 7.3 (assigner un expert interne, ou refuser avec un motif).
- **Vérifications**
  - Super admins notifiés (id du candidat seulement) ; une seconde demande refusée tant que la première est en attente.
  - Après assignation : « Votre expert : X » sur l'accueil du particulier ; l'expert voit le particulier dans `/dashboard/conseiller` ; après refus : motif affiché, nouvelle demande possible.
  - Candidat non payé : carte « réservé au forfait », dépôt refusé.

  - Désactivation d'un expert : ses candidats sont à réassigner (§ 4.6), et ses conversations retournent dans la file (§ 11.7).

### 11.5 bis. Textes de l'expert dans la synthèse

- **Étapes**
  1. Expert assigné à un particulier au forfait réglé : saisir commentaires partageables et résumé dans la synthèse, sans partager.
  2. Particulier : ouvrir la synthèse, générer et télécharger le PDF.
  3. Expert : « Partager au talent » ; particulier : recharger, générer un nouveau PDF. Puis « Désactiver le partage ».
- **Vérifications**
  - Brouillon : synthèse ouverte, « Aucun commentaire partagé pour le moment. », ni résumé ni commentaires dans la page, les props Inertia (`null`) ou le PDF.
  - Partagée : les deux textes dans la page et dans le nouveau PDF.
  - Partage désactivé : textes de nouveau absents, le premier PDF (sans les textes) est de nouveau proposé, celui qui les contient renvoie 404 au particulier et reste accessible à l'expert.

### 11.5 ter. Plan d'accompagnement d'un particulier (#218)

- **Étapes**
  1. Expert assigné : fiche du particulier → « Ajouter un RDV », avec un exercice gratuit et un exercice du forfait ; laisser verrouillé.
  2. Particulier non payé : ouvrir l'accueil.
  3. Expert : déverrouiller, modifier, puis supprimer l'étape.
  4. Autre expert, non assigné : ouvrir l'URL de la fiche.
- **Vérifications**
  - « Votre feuille de route » affiche date, lieu et consigne ; étape verrouillée non cliquable, catalogue d'exercices complet et inchangé.
  - Étape ouverte : page de l'étape accessible ; l'exercice du forfait reste « Inclus dans le forfait » et refusé par l'URL directe.
  - Une notification par action, une seule si l'étape est ouverte et datée en même temps.
  - Expert non assigné : 404. Sans étape : pas de feuille de route sur l'accueil.

### 11.6. Droits RGPD (#106, #97)

- **Étapes**
  1. Particulier : profil → exporter ses données (ZIP).
  2. Super admin / exploitant : `node ace candidate:export <id> --without-private-notes`, puis `node ace candidate:purge <id>`.
- **Vérifications**
  - `donnees.json` contient `payments`, `expertRequests`, `notes` (partagées) et `advisorPrivateNotes` (ou `null` avec le flag).
  - La purge affiche les demandes supprimées et les paiements conservés anonymisés ; en base, `candidate_payments.employee_id` est `NULL` pour l'ancien particulier.

### 11.7. Chat avec un expert (`CHAT.md`)

- **Préconditions**
  - Un candidat (particulier, payé ou non, ou candidat de cabinet), deux experts internes A et B et l'admin de l'organisation plateforme, chacun dans son navigateur.
- **Étapes**
  1. Candidat : `/dashboard/candidat/chat`, envoyer un message.
  2. A et B : `/dashboard/conseiller/chat`, ouvrir la conversation ; A clique sur « Prendre » (ou répond directement).
  3. A et le candidat s'écrivent, pages ouvertes des deux côtés, sans recharger.
  4. B : recharger la liste, puis coller l'URL de la conversation.
  5. Admin : « Transférer » la conversation à B, puis « Libérer ».
  6. Conseiller d'un cabinet client : ouvrir `/dashboard/conseiller/chat`.
- **Vérifications**
  - Étape 1 : la conversation est dans la « File d'attente » de tous les experts, qui sont notifiés avec l'id du candidat, jamais son nom.
  - Étape 3 : chaque message apparaît chez l'autre en direct. En production, vérifier aussi à travers Caddy, et avec deux instances web s'il y en a.
  - Étape 4 : conversation absente de la liste de B, URL en 404.
  - Étape 5 : après le transfert, B la voit et A ne la voit plus ; après « Libérer », elle revient dans la file. Une conversation qui suit l'expert de la fiche ne se libère pas : elle se transfère.
  - Étape 6 : accès refusé.
  - Message vide impossible à envoyer, 2 000 caractères au plus ; 30 messages par minute et par compte.

---

## 12. Résultats de recette

Une ligne par section déroulée et par version (tag `vX.Y.Z` ou commit). N'inscrire que ce qui a été constaté : une section non déroulée n'a pas de ligne. Résultat : `OK`, `KO` (avec le numéro d'issue) ou `Bloqué` (avec la raison).

| Date | Version | Environnement | Section | Résultat | Testé par | Remarques / issue |
| ---- | ------- | ------------- | ------- | -------- | --------- | ----------------- |
|      |         |               |         |          |           |                   |
