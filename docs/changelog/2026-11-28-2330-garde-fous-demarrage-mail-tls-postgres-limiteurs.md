# 2026-11-28 — Garde-fous de démarrage : mail console, TLS Postgres, endpoints coûteux (#177)

Un oubli de configuration en production mettait des données personnelles et
des jetons de prise de contrôle de compte dans les journaux. La connexion
Postgres ne vérifiait pas le certificat du serveur, et trois endpoints coûteux
n'avaient aucune limite.

- **Mail console refusé en production.** `config/mail.ts` refuse de démarrer
  si `MAIL_PROVIDER` n'est pas `resend` (défaut `console` compris), sauf avec
  le nouveau drapeau `MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true` (tests de fumée de
  la CI). `MAIL_FROM_EMAIL` est exigé au démarrage, plus seulement au premier
  envoi.
- **Sortie console masquée hors développement.** `ConsoleMailProvider`
  passe par le logger Adonis et n'écrit plus que l'adresse réduite
  (`c***@domaine`), le type d'e-mail (`metadata.kind`) et la longueur du texte :
  ni nom, ni sujet (une demande de contact y met le nom), ni corps (« Bonjour
  <nom> », coordonnées, liens à jeton). Le repli « lien d'onboarding lu dans les
  logs » disparaît : la production passe par Resend.
- **Expéditeur unique.** `resolveFromAddress` (`app/services/mail/from_address.ts`)
  remplace les six copies (mot de passe, onboarding, vérification d'e-mail,
  notifications, demandes de contact, alertes équipe). Chaque service garde son adresse de
  repli hors production.
- **TLS Postgres vérifié.** `buildSslConfig` (`app/utils/database_connection.ts`)
  pose `rejectUnauthorized: true` par défaut. Nouvelles variables : `DB_SSL_CA`
  (CA privée en PEM, `\n` acceptés sur une ligne) et
  `DB_SSL_REJECT_UNAUTHORIZED` (`false` seulement pour un Postgres local
  auto-signé ; refusé au démarrage en production avec TLS actif). Les
  paramètres TLS de `DB_URL` (`sslmode`, `sslrootcert`…) sont retirés : `pg` les
  relisait et `sslmode=no-verify` coupait la vérification. Le compose
  (`DB_SSL=false`) n'est pas concerné.
- **Limiteurs par compte.** `throttlePdfExport` (10/min : export et relance de
  la synthèse PDF, côté conseiller et candidat) et `throttleDocumentUpload`
  (10/min, compteur distinct : dépôt de documents côté candidat et conseiller).
  Le dossier ZIP garde le limiteur de #174 (`throttleDossierDownload`, 10/h).
- **Déploiement.** `deploy/.env.example` passe à `MAIL_PROVIDER=resend` (clé
  `change-me-…`). Les jobs CI `smoke-prod-build` et `docker-image` et
  `scripts/smoke_compose_prod.sh` posent le drapeau console.
  `docs/PRODUCTION_CHECKLIST.md`, `docs/DEPLOYMENT.md` et `docs/MAIL.md` sont
  à jour.
- **Tests.** `tests/unit/config/mail.spec.ts` (démarrage refusé avec console ou
  sans `MAIL_FROM_EMAIL`), `tests/unit/services/mail/from_address.spec.ts`,
  `console_mail_provider.spec.ts` (masquage), `database_connection.spec.ts`
  (vérification du certificat par défaut, CA, paramètres TLS de l'URL
  vérifiés de bout en bout avec `pg`, garde de production) et les tests functional 429 des
  deux limiteurs (`tests/functional/security/rate_limiting.spec.ts`).
