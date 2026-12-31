# RGPD — données des candidats, sous-traitants, droits

Référence opérationnelle pour les traitements de données personnelles de la
plateforme. Les pages publiques `/confidentialite` et `/securite` affichent la
même information depuis `shared/constants/legal.ts` (sous-traitants, durées de
conservation, contact) : **toute modification se fait d'abord dans ce fichier**,
puis ici.

Contact pour l'exercice des droits : `contact@jumpujob.fr`
(`PRIVACY_CONTACT_EMAIL`). Délai de réponse légal : **un mois** (art. 12).

## 1. Avant toute donnée réelle — checklist

- [x] **Mistral : opt-out de l'utilisation des données pour l'entraînement.**
      Fait le 2026-11-30 dans la [console](https://console.mistral.ai/)
      (_Admin / Privacy_ : usage des données pour l'entraînement désactivé).
      Le plan gratuit _Experiment_ de La Plateforme autorise Mistral à
      utiliser les prompts pour améliorer ses modèles, sauf opt-out : à
      revérifier à chaque changement de plan ou de compte (nouvelle clé
      d'organisation), car les pages légales affirment qu'**aucune donnée
      n'est utilisée pour l'entraînement**.
- [ ] **Hébergeur** : renseigner le prestataire et la région (UE) dans
      `SUBPROCESSORS` (`shared/constants/legal.ts`) et dans `SecurityPage.tsx`.
- [ ] **Resend** : vérifier la région du compte (UE ou États-Unis) et mettre à
      jour la localisation dans `SUBPROCESSORS`.
- [ ] **Sentry** (si `SENTRY_DSN` est défini) : organisation créée en **région EU**, stockage des IP désactivé — voir [DEPLOYMENT.md](DEPLOYMENT.md#suivi-des-erreurs-sentry).
- [ ] **Cloudinary** (stockage des fichiers) : région du compte (États-Unis par défaut, UE sur offre payante — issue #24) et localisation à jour dans `SUBPROCESSORS` — voir [DEPLOYMENT.md](DEPLOYMENT.md#stockage-des-fichiers-cloudinary).
- [ ] Mentions légales (`LegalNoticePage.tsx`) : éditeur, hébergeur.
- [ ] **CGU / CGV** (`/cgu`, `/cgv`, #95) : relecture par un conseil juridique,
      identité du vendeur et médiateur de la consommation dans `SELLER_IDENTITY`
      (`shared/constants/legal.ts`), politique de remboursement. **Prérequis à
      `STRIPE_ENABLED=true`** : aucun forfait ne se vend sans CGV publiées.
- [ ] **Stripe** (paiement du forfait particuliers, #102) : compte en mode
      live, région et localisation à jour dans `SUBPROCESSORS`.

## 2. Sous-traitants et flux de données

| Sous-traitant                            | Données                                                                                                                                                                                                               | Depuis                                                                                       | Mesure                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mistral AI** (France)                  | Profil (poste, résumé, compétences, expériences, formations) et réponses aux exercices                                                                                                                                | Serveur : `AnalyzeExerciseQualitativeJob` (queue `ai`)                                       | **Pseudonymisé** : `buildEmployeeAiProfile` n'inclut ni nom ni e-mail, et `pseudonymizeForAi` remplace le nom (complet, prénom, nom) et l'e-mail par `[candidat]` dans tout le texte libre, profil **et** données d'exercice (`shared/helpers/ai/exercise_profile.ts`).                                              |
| **Mistral AI** (France)                  | **CV complet** (OCR `mistral-ocr-latest`) et son texte, pour pré-remplir le profil                                                                                                                                    | Serveur : `POST /dashboard/ai/cv` (`#services/ai_assist_service`)                            | Non pseudonymisable : extraire nom, e-mail et parcours du CV est le but de l'import. Déclenché uniquement par l'utilisateur connecté qui importe son CV. Mistral ne conserve pas le fichier ; après une extraction réussie, le CV d'un candidat est conservé dans **ses documents** (Cloudinary, privé — issue #50). |
| **Mistral AI** (France)                  | Récit libre (cartographie), compétences et poste visé (ciblage)                                                                                                                                                       | Serveur : `POST /dashboard/ai/skill-mapping`, `/dashboard/ai/targets`                        | Récit **pseudonymisé** avec l'identité de l'utilisateur connecté (`pseudonymizeForAi`) ; le ciblage n'envoie aucune donnée identifiante.                                                                                                                                                                             |
| **Resend**                               | Nom, e-mail du destinataire, contenu des e-mails (invitation, notifications, formulaire de contact)                                                                                                                   | Serveur (`app/services/mail/`)                                                               | `MAIL_PROVIDER=console` en dev/test.                                                                                                                                                                                                                                                                                 |
| **Hébergeur du VPS** (à compléter, #231) | Toute la base PostgreSQL                                                                                                                                                                                              | —                                                                                            | Voir [DEPLOYMENT.md](DEPLOYMENT.md).                                                                                                                                                                                                                                                                                 |
| **Cloudinary** (États-Unis par défaut)   | Documents du candidat (CV importé, diplômes…) et synthèses PDF exportées (nom du candidat dans le contenu, jamais dans l'identifiant du fichier)                                                                      | Worker (écriture), serveur (lecture relayée) — `#services/cloudinary_service`                | Fichiers **privés** (`authenticated`) : aucune URL publique, téléchargement relayé par le serveur après contrôle d'accès (URL signée de 5 min). PDF purgés à 30 jours ; documents conservés jusqu'à leur suppression ; tout est effacé par `candidate:purge`. Voir [CLOUDINARY.md](CLOUDINARY.md).                   |
| **Sentry** (région EU)                   | Message et pile d'appels des erreurs 5xx, des jobs en échec et des erreurs de rendu du navigateur (#178), méthode et route, **id** de l'utilisateur                                                                   | Serveur, worker et navigateur via `POST /client-errors` (`#services/error_tracking_service`) | Actif seulement avec `SENTRY_DSN`. `scrubEvent` retire nom, e-mail, IP, cookies, corps de requête et query string, et remplace les jetons des URL par `:token` (`scrubUrl`, #178) ; breadcrumbs `console` écartés ; le payload des jobs n'est jamais envoyé, ni les props des pages React.                           |
| **Google Fonts**                         | Adresse IP du visiteur                                                                                                                                                                                                | Navigateur                                                                                   | Auto-héberger les polices supprimerait ce transfert.                                                                                                                                                                                                                                                                 |
| **Stripe** (Irlande, États-Unis)         | E-mail, montant et identifiant de transaction du forfait particuliers (jamais le nom : seul `customer_email` est transmis, non pseudonymisé) ; données de carte saisies **chez Stripe** uniquement (Checkout hébergé) | Navigateur (page Stripe), serveur (webhook signé — #102, #104)                               | Aucun script Stripe sur notre domaine, donc aucun cookie tiers (CSP et `Permissions-Policy: payment=()` inchangées). Nous ne stockons que le statut, le montant et les identifiants Stripe ; facture émise par Stripe.                                                                                               |

Règle de code : **aucun nom ni e-mail de candidat dans un prompt IA**. Tout
nouvel appel serveur à un fournisseur IA passe ses données par
`pseudonymizeForAi` (test de non-régression dans
`tests/integration/jobs/analyze_exercise_qualitative_job.spec.ts`).

## 3. Durées de conservation

Source : `RETENTION_PERIODS` et `RETENTION_NOTICE` (`shared/constants/legal.ts`).
Les valeurs appliquées par les jobs sont dans `shared/constants/retention.ts`, seule source des durées
automatiques (#195) ; les textes publics et l'e-mail d'avertissement les reprennent.

| Données                                                        | Durée                                                                                                                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dossier candidat d'un cabinet (profil, exercices, notes, plan) | Accompagnement, puis 3 ans après sa fin — **traitement manuel**                                                                                               |
| Comptes utilisateurs des cabinets                              | Contrat, puis 3 ans — **traitement manuel**                                                                                                                   |
| Compte particulier (libre-service) et son dossier              | 3 ans sans connexion ni visite, après un avertissement (`SweepInactiveAccountsJob`), ou dès la demande d'effacement                                           |
| Données de paiement et factures (forfait)                      | 10 ans (art. L123-22 Code de commerce) ; enregistrement anonymisé après effacement du compte                                                                  |
| Demandes de contact (prospection B2B)                          | 3 ans après le dernier message de l'adresse (purge nocturne `PurgeExpiredContactRequestsJob`)                                                                 |
| Liste d'attente des particuliers                               | Comme les demandes de contact, ou dès la demande de retrait ; adresse e-mail seule (`contact_requests`, type `waitlist`), pour prévenir de l'ouverture (#227) |
| Adresses bloquées pour le formulaire de contact                | 3 ans au maximum après le blocage, ou dès sa levée par un super admin (`blocked_contact_emails`, purge nocturne `PurgeExpiredContactBlocksJob`)               |
| Demande d'accompagnement par un expert (B2C)                   | Avec le dossier candidat : supprimée en cascade avec la fiche (`expert_requests`, #103)                                                                       |
| Messages du chat candidat ↔ expert                             | Avec le dossier : supprimés en cascade avec la fiche (`chat_conversations`, `chat_messages`)                                                                  |
| Notifications                                                  | 1 an après leur création, lues ou non (purge nocturne `PurgeExpiredNotificationsJob`), ou avec le compte                                                      |
| Documents du candidat (table `media`, Cloudinary)              | Jusqu'à leur suppression (candidat ou conseiller), celle du dossier ou une demande d'effacement                                                               |
| Exports PDF générés                                            | 30 jours (purge nocturne automatique, `PurgeExpiredPdfExportsJob`)                                                                                            |
| Journaux techniques et de sécurité                             | 1 an                                                                                                                                                          |

### Ce qui est automatique, ce qui reste manuel

**Automatique, chaque nuit** (`start/scheduler.ts`, [QUEUES.md](QUEUES.md)) : comptes particuliers
inactifs, notifications, demandes de contact et liste d'attente, blocages d'adresses, exports PDF.
Les pages publiques le disent (`RETENTION_NOTICE`, `INACTIVE_ACCOUNT_NOTICE`). Journaux applicatifs :
ids et compteurs seulement.

**Manuel** : dossiers et comptes des cabinets (`node ace candidate:purge <id>`, §5 — aucune purge
automatique, c'est un choix), comptes particuliers exclus ci-dessous, rétention des journaux
(hébergeur et Sentry, à vérifier à la mise en production). Un passage au moins annuel est à prévoir
([PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md)).

### Comptes particuliers inactifs (#195)

- **Activité** : `users.last_activity_at`, écrite à la connexion, à l'activation du compte et à la
  réinitialisation du mot de passe, puis au plus une fois par 24 h dans une session ouverte
  (`#services/user_activity_service`). La consultation « en tant que » par un super admin ne compte
  pas. Les comptes antérieurs à la migration ont pris sa date : aucun n'est effacé avant 3 ans à
  partir de la mise en ligne.
- **Avertissement** : 30 jours avant l'échéance, par e-mail (`#services/mail/inactivity_mail_service`).
  `inactivity_warned_at` n'est posé qu'une fois l'e-mail accepté par le fournisseur. Échec d'envoi, ou
  fournisseur qui ne remet rien (`console`) : rien n'est marqué, l'erreur est signalée (`reportError`),
  nouvel essai la nuit suivante, **aucun effacement**.
- **Effacement** (`#services/inactive_accounts_service`) : 3 ans d'inactivité révolus **et**
  avertissement parti depuis 30 jours révolus. Un avertissement de plus de 90 jours ne vaut plus : un
  nouveau part, avec un nouveau délai. Toute connexion ou visite annule le processus, un changement
  d'adresse aussi (l'avertissement est parti à l'ancienne). Les conditions sont relues sous verrou
  dans la transaction de `purgeCandidate`.
- **Périmètre** : rôle candidat, fiche `b2c`, organisation plateforme. Jamais un membre d'équipe, un
  administrateur, un super admin ni un candidat de cabinet.
- **Paiements** : conservés 10 ans, anonymisés (§5). Un forfait réglé n'empêche pas l'effacement.
- **Exclus, à traiter à la main** : compte désactivé ou supprimé logiquement, paiement en attente,
  demande d'accompagnement en attente, expert assigné tant que la fiche n'est ni `completed` ni
  `archived`. Ces comptes ne sont ni avertis ni effacés ; à l'échéance, un signalement par nuit donne
  leur nombre et leurs ids. Clore l'accompagnement (ou la demande) suffit à relancer le processus.

Limite connue : l'acceptation de l'e-mail par le fournisseur ne prouve pas sa réception ; les rejets
ultérieurs (adresse disparue) ne remontent pas dans l'application.

### Demandes de contact et notifications (#195)

Le « dernier contact » est le dernier **message** de l'adresse (`created_at` le plus récent, casse
ignorée) : tant qu'il a moins de 3 ans, tout l'échange est gardé. `updated_at` ne compte pas, il
change quand l'équipe classe la demande. `#services/data_retention_service` supprime par lots de 500,
10 000 lignes au plus par nuit ; le reste part la nuit suivante.

### Cookies

Seul le cookie de session (strictement nécessaire, exempté de consentement)
est posé par la plateforme. Le paiement passe par la page hébergée de Stripe :
aucun script ni cookie tiers sur notre domaine, donc pas de bandeau cookies
tant qu'aucun traceur n'est ajouté [à confirmer juridiquement avec les CGU/CGV].

## 4. Demande d'accès / portabilité (candidat)

**En libre-service (#70).** Le candidat connecté télécharge lui-même la même
archive depuis son profil (« Mes données » → « Télécharger mes données »,
`GET /dashboard/candidat/data/export`, 5 exports par heure) : aucune action de
l'équipe. La procédure ci-dessous reste pour une demande reçue par e-mail ou
un candidat qui n'a plus accès à son compte.

**Candidat archivé (#213).** L'archivage ferme son espace : il n'a plus le
libre-service (export et demande d'effacement), mais garde ses droits. Sa
demande se traite avec les commandes de cette procédure et de celle
d'effacement (`candidate:export`, `candidate:purge`), qui fonctionnent sur une
fiche archivée, sans la restaurer. Un particulier archivé garde sa connexion,
donc le libre-service.

1. Vérifier l'identité du demandeur (réponse depuis l'adresse e-mail du compte).
2. Retrouver l'identifiant de la fiche candidat (`employees.id`) :

   ```sql
   SELECT id, name, email, organization_id FROM employees WHERE email = 'personne@example.com';
   ```

3. Générer l'export :

   ```bash
   node ace candidate:export <employeeId>                 # → tmp/rgpd/Dossier_<Nom>.zip
   node ace candidate:export <employeeId> --out=/chemin/export.zip
   # depuis le build de production :
   node ace.js candidate:export <employeeId>
   ```

   Le ZIP contient le dossier PDF (identique au téléchargement conseiller :
   `profil.pdf`, `resultats/<exercice>.pdf`) et `donnees.json` : fiche,
   compte (sans mot de passe ni jeton : e-mail, rôle, version des CGU acceptée,
   date de vérification de l'e-mail), type de compte (`accountType` : cabinet ou
   particulier) et date de demande d'effacement, compétences, expériences, formations,
   résultats d'exercices bruts (tentative en cours et plan d'action du ciblage compris) et analyses IA, plan d'accompagnement, notes,
   paiements du forfait (#94 : date, montant, statut, identifiants Stripe ;
   #139 : remise, libellé et id du code promo — jamais de numéro de carte,
   Stripe seul les détient), demandes
   d'accompagnement par un expert (#103 : message, disponibilités, statut,
   motif de refus, dates), messages du chat avec l'équipe d'experts (`chatMessages` :
   rôle de l'auteur, texte, date ; jamais le nom de l'expert), synthèses d'accompagnement (`syntheses` ; les notes internes de l'expert
   suivent la politique des notes privées ci-dessous), notifications reçues par
   le compte (`notifications`), liste des documents déposés ; les documents
   eux-mêmes sont dans `documents/<id>_<nom d'origine>`.

4. Transmettre le fichier par un canal sûr, puis **supprimer le ZIP** du
   serveur (`tmp/rgpd/`).

**Notes des conseillers (#97).** `donnees.json` sépare les notes partagées avec
le candidat (`notes`) des notes `private` des conseillers
(`advisorPrivateNotes`). Leur restitution au titre du droit d'accès (art. 15)
contre la protection des appréciations internes est **en cours d'arbitrage**
(PO / juridique, question 9 de l'épic #90) ; avec les experts internes du
parcours B2C, la question porte aussi sur nos propres notes. En attendant,
statu quo : elles sont incluses (`PRIVATE_NOTES_IN_EXPORT`,
`shared/constants/legal.ts`), et `node ace candidate:export <id>
--without-private-notes` les écarte au cas par cas (`advisorPrivateNotes: null`,
`advisorPrivateNotesWithheld` donne leur nombre ; `syntheses[].expertNotesInternal`
est aussi mis à `null`).

**Qui lit une note (#230).** Une note `private` n'est lue, modifiée et supprimée
que par son auteur : ni les autres conseillers, ni l'admin du cabinet, ni le
candidat ne la voient dans l'application (filtre `readableNotesScope` de
`#services/notes_service`, dans la requête). Elle n'entre ni dans le dossier ZIP,
ni dans la synthèse, ni dans les PDF. L'export du droit d'accès ci-dessus la
contient toujours : le formulaire le dit à l'auteur. Quand l'auteur quitte le
cabinet ou ne suit plus le candidat, ses notes privées restent en base telles
quelles, sans que personne ne les lise dans l'application ; elles suivent la durée
du dossier et partent avec lui à la purge. Réinitialiser un exercice détache les
notes privées des autres membres au lieu de les effacer.

**Notes supprimées (#175).** La suppression d'une note par son auteur est
**définitive** (ligne effacée, plus de colonne `deleted_at`) : aucune note
masquée ne reste en base hors de l'export ni au-delà de la durée du dossier.
Les notes « supprimées en douceur » avant #175 ont été effacées par la
migration `1791000001751_hard_delete_notes`.

**Hors export.** La table `ai_generations` (historique des générations IA) a été
supprimée (migration `drop_ai_generations_table`) : il n'y a rien à restituer.
Les identifiants Stripe des paiements sont restitués ; le motif de retrait, la
renonciation à la rétractation et l'auteur de l'octroi manuel (`candidate_payments`)
seront ajoutés avec la branche `fix/b2c-billing`.

**Particuliers (B2C, #101).** L'export n'est **pas expurgé** des résultats
« réservés au forfait » : le droit d'accès (art. 15) porte sur toutes les données
que la personne nous a confiées, y compris ses réponses à un exercice qu'elle n'a
pas encore débloqué. Il n'y a rien à cacher : l'analyse IA d'un exercice
verrouillé n'est jamais produite avant paiement, et les pages du produit, elles,
sont verrouillées côté serveur (`app/mappers/results_access_mapper.ts`).

## 5. Demande d'effacement

### Candidat

**Demande faite depuis l'app (#70).** Le bouton « Demander l'effacement de
mes données » du profil (`POST /dashboard/candidat/data/erasure-request`)
enregistre la date dans `employees.erasure_requested_at` et envoie une
notification (cloche + e-mail) « Demande d'effacement des données — candidat #<employeeId> » à chaque super admin, avec la procédure, et à l'équipe de la
fiche (conseiller actif, sinon admins actifs du cabinet), sans commande
technique (#221). La notification ne porte que l'identifiant et un lien,
jamais le nom ni l'e-mail. Le délai
d'un mois court à partir de cette date. Pour les demandes en attente :

```sql
SELECT id, organization_id, erasure_requested_at
FROM employees
WHERE erasure_requested_at IS NOT NULL
ORDER BY erasure_requested_at;
```

L'identité est déjà établie (le candidat était connecté) : appliquer
directement la commande ci-dessous. Elle supprime la fiche, donc la demande,
ainsi que les notifications liées (`meta.employeeId`).

**Notifications d'équipe (#221).** Aucune ne contient le nom ni l'e-mail d'un
candidat, dans la cloche comme dans l'e-mail : `candidat #<employeeId>` et un
lien (`NOTIFICATION_LINKS`). Celles créées avant #221 (« Exercice terminé
par … », « Analyse IA disponible : … », « Export PDF prêt : … ») ne sont pas
réécrites : elles restent visibles de leur seul destinataire, sans lien, et
partent avec `candidate:purge` puisqu'elles portent `meta.employeeId`. Les
e-mails déjà envoyés restent, eux, dans les boîtes des destinataires.

**Rendez-vous (#237).** Les e-mails au candidat ne citent ni consigne ni note : date, titre
et lieu quand le rendez-vous est pris ou déplacé, date seule pour l'annulation et le rappel
de la veille. Le conseiller n'y lit que `candidat #<id>`. L'export du plan comprend le statut et la date du
rappel (`reminded_for`) ; la purge les supprime avec l'étape. Le fichier `.ics` est
généré à la demande, jamais stocké ni accessible par un lien public ; celui de l'équipe
porte `candidat #<id>`, et le lieu ou le lien du rendez-vous.

```bash
node ace candidate:purge <employeeId>          # affiche ce qui sera supprimé, demande confirmation
node ace candidate:purge <employeeId> --force  # sans confirmation (scripts, shell non interactif)
```

Suppression **définitive**, en une transaction :

- la fiche `employees` et, par `ON DELETE CASCADE` : résultats d'exercices,
  expériences, formations, compétences, notes, étapes du plan / rendez-vous,
  synthèses, exports PDF, demandes d'accompagnement par un expert (#103 : le
  message libre du candidat part avec sa fiche), conversation de chat et ses messages
  (`chat_conversations` / `chat_messages`, voir [CHAT.md](CHAT.md)) ;
- le compte `users` lié s'il a le rôle candidat (`employees.user_id` est en
  `SET NULL`, donc non couvert par la cascade) et, en cascade, ses jetons
  d'onboarding, jetons de réinitialisation de mot de passe et notifications — un compte conseiller/admin n'est jamais
  supprimé par cette commande ;
- les notifications de l'équipe qui portent sur ce candidat
  (`meta.employeeId` : conseillers, super admins, expert interne — y compris
  celles du parcours B2C : demande d'accompagnement, assignation, forfait) ;
- les documents déposés (table `media`, polymorphe donc hors cascade) ;
- après validation de la transaction, les fichiers sur Cloudinary : PDF
  générés (`pdf_exports.file_path`) et documents (`media.cloudinary_public_id`),
  supprimés avec invalidation du cache CDN. Ils sont inscrits **dans la
  transaction** dans l'outbox `pending_file_deletions` (#175) : si Cloudinary
  échoue, le fichier y reste, l'erreur est signalée, et
  `ProcessPendingFileDeletionsJob` (chaque heure) le retente jusqu'à sa
  suppression — la synthèse nominative ne reste plus orpheline une fois la
  ligne `pdf_exports` partie en cascade. La clé attendue d'un export encore en
  cours est inscrite aussi, et gardée 24 h si le fichier est absent : un PDF
  téléversé par un job en vol après la purge est supprimé au passage suivant. Avant de confirmer l'effacement à la
  personne, vérifier `SELECT count(*) FROM pending_file_deletions WHERE attempts > 0`
  (0 attendu, sinon attendre le passage du job ou examiner l'erreur dans
  Sentry ; les lignes à `attempts = 0` sont des clés attendues absentes, retirées
  sous 24 h).

**Conservés, anonymisés** : les paiements du forfait (`candidate_payments`, #94)
sont des pièces comptables gardées 10 ans (art. L123-22 Code de commerce). Leurs
clés `employee_id` et `user_id` sont en `ON DELETE SET NULL` : la ligne survit
sans aucun champ identifiant (montant, statut, dates, identifiants techniques
Stripe seulement). La commande affiche le nombre de paiements ainsi anonymisés
(`paymentsAnonymized`) et de demandes d'accompagnement supprimées
(`expertRequests`).

**Stripe.** Les identifiants `stripe_checkout_session_id` et
`stripe_payment_intent_id` sont conservés avec la ligne de paiement anonymisée
(rapprochement comptable, 10 ans). La purge ne supprime **pas** le client côté
Stripe : le client (qui porte l'e-mail transmis dans `customer_email`) et ses
paiements restent chez Stripe, qui les conserve au titre de ses propres
obligations. Si la personne demande l'effacement, supprimer le client à la main
dans le tableau de bord Stripe (_Clients_ → _Supprimer_) ; Stripe peut conserver
certaines données exigées par la loi. À mentionner dans la réponse.

Restent hors de portée de la commande, à traiter à la main si nécessaire :
les **sauvegardes** de la base (l'effacement y devient effectif à leur
expiration — le mentionner dans la réponse), les e-mails déjà envoyés
(Resend conserve ses logs selon sa propre politique), les logs applicatifs.

### Demande de contact (prospect B2B) et liste d'attente des particuliers

```sql
DELETE FROM contact_requests WHERE lower(email) = lower('personne@example.com');
```

### Répondre

Confirmer l'effacement au demandeur dans le délai d'un mois, en mentionnant
la durée de rétention des sauvegardes.
