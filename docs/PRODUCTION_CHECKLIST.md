# Checklist prod (à compléter au fil des livraisons)

Checklist des points à traiter avant ou pour la mise en production.

## Onboarding & emails

- [x] **Envoi d’email réel** — `MailService` (providers `resend` et `console`) et `OnboardingMailService` envoient les liens d’activation : voir [MAIL.md](MAIL.md). Envoi sans domaine tranché (issue #19) : domaine vérifié chez Resend.
- [ ] **Domaine vérifié chez Resend** — SPF/DKIM (+ DMARC), région EU, puis `MAIL_PROVIDER=resend`, `RESEND_API_KEY`, `MAIL_FROM_EMAIL=no-reply@<domaine>` : voir [MAIL.md](MAIL.md#domaine-vérifié-production-issue-19). Prérequis au démarrage : `MAIL_PROVIDER=console` est refusé en production (#177), sauf `MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true` pour un test de fumée — sortie masquée, aucun lien lisible dans les logs.
- [ ] **(Optionnel) Doublon Employee** — En cas de ré-invitation (même email, pas encore onboardé), éviter de créer un second `Employee` : réutiliser celui existant (recherche par email + organisation) ou documenter le comportement actuel.

## Sécurité & configuration

- [ ] **Secrets et variables d’environnement** — Vérifier que les clés (session, DB, API externes) sont en env et jamais en dur.
- [ ] **HTTPS** — Forcer HTTPS et cookies sécurisés en production.
- [x] **Garde-fous de démarrage (#177)** — le serveur refuse de démarrer en production avec `MAIL_PROVIDER=console` (sauf `MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true`) ou sans `MAIL_FROM_EMAIL` (`config/mail.ts`). À vérifier au déploiement : `MAIL_ALLOW_CONSOLE_IN_PRODUCTION` absent de l'env de production.
- [ ] **TLS Postgres vérifié (#177)** — certificat du serveur vérifié par défaut (`rejectUnauthorized: true`). Neon et Render passent avec les CA publiques ; pour une CA privée, renseigner `DB_SSL_CA` (PEM). `DB_SSL_REJECT_UNAUTHORIZED=false` empêche le démarrage en production ; les paramètres `sslmode`… de `DB_URL` sont ignorés. Après déploiement : `/health` à 200 (une erreur de certificat y apparaîtrait).
- [x] **Endpoints coûteux limités (#177)** — `throttlePdfExport` (export et relance de la synthèse PDF ; le dossier ZIP relève de `throttleDossierDownload`, 10 / heure, #174) et `throttleDocumentUpload` (dépôt de documents), 10 / minute par compte (`start/limiter.ts`).
- [ ] **CORS / CSP** — Ajuster les en-têtes si l’app est consommée par un autre domaine ou intégrée en iframe.
- [ ] **Paiement (épic B2C, `docs/STRIPE.md`)** — `STRIPE_ENABLED=false` tant que les CGV ne sont pas validées ; au passage à `true` : clés live, endpoint webhook et `STRIPE_WEBHOOK_SECRET` renseignés, prix TTC confirmé, test du parcours complet en mode test au préalable.

## Parcours particulier (épic B2C #90, `epics/b2c.md`)

- [ ] **CGU / CGV validées** — relecture juridique de `/cgu` et `/cgv`, identité du vendeur (SIREN, adresse), médiateur de la consommation et politique de remboursement renseignés dans `shared/constants/legal.ts` ; `TERMS_VERSION` incrémentée si les textes changent.
- [ ] **Décisions PO ouvertes** — prix TTC / TVA du forfait (`B2C_RESULTS_PRICE_CENTS`), restitution des notes privées des conseillers dans l'export (`PRIVATE_NOTES_IN_EXPORT`, #97), indexation SEO de `/particuliers` et `/inscription`.
- [ ] **Ouverture des inscriptions** — `B2C_REGISTRATION_ENABLED=true` seulement quand l'épic est complet et recetté ([MANUAL_TESTS.md](MANUAL_TESTS.md) § 11).
- [ ] **Stripe en production** — compte activé, factures configurées, `STRIPE_ENABLED=true`, `STRIPE_SECRET_KEY=sk_live_…`, endpoint `https://<domaine>/webhooks/stripe` abonné aux cinq événements ([STRIPE.md](STRIPE.md)) et `STRIPE_WEBHOOK_SECRET=whsec_…` ; parcours complet rejoué en mode test juste avant.
- [ ] **Équipe interne** — au moins un expert interne invité depuis `/dashboard/super-admin/team` avant d'ouvrir les demandes d'accompagnement.

## Rétention RGPD (écart connu)

- [ ] Les durées publiées sur `/confidentialite` (3 ans, 1 an…) sont des **maximums** : seule la purge des exports PDF est automatique. Prévoir un passage manuel au moins annuel (`node ace candidate:purge <id>` pour les comptes particuliers inactifs depuis 3 ans et les dossiers clos depuis 3 ans, SQL de `docs/RGPD.md` §5 pour les demandes de contact) et vérifier la rétention des journaux (hébergeur, Sentry), jusqu'à l'automatisation (`docs/RGPD.md` §3).

## Qualité & robustesse

- [ ] **Tests** — Ajouter ou compléter les tests (onboarding, super admin, parcours critiques) pour limiter les régressions.
- [x] **Monitoring / erreurs** — Sentry (5xx serveur, jobs en échec définitif et erreurs React via `POST /client-errors`, #178), activé par `SENTRY_DSN` : mise en place et vérification dans [DEPLOYMENT.md](DEPLOYMENT.md#suivi-des-erreurs-sentry). Écran de secours React (`ErrorBoundary`, une par layout, remise à zéro à la navigation).
- [x] **Temps réel web ↔ worker (#172)** — diffusions Transmit relayées par Postgres `LISTEN/NOTIFY` (`TRANSMIT_TRANSPORT=postgres`) : « PDF prêt » et notifications créées par un job arrivent en direct. À vérifier après le premier déploiement : lancer un export PDF, la page **Exports PDF** passe à « prêt » sans recharger ([DEPLOYMENT.md](DEPLOYMENT.md) §0.6).
- [x] **Rate limiting partagé (#172)** — `LIMITER_STORE=database` (table `rate_limits`) : compteurs communs à toutes les instances web et conservés au redémarrage.
- [ ] **Lenteurs** — Pas de suivi des temps de réponse (traces Sentry désactivées pour le quota gratuit).
- [ ] **Logs** — Configurer le niveau de log et la rotation en production.

## Données & performance

- [x] **Pagination** — Listes des candidats, organisations, utilisateurs et exports PDF paginées (25 par page) avec recherche côté serveur (#75). Les notifications ne sont pas listées en entier : la cloche en charge 20 au plus.
- [x] **Sauvegardes** — Scénario 2 : `deploy/backup.sh` + crontab sur la VM ; scénario 1 : `pg_dump` manuel de la base Neon. Procédures dans [DEPLOYMENT.md](DEPLOYMENT.md) §1.5 et §2.6.
- [ ] **Migrations** — Tester les migrations sur une copie de la prod avant déploiement.
- [ ] **E-mails de compte uniques (#169)** — la migration `1791000000007_make_users_email_globally_unique` pose l'index unique `users (lower(email))` et **échoue** (sans rien modifier) s'il existe des adresses portées par plusieurs comptes, casse comprise. Avant de déployer, lancer la détection sur la base de production et dédoublonner à la main (aucun dédoublonnage automatique) :

  ```sql
  SELECT lower(email) AS email, array_agg(id ORDER BY id) AS user_ids,
         array_agg(organization_id ORDER BY id) AS organization_ids
  FROM users
  GROUP BY lower(email)
  HAVING count(*) > 1;
  ```

  Aucune ligne → la migration passe. Sinon, pour chaque adresse, choisir le compte à garder et changer l'adresse des autres (ou les supprimer depuis le back-office s'ils ne portent aucune donnée), puis relancer la requête.

## Fonctionnel

- [ ] **Messages utilisateur** — Vérifier les textes (flash, erreurs, emails) et les faire relire si besoin.
- [ ] **Design / responsive** — Contrôler les écrans clés sur mobile et tablette.
