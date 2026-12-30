# Workflow d'onboarding candidat

Ce document décrit le parcours d’invitation des candidats (talents) : création d’espace, envoi du lien par email, création du mot de passe et accès au dashboard.

---

## Vue d’ensemble

1. **Conseiller / Admin** invite un candidat depuis son espace (bouton « Nouveau Candidat »).
2. Le **système** crée l’employé (Employee), un compte utilisateur (User) et un token d’onboarding, puis envoie le lien d’activation par e-mail.
3. Le **candidat** reçoit un email contenant un lien unique vers une page « Créer votre mot de passe ».
4. Le **candidat** définit son mot de passe, est connecté automatiquement et est redirigé vers le dashboard.
5. Si le candidat n’a pas encore finalisé son profil (`employee.onboarded = false`), il est redirigé vers **l’onboarding** pour compléter ses **données préalables** (profil + CV structuré).
6. Après validation, les données préalables sont **persistées en base** (y compris `experiences`, `educations`, `skills`) et le candidat accède à `/dashboard/candidat`.

---

## Côté conseiller (dashboard)

- **Où** : bouton « Nouveau Candidat », qui ouvre la fenêtre « Inviter un talent ».
- **Données** : nom complet, e-mail (obligatoires).
- **Action** : `POST /dashboard/conseiller/employees` (Inertia, `EmployeesController.storeFromDashboard`).
- **Effets** :
  - Création d’un **Employee** (organisation, conseiller, nom, email, `onboarded: false`, `userId` renseigné après création du User).
  - Création d’un **User** (même organisation, même nom/email, rôle `employee`, mot de passe temporaire hashé, jamais communiqué).
  - Liaison `Employee.userId = User.id`.
  - Création d’un **OnboardingToken** (`OnboardingToken.createForUser` : secret aléatoire envoyé dans le lien, seule son empreinte SHA-256 est stockée ; expiration 7 jours, `used_at: null`).
  - Envoi du lien par `OnboardingMailService.sendSetPasswordLink`, une fois la transaction validée. En développement (`MAIL_PROVIDER=console`), le lien s’affiche dans la console.
- **Message utilisateur** : « Candidat ajouté. Un lien d’activation a été envoyé par email. »
- **Refus** : adresse déjà utilisée par un compte **de la plateforme**, quel que soit le cabinet et sans tenir compte de la casse (`EmailAlreadyUsedException`, 409), ou plus de licence candidat libre. Rien n’est créé.

---

## Côté candidat (lien reçu par email)

### Lien reçu

- **URL** : `{BASE_URL}/onboarding/{token}`
- **Exemple** : `https://app.example.com/onboarding/a1b2c3d4e5...`
- **Méthode** : GET (page publique, pas de connexion requise).

### Page « Créer votre mot de passe »

- **Route** : `GET /onboarding/:token`
- **Contrôleur** : `OnboardingController.show`
- **Page Inertia** : `onboarding/SetPassword`
- **Props** : `token`, `userName`
- **Comportement** :
  - Si token absent / invalide / expiré / déjà utilisé → affichage de la page `onboarding/InvalidToken` (message « Lien invalide » ou « Lien expiré », lien vers `/auth/login`). Le conseil affiché suit l'invité (`#shared/helpers/invitation_audience`, #227) : candidat, membre d'une équipe, ou neutre si le lien est inconnu. Fiche archivée → retour à `/auth/login` avec un message, lien conservé (#213).
  - Sinon : formulaire avec champs « Mot de passe » et « Confirmer le mot de passe » (min. 8 caractères).

### Soumission du mot de passe

- **Route** : `POST /onboarding/:token`
- **Contrôleur** : `OnboardingController.submit`
- **Body** : `password`, `password_confirmation` (validation Vine : min 8 caractères, confirmation identique).
- **Comportement** :
  1. Vérification du token (présent, valide, non expiré, non utilisé).
  2. Hash du mot de passe (scrypt) et mise à jour du `User`.
  3. Marque du token comme utilisé (`used_at` renseigné).
  4. Connexion automatique : `auth.use('web').login(user)`.
  5. Redirection vers l’espace du rôle (`/dashboard/candidat` pour un candidat, `/dashboard/conseiller` pour l’équipe d’un cabinet) avec « Mot de passe créé. Bienvenue ! ».

Après redirection :

- Si `employee.onboarded = false`, le middleware redirige vers `/dashboard/candidat/onboarding`.
- Sinon, le candidat arrive directement sur `/dashboard/candidat`.

---

## Onboarding candidat (données préalables)

### Objectif

Collecter et persister les informations nécessaires à l’accompagnement **avant** d’aborder les exercices :

- Identité / positionnement : `name`, `currentRole`, `targetRole`, `summary`
- CV structuré : `experiences`, `educations`
- Compétences : `skills` (niveau 1–5)

### Routes & contrôleurs

- **Accès onboarding (auth requis)** :
  - `GET /dashboard/candidat/onboarding` → `DashboardController.candidatOnboarding`
  - Rend `inertia/pages/dashboard/employee/onboarding/Onboarding.tsx`

- **Fin de l’onboarding** (formulaire Inertia) :
  - `PUT /dashboard/candidat/onboarding` → `CandidatOnboardingController.complete` : enregistre les données et termine l’onboarding (`CandidatProfileService.updateForUser(…, { forceOnboarded: true })`)
  - Ensuite, le profil se modifie par `PUT /dashboard/candidat/profile` → `AuthController.updateProfileCandidat`, même validation et même service
  - Valide via `app/validators/profile/candidat_profile_update_validator.ts`
  - Persiste `User` + `Employee` + (`Experience` / `Education` / pivot `employee_skills`) selon payload
  - Ne modifie jamais l'adresse e-mail (ni ici ni à `PUT /dashboard/candidat/onboarding`) : elle se change par `POST /dashboard/candidat/profile/email-change` (mot de passe actuel exigé), confirmée par lien. Un particulier non vérifié y accède aussi depuis le bandeau de cette page, sans perdre sa saisie (#236)

### UX (Inertia)

- **Page onboarding** : `inertia/pages/dashboard/employee/onboarding/Onboarding.tsx`
  - Utilise `inertia/components/onboarding/OnboardingFlow.tsx`
  - À la fin, `router.put('/dashboard/candidat/onboarding', ...)` ; le serveur redirige vers `/dashboard/candidat`
  - Envoi refusé (#226) : l'étape 3 et la saisie restent en place. Erreur de validation → `errors`, erreur de domaine sans champ → `useRefusal()`

- **Flow onboarding** : `inertia/components/onboarding/OnboardingFlow.tsx`
  - Étape 1 : écran d’accueil
  - Étape 2 : import CV (OCR Mistral côté serveur, optionnel)
    - Lecture impossible ou vide : `CvImportError` l'explique, l'import peut être relancé et la saisie à la main reste possible
    - Un CV incomplet n'efface pas ce qui était déjà saisi (`mergeExtractedCv`)
    - Revenir à cette étape depuis l'étape 3 conserve la saisie
  - Étape 3 : édition complète via `inertia/components/profile/ProfilePage.tsx` (infos + résumé + exp/formations + skills)

- **Champs à corriger** (#226) : `useProfileReview` + `ProfileIssuesSummary`
  - Une expérience ou une formation commencée mais incomplète, ou sans date lisible, est signalée avant l'envoi (dès l'ouverture après un import de CV) ; les règles sont celles du serveur (`#shared/helpers/employee/career_items`)
  - Le récapitulatif reçoit le focus et est annoncé, l'onglet du premier champ fautif s'ouvre, chaque ligne mène à son champ

### Compte candidat sans fiche

Un compte `employee` sans fiche `Employee` ne peut ouvrir aucune page de l'espace candidat : `CandidateProfileNotFoundError` (404) est rendue par `handler.ts` sur la page `errors/candidate_profile_missing` (déconnexion proposée), sans redirection. Une écriture reçoit l'erreur de domaine habituelle.

### Payload envoyé

Pour éviter les divergences entre onboarding et édition du profil, un helper unique est utilisé :

- `inertia/helpers/candidat_profile_payload.ts` → `candidatProfileUpdatePayload(employee)`

Caractéristiques :

- inclut `experiences/educations/skills` (sans `id`)
- conserve des dates en string côté front (tolérance côté backend sur les formats)

### Persistance & règles (backend)

Dans `CandidatProfileService.updateForUser` (onboarding et profil) :

- **Transaction** uniquement si `experiences` / `educations` / `skills` sont présents dans le payload.
- **Synchronisation “exacte”** par tableau :
  - Si `experiences` est fourni : suppression des expériences existantes du candidat, puis recréation des entrées valides.
  - Idem pour `educations`.
  - Si `skills` est fourni : suppression des pivots `employee_skills`, puis recréation (avec création du `Skill` si besoin).
- **Dates lenient** :
  - formats acceptés : `YYYY-MM`, `YYYY-MM-DD`, `YYYY-MM-01`
  - une entrée commencée mais incomplète, ou à la date illisible, est refusée sous son champ (`experiences.0.startDate`, `careerItemsRule`) ; seule une entrée entièrement vide est ignorée (#226)
- **Champs facultatifs** (`currentRole`, `targetRole`, `summary`) : absent → conservé, vidé → effacé ; le nom ne peut pas être vidé (#226)
- **Compétences** : `findOrCreateSkills` (`#services/skills_catalog_service`) réutilise le catalogue global, puis celles du cabinet, sans tenir compte de la casse ni des espaces
- **Statut onboarding** :
  - à la fin de l’onboarding, `EmployeesService.completeOnboarding` passe la fiche en `onboarded` et `status = active`, seule voie possible depuis cet état.

---

## Modèles et base de données

### Table `onboarding_tokens`

| Colonne      | Type       | Description                                                                 |
| ------------ | ---------- | --------------------------------------------------------------------------- |
| `id`         | integer PK | —                                                                           |
| `user_id`    | integer FK | Référence `users.id` (CASCADE)                                              |
| `purpose`    | string(20) | Usage du lien, voir ci-dessous (`CHECK`)                                    |
| `token`      | string(64) | Empreinte SHA-256 (hex) du secret                                           |
| `new_email`  | string     | Nullable ; nouvelle adresse à confirmer (`email_change` seulement, `CHECK`) |
| `expires_at` | timestamp  | Date d’expiration (création + 7 j)                                          |
| `used_at`    | timestamp  | Nullable ; renseigné après utilisation                                      |
| `created_at` | timestamp  | —                                                                           |

### Usage d'un jeton (`purpose`)

L'usage est fixé à la création (`OnboardingToken.createForUser(userId, { purpose })`, obligatoire) et contrôlé à chaque lecture. Un lien présenté sur la route d'un autre usage est traité comme inconnu et **n'est pas consommé**. Constante `ONBOARDING_TOKEN_PURPOSES` (`app/models/onboarding_token.ts`).

| `purpose`            | Émis par                                                  | Accepté par                                              | Effet                                                |
| -------------------- | --------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------- |
| `activation`         | Invitation (candidat, équipe, organisation) et son renvoi | `/onboarding/:token` (`findForOnboarding`)               | Mot de passe, onboarding du compte, adresse vérifiée |
| `email_verification` | Inscription d'un particulier et renvoi du lien (#98)      | `/auth/verify-email/:token` (`findForEmailVerification`) | Adresse vérifiée                                     |
| `email_change`       | Changement d'adresse (#143)                               | `/auth/verify-email/:token` (`findForEmailVerification`) | Nouvelle adresse appliquée et vérifiée               |

- Un lien d'activation n'est pas accepté sur `/auth/verify-email` : l'y consommer priverait l'invité du choix de son mot de passe, qui vérifie déjà l'adresse.
- Dès qu'un mot de passe est choisi (activation, réinitialisation, changement une fois connecté), les liens d'activation encore actifs du compte sont invalidés et sa demande de changement d'e-mail en cours est annulée, dans la même transaction (`invalidateOnPasswordChange`). Les liens de simple vérification d'adresse sont conservés.
- Jetons antérieurs à la colonne (migration `1791000001770`) : `new_email` renseigné → `email_change` ; compte pas encore activé → `activation` ; compte déjà activé → `email_verification`. Le titulaire d'un compte activé qui voulait changer de mot de passe passe par « Mot de passe oublié ».

### Règles métier

- Un token est **valide** si : `used_at` est null et `expires_at` > maintenant.
- Un token est **one-shot** : après utilisation, il ne peut plus servir.
- Le secret du lien n’est **jamais stocké** (#65) : `token` contient `sha256(secret)`, le secret n’existe que sur l’instance renvoyée par `createForUser` (`plainToken`, pour l’e-mail). `OnboardingTokensService` hache le secret reçu dans l’URL avant la requête.
- Un même `User` peut avoir eu plusieurs tokens (ex. ré-invitation), et plusieurs invitations actives ; la première utilisée invalide les autres.
- Fiche **archivée** avant l’activation (candidat du cabinet, #213) : le lien est refusé sans être consommé, même avec une licence libre, et l’invitation ne peut pas être renvoyée. Il refonctionne après restauration s’il n’a pas expiré.

---

## Envoi d’email (production)

- **Service** : `OnboardingMailService` (`app/services/onboarding_mail_service.ts`), détails dans [MAIL.md](MAIL.md).
- **Production** : envoi réel par Resend, exigé au démarrage. En développement, `MAIL_PROVIDER=console` écrit le lien dans la console.
- **Base URL** : variable d’environnement obligatoire `APP_URL` (`appUrl()`, `#utils/app_url`). Jamais dérivée de la requête : avec `trustProxy`, `Host` / `X-Forwarded-Host` sont fournis par le client et permettraient d’envoyer un lien piégé (#64, test `tests/functional/security/email_links.spec.ts`).

---

## Fichiers principaux

| Rôle                | Fichier                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| Migration           | `database/migrations/1771946200000_create_onboarding_tokens_table.ts`                           |
| Modèle token        | `app/models/onboarding_token.ts`                                                                |
| Validator           | `app/validators/auth/onboarding_set_password_validator.ts`                                      |
| Contrôleur          | `app/controllers/onboarding_controller.ts`                                                      |
| Envoi du lien       | `app/services/onboarding_mail_service.ts`                                                       |
| Fin de l’onboarding | `app/controllers/candidat_onboarding_controller.ts`, `app/services/candidat_profile_service.ts` |
| Création User+token | `app/services/employees_service.ts` (`create`)                                                  |
| Invitation          | `app/controllers/employees_controller.ts` → `storeFromDashboard`                                |
| Pages Inertia       | `inertia/pages/onboarding/SetPassword.tsx`, `InvalidToken.tsx`                                  |
| Routes              | `start/routes/onboarding.ts`                                                                    |

---

## Routes résumées

- `GET  /onboarding/:token` — Affiche la page « Créer votre mot de passe » ou « Lien invalide ».
- GET et POST partagent le quota `throttleOnboarding` (10/min par IP, `start/limiter.ts`).
- `POST /onboarding/:token` — Enregistre le mot de passe, connecte l’utilisateur, redirige vers son espace.

Ces routes sont **publiques** (pas de middleware auth).

Mot de passe oublié ensuite (#68) : `GET/POST /auth/forgot-password` puis
`/auth/password-reset/:token` (`PasswordsController`, lien haché valable 1 h).
Un lien d'onboarding expiré peut aussi être remplacé par ce parcours : il
termine l'onboarding du compte comme le lien d'origine.

---

## Tester l’onboarding

### Tests automatisés

- **Backend (unit)** :

```bash
node ace test --suite=unit
```

- **Frontend Inertia (Vitest)** :

```bash
pnpm test:inertia
```

Tests ajoutés/pertinents :

- `tests/unit/controllers/auth_controller.spec.ts` (sync `experiences/educations/skills`)
- `tests/unit/validators/candidat_profile_update_validator.spec.ts`
- `tests/functional/candidat/onboarding.spec.ts` (dates illisibles refusées, compte sans fiche)
- `tests/inertia/components/onboarding/OnboardingFlow.spec.tsx`, `tests/inertia/components/profile/ProfilePage.spec.tsx`
- `tests/e2e/specs/candidat/onboarding.spec.ts`

### Recette manuelle (checklist)

1. **Inviter un candidat**
   - Depuis le dashboard conseiller : créer un candidat.
   - Récupérer le lien dans la console (développement) ou l’e-mail reçu.

2. **Créer le mot de passe**
   - Ouvrir `GET /onboarding/:token`, définir le mot de passe, valider.
   - Vérifier la redirection vers `/dashboard/candidat`.

3. **Onboarding**
   - Vérifier que tu arrives sur `/dashboard/candidat/onboarding` tant que `onboarded=false`.
   - À l’étape 2 : optionnel, importer un CV (sinon “Saisir manuellement”).
   - À l’étape 3 : compléter/modifier les informations (résumé, expériences, formations, compétences).
   - Cliquer **Sauvegarder**.

4. **Vérifications**
   - Redirection vers `/dashboard/candidat`.
   - Revenir sur le profil candidat (`/dashboard/candidat/profile` ou vue profil) : les données saisies sont présentes.
   - Côté conseiller : la fiche candidat affiche bien expériences/formations/compétences.

5. **Cas limites**
   - Mettre des dates partielles (`YYYY-MM`) : la sauvegarde doit réussir.
   - Ajouter une expérience sans date de début puis sauvegarder : elle est signalée, rien n'est envoyé.
   - Importer un fichier illisible : un message l'explique, la saisie à la main reste possible.
   - Supprimer une expérience dans l’éditeur puis sauvegarder : elle ne doit plus apparaître (sync exacte quand le tableau est envoyé).
