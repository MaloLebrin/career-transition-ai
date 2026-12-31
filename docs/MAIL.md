# Emails (abstraction provider-agnostic)

Ce projet utilise une couche d’abstraction pour l’envoi d’emails, afin de pouvoir changer de fournisseur sans toucher au code métier : `console` en développement, **Resend** en production.

---

## Architecture

- **Types & contrat** : `app/services/mail/types.ts`
  - `MailMessage`: structure commune (to/subject/text/html/tags/metadata)
  - `MailProvider`: interface (`send(message)`)

- **Service applicatif** : `app/services/mail/mail_service.ts`
  - Fournit `MailService.send(message)`
  - Choisit un provider via `MAIL_PROVIDER` (défaut: `console`)

- **Provider dev** : `app/services/mail/providers/console_mail_provider.ts`
  - En développement, écrit le destinataire, le sujet et le texte en console ; ailleurs, sortie masquée (voir `MAIL_PROVIDER`)

---

## Env / configuration

Toutes ces variables sont déclarées dans `start/env_schema.ts` et lues via `env.get` : une valeur hors enum (`MAIL_PROVIDER=smtp`, `MAIL_RESEND_TEST_EVENT=foo`) empêche le serveur de démarrer. Elles sont listées (commentées) dans `.env.example`.

### `MAIL_PROVIDER`

- Valeurs supportées actuellement : `console`, `resend`
- Défaut : `console` (si la variable n’est pas définie)
- Production : `resend` exigé au démarrage (#177). `console` n'y est accepté qu'avec `MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true` (tests de fumée)
- Sortie `console` : brute en développement ; ailleurs (test, production), seuls l'adresse réduite à `c***@domaine`, le type d'e-mail (`metadata.kind`) et la longueur du texte sont journalisés (logger Adonis) — ni nom, ni sujet (une demande de contact y met le nom), ni corps (nom, coordonnées, liens porteurs de jetons)

Exemple :

```bash
MAIL_PROVIDER=console
```

### `RESEND_API_KEY` (si `MAIL_PROVIDER=resend`)

Clé API Resend.

```bash
MAIL_PROVIDER=resend
RESEND_API_KEY=xxxx
```

### `MAIL_FROM_EMAIL` / `MAIL_FROM_NAME`

Adresse expéditeur utilisée pour les emails transactionnels.

```bash
MAIL_FROM_EMAIL="no-reply@ton-domaine.fr"
MAIL_FROM_NAME="jumpUjob"
```

Mode **test-first** (sans domaine vérifié) : si `MAIL_FROM_EMAIL` est absent et que `NODE_ENV != production`, l’app utilise un expéditeur de test (`onboarding@resend.dev`), le même pour tous les services mail (#221). En production, `MAIL_FROM_EMAIL` est requis.

### `ADMIN_CONTACT_EMAIL`

Destinataire des demandes de contact et de démo (formulaire public). Défaut : `contact@jumpujob.fr`. Lue à chaque envoi, comme `MAIL_FROM_*`.

```bash
ADMIN_CONTACT_EMAIL="contact@ton-domaine.fr"
```

### `PAYMENT_ALERT_EMAIL` / `EXPERT_REQUEST_ALERT_EMAIL`

Alertes équipe (`TeamAlertMailService`), chacune vers sa propre adresse : `PAYMENT_ALERT_EMAIL` reçoit un e-mail à chaque forfait réglé (webhook ou réconciliation Stripe, pas l'octroi manuel) et un e-mail « Doublon à rembourser » quand un paiement est encaissé alors que l'accès est déjà ouvert (#211), `EXPERT_REQUEST_ALERT_EMAIL` à chaque demande d'accompagnement par un expert. Variable absente ou vide : aucun envoi. Id du candidat seulement, jamais son nom ni son e-mail.

```bash
PAYMENT_ALERT_EMAIL="paiements@ton-domaine.fr"
EXPERT_REQUEST_ALERT_EMAIL="accompagnement@ton-domaine.fr"
```

---

## Utilisation dans le code

### Envoyer un email

Depuis un service / controller :

```ts
import { MailService } from '#services/mail/mail_service'

const mail = new MailService()
await mail.send({
  from: { email: 'no-reply@ton-domaine.fr', name: 'jumpUjob' },
  to: { email: 'user@example.com', name: 'User' },
  subject: 'Sujet',
  text: 'Contenu texte',
  // html: '<p>Contenu HTML</p>', // optionnel
  tags: ['onboarding'],
  metadata: { kind: 'onboarding', userId: 123 },
})
```

### Exemple: onboarding

- `OnboardingMailService` (`app/services/onboarding_mail_service.ts`), injecté dans les services : `sendSetPasswordLink({ user, token })` (candidat) et `sendInviteAdvisorLink({ … })` (équipe). Le lien est bâti sur `APP_URL`, jamais passé en paramètre.
- `sendOnboardingEmail(user, token)` (`app/services/onboarding_notify_service.ts`) n’est qu’un raccourci ancien vers `sendSetPasswordLink`.

### E-mails transactionnels existants

| Service                                          | Message                                                                                                                                                           | Lien (toujours bâti sur `APP_URL`, #64)                                                                                       |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `#services/onboarding_mail_service`              | Création de mot de passe, invitation d'un conseiller                                                                                                              | `/onboarding/:token` (`OnboardingToken`, usage `activation`, haché, 7 j)                                                      |
| `#services/mail/password_mail_service`           | Lien « mot de passe oublié », confirmation de changement (#68)                                                                                                    | `/auth/password-reset/:token` (`PasswordResetToken`, haché, 1 h)                                                              |
| `#services/mail/email_verification_mail_service` | Confirmation de l'adresse e-mail d'un particulier (#98), envoyée à l'inscription et sur demande depuis l'espace candidat                                          | `/auth/verify-email/:token` (`OnboardingToken`, usage `email_verification`, haché, 7 j, un seul lien actif par compte)        |
| `#services/mail/email_verification_mail_service` | Changement d'adresse (#143), conseiller ou candidat : lien à la nouvelle adresse et avis à l'actuelle dès la demande, second avis à l'ancienne après confirmation | `/auth/verify-email/:token` (`OnboardingToken`, usage `email_change`, `new_email` renseigné)                                  |
| `#services/mail/notification_mail_service`       | Notifications (étapes, analyses, demandes RGPD…)                                                                                                                  | `meta.href` de la notification (`NOTIFICATION_LINKS`, #221) ; rien n'est envoyé à un compte désactivé ou supprimé entre-temps |
| `#services/mail/contact_request_mail_service`    | Demandes de contact et de démo (formulaire public)                                                                                                                | —                                                                                                                             |
| `#services/mail/contact_request_mail_service`    | Liste d'attente des particuliers (#227) : adresse transmise à l'équipe, confirmation à l'inscrit avec le contact pour la faire retirer                            | —                                                                                                                             |
| `#services/mail/team_alert_mail_service`         | Alertes à l'équipe : forfait réglé, doublon à rembourser, demande d'accompagnement                                                                                | Aucun envoi si la variable d'adresse est vide                                                                                 |
| `#services/mail/inactivity_mail_service`         | Avertissement avant l'effacement d'un compte particulier inactif (#195) ; jamais compté comme envoyé si le fournisseur ne remet rien (`MailService.canDeliver`)   | `/auth/login`                                                                                                                 |

Un échec d'envoi du lien de vérification **n'annule pas l'inscription** (`EmailVerificationService.sendLinkSafely` : log + `reportError`) ; le candidat redemande le lien depuis le bandeau de son accueil (5 / 15 min par compte, demandes de changement d'adresse comprises).

Changement d'adresse (`EmailVerificationService.requestEmailChange`) :

- le mot de passe actuel est contrôlé dans le service, avant la disponibilité de la nouvelle adresse ; refusé, ni jeton ni e-mail ;
- si le lien ne part pas, la demande est annulée et personne n'est prévenu ; côté conseiller, le nom modifié dans le même envoi n'est pas enregistré non plus (`AuthService.updateProfile`), et la saisie reste dans le formulaire ;
- changer ou réinitialiser le mot de passe du compte annule la demande en cours : le lien déjà envoyé devient invalide ;
- les deux avis masquent la nouvelle adresse (`redactAddress`) ;
- l'avis de demande (`sendEmailChangeRequestedNotice`) indique comment annuler ; son échec est journalisé et remonté (`reportError`), sans bloquer la demande.

---

## Ajouter un nouveau provider (guide)

1. Créer un provider qui implémente `MailProvider` :
   - ex: `app/services/mail/providers/<provider>_mail_provider.ts`
2. Implémenter `send(message: MailMessage): Promise<void>` (appel SDK provider)
3. Câbler le provider dans `app/services/mail/mail_service.ts` :
   - ajouter un nouveau `MailProviderName`
   - gérer `MAIL_PROVIDER=<provider>`
4. Ajouter/adapter les tests (mocks, non-régression)

Objectif : le code métier (onboarding, notifications, etc.) ne dépend jamais d’un SDK provider.

---

## Provider Resend

- **Provider** : `app/services/mail/providers/resend_mail_provider.ts`
- **SDK** : `resend`
- **Env** : `MAIL_PROVIDER=resend`, `RESEND_API_KEY`, `MAIL_FROM_EMAIL` (+ optionnel `MAIL_FROM_NAME`)

### Notes d’implémentation

- `tags: string[]` est mappé vers les tags Resend sous la forme `{ name: 'tag', value: <tag> }`.
- `metadata` est envoyé via un header `X-Mail-Metadata` (JSON stringify) pour du tracing simple.

### Test emails en développement (Resend)

Pour tester sans impacter la réputation du domaine, le provider supporte un mode de routage vers les adresses de test Resend:

- `MAIL_RESEND_TEST_MODE=true` active le mode test (uniquement hors production).
- `MAIL_RESEND_TEST_EVENT=delivered|bounced|complained|suppressed` choisit le scénario.
- `MAIL_RESEND_TEST_TO=<adresse>` permet de forcer une adresse de test exacte (prioritaire).
- `MAIL_RESEND_TEST_FROM=<adresse>` permet de forcer l’expéditeur de test (sinon `onboarding@resend.dev`).

Exemple:

```bash
MAIL_PROVIDER=resend
MAIL_RESEND_TEST_MODE=true
MAIL_RESEND_TEST_EVENT=delivered
# ou MAIL_RESEND_TEST_TO=delivered+onboarding@resend.dev
```

Comportement:

- En mode test, le destinataire réel est remplacé par une adresse `@resend.dev`.
- En mode test, l’expéditeur est aussi remplacé par une adresse de test `@resend.dev` pour éviter les erreurs de domaine non vérifié.
- Le provider génère un label à partir de `metadata.kind` quand possible (ex: `delivered+onboarding@resend.dev`).
- Le scénario `suppressed` utilise `suppressed@resend.dev` (sans label).
- Par défaut, hors production (`development`/`test`), le mode test est activé si `MAIL_RESEND_TEST_MODE` n’est pas défini.

Référence Resend: [Send Test Emails](https://resend.com/docs/dashboard/emails/send-test-emails)

---

## Domaine vérifié (production, issue #19)

Sans domaine vérifié, Resend n'envoie qu'à l'adresse de ton propre compte : les testeurs ne reçoivent ni lien d'onboarding ni notification. La cible de production est donc **un domaine à soi (~7 €/an) vérifié chez Resend**.

1. Acheter le domaine chez un registrar (OVH, Gandi, Cloudflare…).
2. Resend → **Domains → Add domain**, région **EU (`eu-west-1`)** (données hébergées dans l'UE, cf. [RGPD.md](RGPD.md)). Un sous-domaine d'envoi (`mail.<domaine>`) isole la réputation d'envoi du domaine principal.
3. Chez le registrar, créer les enregistrements DNS affichés par Resend : **DKIM** (TXT `resend._domainkey`), **SPF** (MX + TXT sur le sous-domaine `send`). Ajouter un **DMARC** (`_dmarc`, TXT `v=DMARC1; p=none;`) : recommandé, il améliore la délivrabilité.
4. Attendre le statut **Verified** (quelques minutes à quelques heures), puis créer une clé API (_Sending access_, limitée au domaine).
5. Variables de production (`/opt/stacks/jumpujob/.env` sur le serveur, [DEPLOYMENT.md](DEPLOYMENT.md) §2.4) :

   ```bash
   MAIL_PROVIDER=resend
   RESEND_API_KEY=re_xxx
   MAIL_FROM_EMAIL=no-reply@<ton-domaine>
   MAIL_FROM_NAME="jumpUjob"
   ADMIN_CONTACT_EMAIL=contact@<ton-domaine>
   ```

6. Vérifier : créer un candidat test depuis l'UI super admin → l'e-mail d'onboarding arrive, expédié par `MAIL_FROM_EMAIL` (le provider Resend transmet l'expéditeur du message tel quel).

**Garde au démarrage** (`config/mail.ts`) : en production, le serveur refuse de démarrer si `MAIL_FROM_EMAIL` manque, si `MAIL_PROVIDER` n'est pas `resend` (sauf `MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true`, #177), et, avec `resend`, si `RESEND_API_KEY` manque ou si l'expéditeur est encore en `@resend.dev` (domaine non vérifié). Message : `Mail : … (voir docs/MAIL.md)`. L'expéditeur est résolu par une seule fonction, `resolveFromAddress` (`app/services/mail/from_address.ts`), partagée par tous les services mail, sans repli propre à un service (#221).

**Plus de repli sans domaine en production** (#177) : `MAIL_PROVIDER=console` écrivait destinataires et liens valides dans les logs de l'hébergeur et les breadcrumbs Sentry. Il est refusé au démarrage ; avec `MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true` (tests de fumée), la sortie est masquée et aucun lien n'est récupérable.

---

## Tests

### Unit tests

Commande :

```bash
node ace test --suite=unit
```

Test existant :

- `tests/unit/services/onboarding_notify_service.spec.ts` (vérifie que l’envoi onboarding passe par la couche mail)

### Stratégie de test recommandée

- **Mock du provider** : instancier `new MailService(fakeProvider)` dans les tests ciblés si besoin.
- **Ne pas tester les SDKs** dans les tests unit : tester plutôt que `MailService.send()` appelle bien le provider avec le bon `MailMessage`.
