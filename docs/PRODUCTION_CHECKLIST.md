# Mise en production : checklist

À suivre pour publier la version en attente, puis activer le paiement et ouvrir les inscriptions des particuliers. L'installation et l'exploitation du serveur sont dans [DEPLOYMENT.md](DEPLOYMENT.md).

Ordre : [1. Avant de publier](#1-avant-de-publier) → [2. Publier](#2-publier) → [3. Après la publication](#3-après-la-publication) → [4. Activer le paiement](#4-activer-le-paiement) → [5. Ouvrir les inscriptions](#5-ouvrir-les-inscriptions-des-particuliers). Publier avec `STRIPE_ENABLED=false` d'abord : un problème de version et un problème de paiement se traitent alors séparément.

## 1. Avant de publier

Sur le VPS, dans `/opt/stacks/jumpujob`, en root (`sudo -s`).

- [ ] **Sauvegarde copiée hors machine.** `./backup.sh` affiche le chemin du dump ; le copier ailleurs. `deploy.sh` en refait un avant les migrations, mais il reste sur le serveur. Avoir testé une restauration au moins une fois ([DEPLOYMENT.md §2.6](DEPLOYMENT.md#26-sauvegardes)).
- [ ] **`deploy.sh` à jour.** Il ne se met pas à jour seul : comparer avec [`deploy/deploy.sh`](../deploy/deploy.sh) et le recopier s'il a changé ([§2.3](DEPLOYMENT.md#23-fichiers-de-la-stack)).
- [ ] **`.env` complété.** `ADMIN_EMAIL` est désormais exigé par `seed` : y mettre l'adresse du super admin **existant** ([§3.3](DEPLOYMENT.md#33-rotation-des-secrets)). `MAIL_ALLOW_CONSOLE_IN_PRODUCTION` doit être absent.
- [ ] **Requêtes de contrôle** ci-dessous, en lecture seule. Ouvrir une console : `docker compose exec postgres psql -U jumpujob jumpujob` (valeurs de `DB_USER` et `DB_DATABASE`).

### Adresses e-mail portées par plusieurs comptes (#169)

**Bloquant** si la migration `1791000000007` n'est pas encore passée : elle échoue sans rien modifier tant qu'il reste des doublons.

```sql
SELECT lower(email) AS email, array_agg(id ORDER BY id) AS user_ids,
       array_agg(organization_id ORDER BY id) AS organization_ids
FROM users
GROUP BY lower(email)
HAVING count(*) > 1;
```

Aucune ligne : rien à faire. Sinon, choisir le compte à garder et changer l'adresse des autres.

### Organisations au nom en double (#269)

Non bloquant. Rien n'est renommé ni fusionné et ces organisations restent modifiables ; seuls les **nouveaux** doublons sont refusés. Les renommer à la main si elles prêtent à confusion.

```sql
SELECT LOWER(BTRIM(name)) AS nom, COUNT(*) AS total,
       ARRAY_AGG(id ORDER BY id) AS ids, ARRAY_AGG(name ORDER BY id) AS noms
FROM organizations
GROUP BY 1 HAVING COUNT(*) > 1
ORDER BY 1;
```

### Candidats archivés (#276)

Dès la publication, un candidat de cabinet déjà archivé **ne peut plus se connecter** et ne reçoit plus de notification. Aucune donnée n'est supprimée et restaurer la fiche rend l'accès. Prévenir les cabinets concernés, ou restaurer avant la publication les fiches qui doivent garder leur accès. Les particuliers ne sont pas concernés.

```sql
SELECT o.name AS cabinet, e.id AS fiche, e.user_id AS compte
FROM employees e
JOIN organizations o ON o.id = e.organization_id
WHERE e.status = 'archived' AND e.account_type <> 'b2c' AND e.deleted_at IS NULL
ORDER BY o.name, e.id;
```

### Fiches sans conseiller actif (#277)

Dès la publication, un conseiller ne voit que **ses** candidats : ces fiches ne sont plus visibles que de l'administrateur du cabinet.

```sql
SELECT o.name AS cabinet, e.id AS fiche, e.status,
       CASE WHEN e.advisor_id IS NULL THEN 'aucun conseiller'
            WHEN u.disabled_at IS NOT NULL THEN 'conseiller désactivé'
            ELSE 'compte supprimé, d''un autre cabinet ou d''un autre rôle' END AS motif
FROM employees e
JOIN organizations o ON o.id = e.organization_id
LEFT JOIN users u ON u.id = e.advisor_id
WHERE NOT o.is_platform
  AND (u.id IS NULL
       OR u.disabled_at IS NOT NULL
       OR u.deleted_at IS NOT NULL
       OR u.organization_id <> e.organization_id
       OR u.role NOT IN ('admin', 'advisor', 'expert'))
ORDER BY o.name, e.id;
```

Un cabinet **sans administrateur actif** ne pourrait plus atteindre ces fiches. Lister ces cabinets et nommer un administrateur depuis `/dashboard/super-admin/users` :

```sql
SELECT o.id, o.name
FROM organizations o
WHERE NOT o.is_platform
  AND NOT EXISTS (
    SELECT 1 FROM users u
    WHERE u.organization_id = o.id AND u.role = 'admin'
      AND u.disabled_at IS NULL AND u.deleted_at IS NULL
  )
ORDER BY o.name;
```

### Analyses remplacées par un texte de substitution (#273)

Pour information : la migration `1791000001870` retire ce texte ; ces analyses deviennent « indisponibles » et peuvent être relancées si l'IA est configurée.

```sql
SELECT count(*) FROM exercise_results
WHERE qualitative_analysis = 'Analyse indisponible : aucun fournisseur IA configuré (voir AI_PROVIDER et les clés API).';
```

## 2. Publier

- [ ] CI verte sur `main` et image publiée (Actions → **Docker**).
- [ ] `pnpm release feat --dry-run`, puis `pnpm release feat`. **Le tag met en production** ([§3.1](DEPLOYMENT.md#31-publier-une-version)).
- [ ] Suivre le job `deploy`. Les migrations sont appliquées automatiquement, worker arrêté, après le dump. Si elles échouent, l'ancienne version reste en service. Si `/health` échoue ensuite, il n'y a **pas** de retour automatique.

**Retour arrière** : redéployer la version précédente ne défait pas les migrations. Plusieurs transforment des données sans retour possible (`1791000001751` efface les notes déjà supprimées, `1810` renumérote les étapes, `1841` repasse en onboarding les invités non activés, `1870` retire les textes de substitution). Pour revenir aux données d'avant, il faut restaurer le dump, en perdant ce qui a été saisi depuis.

## 3. Après la publication

- [ ] Contrôles de [DEPLOYMENT.md §2.5](DEPLOYMENT.md#25-vérifier) : `/health`, logs, `migration:status`, connexion, e-mail reçu, export PDF qui passe à « prêt » sans recharger.
- [ ] Fiches sans conseiller : dans chaque cabinet concerné, l'administrateur les retrouve par le filtre « Sans conseiller actif » de la liste des candidats et les confie à un membre.
- [ ] Rejouer la requête des candidats archivés et répondre aux candidats qui signalent un accès coupé.
- [ ] Erreur de test reçue dans Sentry ; supervision externe de `/health` ; sauvegarde nocturne planifiée et copiée hors machine.

## 4. Activer le paiement

### Prérequis

- [ ] **CGU et CGV** validées par un conseil juridique ; identité du vendeur (SIREN, adresse), médiateur et politique de remboursement renseignés dans `shared/constants/legal.ts` ; `TERMS_VERSION` incrémentée si les textes changent.
- [ ] **Prix TTC confirmé** (`B2C_RESULTS_PRICE_CENTS`, 4900 par défaut) et TVA tranchée.
- [ ] **Recette en mode test, hors production** ([STRIPE.md](STRIPE.md#en-local)) : [MANUAL_TESTS.md](MANUAL_TESTS.md) § 11.3 et 11.4, **code promo à 100 % compris**. Ce parcours n'a jamais été joué avec un vrai compte Stripe : les tests automatisés passent par une passerelle simulée.

### Dans Stripe, en mode live

- [ ] Compte activé, informations légales et factures configurées.
- [ ] **Carte** activée dans les moyens de paiement, sinon aucune session ne peut être créée. Apple Pay et Google Pay s'activent ou se désactivent au même endroit.
- [ ] Endpoint `https://<domaine>/webhooks/stripe` abonné à cinq événements : `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`.
- [ ] Coupons et codes promo recréés : ils ne passent pas du mode test au mode live.

### Paiements créés avec des clés de test

Seulement si la production a déjà tourné avec une clé `sk_test_…`. La clé live ne connaît pas ces sessions : chaque paiement `pending` serait signalé en erreur à chaque balayage horaire.

```sql
SELECT id, status, created_at FROM candidate_payments
WHERE provider = 'stripe' AND stripe_checkout_session_id LIKE 'cs_test_%'
ORDER BY id;
```

Après une sauvegarde, annuler ceux qui attendent :

```sql
UPDATE candidate_payments SET status = 'canceled', updated_at = now()
WHERE provider = 'stripe' AND status = 'pending'
  AND stripe_checkout_session_id LIKE 'cs_test_%';
```

Une ligne `paid` de cette liste ouvre un accès jamais encaissé et compte dans le chiffre d'affaires : la retirer depuis `/dashboard/super-admin/payments` si ce n'était qu'un essai.

### Activer

- [ ] Dans `/opt/stacks/jumpujob/.env` :

  ```bash
  STRIPE_ENABLED=true
  STRIPE_SECRET_KEY=sk_live_…
  STRIPE_WEBHOOK_SECRET=whsec_…       # celui de l'endpoint live
  PAYMENT_ALERT_EMAIL=<adresse suivie> # forfaits réglés et doublons à rembourser
  ```

  La production **accepte** une clé `sk_test_…` sans avertir : relire la valeur.

- [ ] `docker compose up -d`, puis `docker compose ps` et les logs : avec une clé absente ou mal formée, le serveur refuse de démarrer (`Stripe : …`). Pour refermer le paiement : `STRIPE_ENABLED=false` et la même commande.
- [ ] Une fois un compte particulier disponible (§5), un achat réel : accès ouvert, événement `checkout.session.completed` en 200 dans Stripe, e-mail reçu sur `PAYMENT_ALERT_EMAIL`, paiement visible dans `/dashboard/super-admin/payments`. Le rembourser ensuite dans Stripe : l'accès se referme.

## 5. Ouvrir les inscriptions des particuliers

- [ ] Recette complète du parcours : [MANUAL_TESTS.md](MANUAL_TESTS.md) § 11.
- [ ] Au moins un expert interne invité depuis `/dashboard/super-admin/team`, pour répondre aux demandes d'accompagnement ; `EXPERT_REQUEST_ALERT_EMAIL` renseigné.
- [ ] `B2C_REGISTRATION_ENABLED=true` dans `.env`, puis `docker compose up -d`.

## Suivi et décisions ouvertes

- [ ] **Rétention RGPD.** Automatique chaque nuit (#195) : comptes particuliers inactifs (3 ans, avertissement 30 jours avant), notifications (1 an), demandes de contact (3 ans), blocages d'adresses, exports PDF. À prévoir à la main au moins une fois par an ([RGPD.md](RGPD.md) §3 et §5) : dossiers et comptes de cabinet échus, comptes particuliers exclus (accompagnement, demande ou paiement en cours, compte désactivé), rétention des journaux (serveur, Sentry). À la mise en ligne : vérifier que le worker tourne et que les trois tâches apparaissent dans `node ace queue:scheduler:list`.
- [ ] **Notes privées dans l'export RGPD** (`PRIVATE_NOTES_IN_EXPORT`, #97) : décision à prendre.
- [ ] **Indexation** : `SEO_INDEXING=false` tant que les points P0 de [SEO_AUDIT.md](SEO_AUDIT.md) ne sont pas clos.
- [ ] **Contestations bancaires** : l'application n'en est pas prévenue, à surveiller dans Stripe ([STRIPE.md](STRIPE.md#support-107)).
