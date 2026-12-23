# Déploiement — procédure pas à pas

Runbook de mise en production (analyse des options dans [hosting.md](hosting.md)) :

- **Scénario 2 — beta fermée** : une VM (Oracle Always Free ou VPS ≈ 3–6 €/mois) en `docker-compose` complet (Postgres + web + worker + Caddy), toujours allumée.

Sommaire :

0. [Préparer le repo (obligatoire, une fois)](#0-préparer-le-repo-obligatoire-une-fois)
1. [Scénario 1 — retiré](#1-scénario-1--retiré)
2. [Scénario 2 — VM docker-compose](#2-scénario-2--vm-docker-compose-beta-fermée)
3. [Exploitation : mise à jour, rollback, sauvegardes, secrets](#3-exploitation)
4. [Incidents courants](#4-incidents-courants)
5. [Référence : variables d'environnement de production](#5-référence--variables-denvironnement-de-production)

---

## 0. Préparer le repo (obligatoire, une fois)

Sans ces correctifs, **aucun déploiement ne fonctionne** (détails et preuves dans [hosting.md §1.7 et §3.2](hosting.md#17-bug-bloquant-découvert--le-build-de-prod-ne-rend-aucune-page)). Faire une branche, appliquer, vérifier (`pnpm typecheck && node ace test && pnpm test:inertia && node ace build`), merger sur `main`.

### 0.1 Chemins SSR et manifest Vite (bloquant : 500 sur toutes les pages)

`config/inertia.ts` :

```ts
ssr: {
  enabled: true,
  bundle: 'ssr/ssr.js', // relatif à la racine de l'app (= build/ en prod)
},
```

`config/vite.ts` :

```ts
manifestFile: 'public/assets/.vite/manifest.json',
```

### 0.2 Connection string + SSL configurable (bloquant docker-compose)

`start/env.ts` — remplacer le bloc base de données par :

```ts
DB_URL: Env.schema.string.optional(),
DB_HOST: Env.schema.string.optional({ format: 'host' }),
DB_PORT: Env.schema.number.optional(),
DB_USER: Env.schema.string.optional(),
DB_PASSWORD: Env.schema.string.optional(),
DB_DATABASE: Env.schema.string.optional(),
DB_SSL: Env.schema.boolean.optional(),
```

`config/database.ts` — connexion `postgres` :

```ts
const dbUrl = env.get('DB_URL')
// Certificat vérifié (#177) : `buildSslConfig` de app/utils/database_connection.ts
const ssl = env.get('DB_SSL', true)
  ? { rejectUnauthorized: env.get('DB_SSL_REJECT_UNAUTHORIZED', true), ca: env.get('DB_SSL_CA') }
  : false

postgres: {
  client: 'pg',
  connection: dbUrl
    ? { connectionString: dbUrl, ssl }
    : {
        host: env.get('DB_HOST'),
        port: env.get('DB_PORT'),
        user: env.get('DB_USER'),
        password: env.get('DB_PASSWORD'),
        database: env.get('DB_DATABASE'),
        ssl,
      },
  migrations: { naturalSort: true, paths: ['database/migrations'] },
},
```

Règle : `DB_URL` **ou** le jeu `DB_*`, jamais un mélange partiel. `DB_SSL=false` uniquement pour un Postgres local/conteneur sans TLS. Le certificat du serveur est vérifié (#177) : CA publique de Node par défaut (Neon, Render), `DB_SSL_CA` (PEM) pour une CA privée ; `DB_SSL_REJECT_UNAUTHORIZED=false` seulement pour un Postgres local auto-signé. Les paramètres TLS de `DB_URL` (`sslmode`, `sslrootcert`…) sont retirés avant `pg` (ils primaient sur l'objet `ssl`, `sslmode=no-verify` coupait la vérification) : seules les variables `DB_SSL*` décident. En production, `DB_SSL_REJECT_UNAUTHORIZED=false` avec TLS actif empêche le démarrage (`config/database.ts`).

### 0.3 Sortir le seed de comptes de la migration (bloquant : `migration:run` exige `ADMIN_PASSWORD`)

`database/migrations/1778062253238_create_seed_users_table.ts` — vider `up()` et `down()` (garder le fichier : il est déjà enregistré dans les bases de dev) :

```ts
export default class extends BaseSchema {
  async up() {} // seed déplacé dans database/seeders/admin_seeder.ts
  async down() {}
}
```

Le super admin est créé par `admin_seeder.ts` (idempotent, lit `ADMIN_PASSWORD`) : `node build/bin/console.js db:seed --files database/seeders/admin_seeder`. Le second compte en dur (« Pleiade Consulting ») se crée depuis l'UI super admin, pas par migration.

> ✅ Appliqué (issue #10).

### 0.4 Chemin des jobs de queue indépendant du `cwd`

`config/queue.ts` :

```ts
import app from '@adonisjs/core/services/app'
// …
locations: [app.makePath(app.inProduction ? 'app/jobs/**/*.js' : 'app/jobs/**/*.ts')],
```

### 0.5 Route de santé

`start/routes/public.ts` — **hors** du groupe `guest` :

```ts
import { HealthChecks } from '@adonisjs/core/health'
import { DbCheck } from '@adonisjs/lucid/database'
import db from '@adonisjs/lucid/services/db'

const healthChecks = new HealthChecks().register([new DbCheck(db.connection())])

router.get('/health', async ({ response }) => {
  const report = await healthChecks.run()
  return report.isHealthy ? response.ok(report) : response.serviceUnavailable(report)
})
```

> ✅ Appliqué (issue #12) : `start/health.ts` + `HealthChecksController`. La réponse est filtrée (`app/utils/health_report.ts`) : `isHealthy`, `status`, `finishedAt` et le nom/statut de chaque check — ni `debugInfo`, ni message d'erreur `pg` (loggé côté serveur en cas de 503).

### 0.6 Reverse proxy, SSE keep-alive, rate limiting

`config/app.ts` (objet `http`) : `trustProxy: () => true` — l'app n'est jamais exposée sans proxy dans les deux scénarios ; les liens d'onboarding passent alors en `https://`.

`config/transmit.ts` : `pingInterval: '30s'`.

#### Temps réel entre web et worker (Transmit, #172)

Le navigateur tient sa connexion SSE (`/__transmit/events`) avec le process **web**, alors que les jobs du **worker** diffusent (`broadcastPdfExportUpdatedToUsers`, `NotificationService.notify`). Sans bus, ces événements n'atteignaient jamais le navigateur. `TRANSMIT_TRANSPORT=postgres` (défaut) relaie chaque `transmit.broadcast()` par Postgres `LISTEN/NOTIFY` (`app/utils/postgres_transmit_transport.ts`, canal `transmit_broadcast`) :

- **une connexion Postgres de plus par process** (web, worker), hors pool Lucid et hors transaction ; rien à installer ni à superviser en plus de la base ;
- valable aussi entre **plusieurs instances web** (chat, notifications) ;
- connexion d'écoute coupée (redémarrage de Postgres) ou base pas encore prête au démarrage : reconnexion à délai croissant (1 s → 30 s, une seule tentative par palier même sous trafic, chaque tentative bornée à 5 s), canaux ré-écoutés, diffusions en échec rejouées dès la connexion suivante ; avertissements `Transmit (postgres)` dans les logs ;
- une commande ace qui ne diffuse rien (`migrate`, `candidate:purge`…) n'ouvre pas de connexion d'écoute, et son arrêt n'attend jamais une connexion en cours ;
- charge > ~7,9 Ko (limite de `NOTIFY`) : relais abandonné et journalisé, la donnée reste visible au rechargement ;
- **pas de pooler en mode transaction** (PgBouncer `transaction`, port « pooled » de Neon) devant cette connexion : `LISTEN` exige une session. Le compose de prod se connecte directement au Postgres.

`TRANSMIT_TRANSPORT=none` : diffusion locale seulement (tout en un process, `QUEUE_DRIVER=sync`). `memory` : tests uniquement.

Pourquoi pas Redis : un service de plus sur la VM (mémoire, persistance, mises à jour, supervision) et deux dépendances (`ioredis`, `@adonisjs/redis`) pour un volume de quelques messages par minute ; Postgres porte déjà la queue et suffit. Redis redevient pertinent au-delà d'une machine ou pour des charges > 8 Ko : `@adonisjs/transmit/transports` fournit `redis()`, à brancher dans `transmitTransport()`.

Avec ce `trustProxy`, `request.ip()` renvoie l'entrée la plus à **gauche** de `X-Forwarded-For`, écrite par le client : elle ne sert à aucune décision de sécurité. Le rate limiting (ci-dessous) utilise `clientIp()` (`app/utils/client_ip.ts`), soit l'entrée la plus à **droite**, celle que le proxy (Caddy) réécrit. Un seul proxy doit donc se trouver devant l'app ; avec deux proxys chaînés (ex. CDN devant Caddy), la clé deviendrait l'IP du premier proxy et tous les clients partageraient un compteur.

#### Rate limiting des endpoints publics

`@adonisjs/limiter` (issue #23), limites définies dans `start/limiter.ts` :

| Route                     | Limite                                   | Clé                     |
| ------------------------- | ---------------------------------------- | ----------------------- |
| `POST /auth/login`        | 5 / minute                               | IP + e-mail (normalisé) |
| `POST /auth/register`     | 3 / heure                                | IP                      |
| `POST /contact-requests`  | 3 / heure (2 e-mails Resend par demande) | IP                      |
| `POST /onboarding/:token` | 10 / minute                              | IP                      |

Endpoints coûteux (#177), clé = compte (appliqués après `auth()`) : `throttlePdfExport` (10 / minute : `POST …/synthesis/pdf` conseiller et candidat, relance `POST …/synthesis/pdf/:exportId/retry` ; le dossier ZIP `GET …/employees/:id/dossier` a son propre limiteur, `throttleDossierDownload`, 10 / heure, #174) et `throttleDocumentUpload` (10 / minute, compteur distinct : `POST …/documents` conseiller et candidat — le plafond `MAX_CANDIDATE_DOCUMENTS` se contournait en déposant puis supprimant). La liste complète des limiteurs est dans `CLAUDE.md`.

Au-delà : 429 avec `Retry-After` et `X-RateLimit-*`. Une requête Inertia reçoit à la place un redirect back (303) avec `flash.error` et `errors.rateLimit` (`app/exceptions/handler.ts`). Store `database` (`LIMITER_STORE=database`, défaut, `config/limiter.ts`, #172) : compteurs dans la table `rate_limits` (migration `1791000000009_create_rate_limits_table`), partagés par toutes les instances web et conservés au redémarrage ; toutes les 5 minutes, suppression des lignes expirées depuis plus d'une heure (une ligne expirée peut donc rester ~65 minutes, sans effet sur le décompte). Clé de `throttleLogin` : IP + SHA-256 de l'e-mail saisi, jamais l'adresse en clair (colonne `varchar(255)`). `LIMITER_STORE=memory` : compteurs propres au process, remis à zéro au redémarrage (dépannage seulement). En test, `limiter.clear()` vide la table avant chaque test functional (`tests/bootstrap.ts`).

### 0.7 Dockerfile et entrypoint (scénario 2)

> ✅ Appliqué (issue #14) : image construite et démarrée à chaque PR par le job CI `docker-image` (`migrate` → `seed` → `server`, `/health` 200, utilisateur `node`, HEALTHCHECK `healthy`) ; garde statique `tests/unit/hygiene/dockerfile.spec.ts`.

`Dockerfile` : stage `builder` (`pnpm install` complet + `node ace build`), puis stage `runner` qui ne contient que `build/` — il embarque son `package.json` et son `pnpm-lock.yaml` — et ses dépendances de production, dans `/app` (même installation que le job `smoke-prod-build`). Le stage `runner` fixe `NODE_ENV=production HOST=0.0.0.0 PORT=8080`, tourne en `USER node` et déclare un `HEALTHCHECK` (`wget` sur `/health`, `start-period` 40 s). Le build Alpine passe sans outillage natif : plus aucune dépendance à compiler (`better-sqlite3` a disparu, `@google/genai`, inutilisé, est retiré).

`docker/entrypoint.sh` — quatre modes, tous en `exec` (node est le PID 1 et reçoit `SIGTERM`) :

| Mode                | Commande                                                    | Usage                                                      |
| ------------------- | ----------------------------------------------------------- | ---------------------------------------------------------- |
| `server` (défaut)   | `node bin/server.js`                                        | web, **sans migration**                                    |
| `worker`            | `node ace.js queue:work --queue=default,ai,pdfs,analytics`  | worker de queues                                           |
| `migrate`           | `node ace.js migration:run --force`                         | one-shot, avant `server`/`worker`                          |
| `seed`              | `node ace.js db:seed --files database/seeders/admin_seeder` | one-shot, super admin (idempotent, exige `ADMIN_PASSWORD`) |
| `migrate-and-serve` | `migration:run --force` puis `node bin/server.js`           | hébergeurs sans pré-déploiement (Render Free)              |

`RUN_MIGRATIONS_ON_BOOT=true` transforme `server` en `migrate-and-serve` (filet Render, jamais dans le compose de prod). L'entrypoint ignore son propre chemin s'il le reçoit en argument (`dockerCommand` de Render ne remplace que le `CMD`).

Les migrations ne tournent plus à chaque boot du web : elles deviennent une étape explicite (`migrate`) de la procédure de mise à jour. Pour une autre commande ace (rollback…), contourner l'entrypoint : `docker run --rm --entrypoint node <image> ace.js <commande>`.

Vérification locale (Postgres accessible, fichier `.env` de prod) :

```bash
docker build -t career-transition-ai .
docker run --rm --network host --env-file .env career-transition-ai migrate
docker run --rm --network host --env-file .env career-transition-ai seed
docker run -d --name jumpujob --network host --env-file .env career-transition-ai   # server
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/health         # 200
docker exec jumpujob id -un                                                         # node
docker inspect -f '{{.State.Health.Status}}' jumpujob                               # healthy (~30 s)
```

### 0.8 CI : publier l'image sur GHCR (scénario 2)

Fait : `.github/workflows/docker.yml`, job `build-push`. Chaque push sur `main` dont la CI passe publie `ghcr.io/malolebrin/career-transition-ai:<sha>` et `:latest` (`linux/amd64`), **sans rien déployer**. Le job `deploy` du même workflow met en production sur un tag `v*` (§2.8).

Si plusieurs merges s'enchaînent, seule l'image du plus récent est garantie : relancer le run manquant avant de taguer un commit intermédiaire.

### 0.9 Métadonnées de version

Fait : `package.json` porte `"packageManager": "pnpm@10.18.3"` et `"engines": { "node": ">=24.0.0" }` ; `.env.example` est complet et démarre tel quel (`TZ=Europe/Paris`), `.env.production.example` sert de modèle de prod (voir §5).

---

## 1. Scénario 1 — retiré

L'ancien scénario Render Free + Neon (blueprint `render.yaml`) a été retiré : le seul déploiement supporté est la VM docker-compose du §2.

---

## 2. Scénario 2 — VM docker-compose (beta fermée)

Durée : ~1 h (hors attente de capacité Oracle). Prérequis : §0 mergé, image publiée sur GHCR (§0.8).

### 2.1 Obtenir la VM

**Option A — Oracle Cloud Always Free (0 €)**

1. <https://cloud.oracle.com> → compte Free (CB demandée, non débitée). Home region **Frankfurt** ou **Paris**.
2. Compute → **Create instance** : image **Ubuntu 24.04 (aarch64)**, shape **VM.Standard.A1.Flex**, **2 OCPU / 12 Go** (plafond Free depuis juin 2026), boot volume 50 Go, clé SSH.
   Si « Out of capacity » : réessayer à d'autres heures ou retenter avec 1 OCPU / 6 Go ; des scripts de relance existent (voir hosting.md).
3. Réseau : VCN → Security List → **Ingress** : TCP 80 et 443 depuis `0.0.0.0/0`. Puis **sur la VM**, Oracle bloque aussi en iptables :
   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
4. Pour éviter la récupération « idle » (7 jours < 20 % CPU/RAM/réseau) : le worker et Postgres suffisent rarement. Passer le compte en **Pay As You Go** (reste 0 € dans les limites Free et supprime cette règle) ou accepter le risque.

**Option B — VPS (netcup ≈ 3,35 €/mois, Hetzner CX23 ≈ 5,5 €/mois)** : Ubuntu 24.04, 2 Go RAM minimum, région DE/FR, clé SSH. Firewall du fournisseur : 22, 80, 443.

### 2.2 Préparer l'hôte

```bash
ssh ubuntu@<IP>
sudo apt update && sudo apt -y upgrade
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker
# swap 1 Go (indispensable sur 2 Go de RAM)
sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
# mises à jour de sécurité automatiques
sudo apt -y install unattended-upgrades && sudo dpkg-reconfigure -plow unattended-upgrades
mkdir -p ~/jumpujob && cd ~/jumpujob
```

Nom d'hôte sans domaine : `<IP avec des tirets>.sslip.io`, ex. `129-146-10-20.sslip.io` (résout vers `129.146.10.20`). Vérifier : `dig +short 129-146-10-20.sslip.io`.

### 2.3 Fichiers de déploiement (`~/jumpujob/`)

> ✅ Versionnés dans [`deploy/`](../deploy/) (issue #16) et démarrés à chaque PR par le job CI `docker-image` (`scripts/smoke_compose_prod.sh` : migrate/seed, `/health` en HTTPS via Caddy, app sans volume, `backup.sh`).

Copier le dossier sur l'hôte, puis remplir `.env` :

```bash
scp -r deploy/ <user>@<hôte>:~/jumpujob        # ou git clone + cp -r deploy ~/jumpujob
cd ~/jumpujob && cp .env.example .env && chmod 600 .env
# remplacer chaque change-me-… ; APP_DOMAIN=<ip-avec-tirets>.sslip.io
```

| Fichier        | Rôle                                                                                                                                                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compose.yml`  | `postgres` (volume `pgdata`, healthcheck), `migrate` et `seed` (profil `ops`, one-shot), `jumpujob-app` (healthcheck `/health`), `worker`, `caddy` (80/443). `restart: unless-stopped`, `mem_limit` et `NODE_OPTIONS` par service. |
| `Caddyfile`    | TLS automatique sur `APP_DOMAIN` (Let's Encrypt, repli ZeroSSL), `reverse_proxy jumpujob-app:8080` avec `flush_interval -1` (SSE Transmit).                                                                                        |
| `.env.example` | Variables du compose (`APP_IMAGE`, `APP_DOMAIN`) et de l'application (validées contre `start/env_schema.ts` par `tests/unit/config/env_schema.spec.ts`).                                                                           |
| `backup.sh`    | `pg_dump` compressé dans `backups/`, rotation 14 jours (§2.6).                                                                                                                                                                     |

**Aucun volume dans `jumpujob-app` ni `worker`** : les fichiers vont sur Cloudinary (`CLOUDINARY_*`, voir [Stockage des fichiers](#stockage-des-fichiers-cloudinary)). Web et worker n'ont pas de disque commun ; seuls Postgres et les certificats de Caddy sont persistés. Le HEALTHCHECK HTTP de l'image est désactivé sur `worker`, `migrate` et `seed`, qui ne servent pas de HTTP.

`APP_IMAGE` : l'image publiée sur GHCR (§0.8), ou en attendant une image construite sur l'hôte (`docker build -t jumpujob:local .` depuis le repo, puis `APP_IMAGE=jumpujob:local`). Si le repo GHCR est privé : `echo <PAT read:packages> | docker login ghcr.io -u malolebrin --password-stdin`.

### 2.4 Premier démarrage

```bash
cd ~/jumpujob
docker compose pull
docker compose up -d postgres
docker compose run --rm migrate         # migrations (one-shot)
docker compose run --rm seed            # super admin (idempotent)
docker compose up -d                    # jumpujob-app, worker, caddy
docker compose ps                       # tous "healthy"/"running"
docker compose logs -f jumpujob-app worker       # pas de "No jobs found for locations", pas de E_MISSING_ENV
```

### 2.5 Vérifier

```bash
H=https://129-146-10-20.sslip.io
curl -s -o /dev/null -w "%{http_code}\n" $H/health         # 200
curl -sI $H/ | grep -i strict-transport                    # HSTS présent
curl -s $H/ | grep -o '<title[^<]*'                        # titre SSR
```

Puis, dans le navigateur, le parcours complet : connexion super admin → organisation → conseiller → candidat → lien d'onboarding (`docker compose logs jumpujob-app | grep onboarding`) → exercice → vérifier dans `docker compose logs worker` le job `ai` → export PDF → `completed` → téléchargement (PDF écrit par le worker sur Cloudinary, relayé par le web). Dérouler la checklist de [hosting.md §3.3](hosting.md#33-checklist-post-déploiement).

### 2.6 Sauvegardes (obligatoire pour une beta)

`~/jumpujob/backup.sh` (versionné dans `deploy/`) : `pg_dump` via `docker compose exec`, gzip dans `backups/`, rotation 14 jours ; il affiche le chemin du dump et échoue si le fichier est vide. Copie hors machine : décommenter la ligne `rclone` (Cloudflare R2 ou Backblaze B2, 10 Go gratuits). Planifier :

```bash
(crontab -l 2>/dev/null; echo "15 3 * * * $HOME/jumpujob/backup.sh >> $HOME/jumpujob/backups/backup.log 2>&1") | crontab -
```

Tester la **restauration** une fois :

```bash
docker compose exec -T postgres createdb -U jumpujob jumpujob_restore
gunzip -c backups/<fichier>.sql.gz | docker compose exec -T postgres psql -U jumpujob jumpujob_restore -q
docker compose exec -T postgres psql -U jumpujob jumpujob_restore -c 'select count(*) from users;'
docker compose exec -T postgres dropdb -U jumpujob jumpujob_restore
```

Les PDF sont sur Cloudinary (purge nocturne à 30 jours) et régénérables : pas sauvegardés.

### 2.7 Variante sans IP publique : Tailscale Funnel

Sur la VM (ou une machine maison) : `curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up`, activer **HTTPS certificates** et **Funnel** dans la console Tailscale (DNS → MagicDNS/HTTPS, puis Access controls → `nodeAttrs funnel`). Retirer le service `caddy` du compose, publier `jumpujob-app` sur `127.0.0.1:8080` (`ports: ['127.0.0.1:8080:8080']`) puis :

```bash
sudo tailscale funnel --bg 8080
# → https://<machine>.<tailnet>.ts.net (ports possibles : 443, 8443, 10000)
```

Beta 100 % privée (≤ 3 utilisateurs) : `sudo tailscale serve --bg 8080` à la place, et inviter les testeurs sur le tailnet.

### 2.8 VPS partagé et mise en production par tag

La production tourne sur un VPS qui héberge aussi d'autres applications, derrière un proxy partagé. `pnpm release` (§3.0) pose un tag `vX.Y.Z` ; le job `deploy` de `.github/workflows/docker.yml` attend l'image du commit, puis lance `deploy.sh <sha>` en SSH sur l'adresse publique du VPS.

```
GitHub Actions ──(SSH, port 22, clé d'hôte connue d'avance)──▶ VPS
  ssh deploy-jumpujob@VPS <sha>  ──ForceCommand──▶  sudo /opt/stacks/jumpujob/deploy.sh <sha>
```

**Ce que fait [`deploy.sh`](../deploy/deploy.sh)** ; chaque étape en échec arrête tout et fait échouer le job :

1. Valide le SHA et prend un verrou.
2. Récupère `compose.yml`, `Caddyfile` et `backup.sh` au même SHA, puis tire l'image. Jusqu'ici rien n'a changé sur le serveur.
3. Fait un dump de la base (`backup.sh`), arrête le worker et lance les migrations. En cas d'échec, les anciens fichiers reviennent, le worker redémarre et l'ancienne version reste en service.
4. Relance la stack et attend que `/health` réponde et que le worker tourne (180 s).
5. Écrit la version en service dans `.env` (`APP_IMAGE`) et `.image_tag`, la précédente dans `.image_tag.previous`.

**Cohabitation.** Le projet Compose s'appelle `jumpujob` et le service web `jumpujob-app`. Ne pas le renommer en `app` ou `web` : sur le réseau du proxy, le nom du service est un nom DNS, et deux applications du même nom se partageraient les visiteurs. Les limites mémoire de la stack totalisent environ 1,7 Go : vérifier `free -h` avant l'installation.

#### Mise en place (une fois)

1. **Fichiers**, dans un dossier que seul root modifie :

   ```bash
   sudo install -d -o root -g root -m 755 /opt/stacks/jumpujob
   # depuis un clone du dépôt
   sudo install -o root -g root -m 755 deploy/deploy.sh /opt/stacks/jumpujob/deploy.sh
   sudo install -o root -g root -m 600 deploy/.env.example /opt/stacks/jumpujob/.env
   sudo install -o root -g root -m 644 deploy/compose.vps.example.yml /opt/stacks/jumpujob/compose.vps.yml
   ```

   Remplir `.env` (chaque `change-me-…`), avec `APP_DOMAIN` égal au domaine public. Décommenter `COMPOSE_FILE` et `PROXY_NETWORK` ; ce dernier est le nom du réseau Docker du proxy (`docker network ls`).

   `deploy.sh` ne se met pas à jour tout seul : après une modification, le recopier à la main.

2. **Proxy partagé** : faire pointer le DNS du domaine sur le VPS, puis ajouter une route vers `http://jumpujob-app:8080`. Avec Caddy :

   ```
   jumpujob.fr {
   	encode zstd gzip
   	reverse_proxy jumpujob-app:8080 {
   		flush_interval -1
   	}
   }
   ```

   Avec un autre proxy : transmettre `Host`, `X-Forwarded-Proto` et l'IP du visiteur en dernière position de `X-Forwarded-For` (elle sert de clé au rate limiting, §0.6), et désactiver le buffering pour les SSE.

3. **Utilisateur `deploy-jumpujob`**, hors du groupe `docker`. Un utilisateur par application : la clé de l'une ne peut pas déployer l'autre.

   ```bash
   sudo adduser --disabled-password --gecos "" deploy-jumpujob
   sudo install -d -m 700 -o deploy-jumpujob -g deploy-jumpujob /home/deploy-jumpujob/.ssh
   ssh-keygen -t ed25519 -N "" -C github-actions-deploy-jumpujob -f ~/.ssh/jumpujob_deploy   # sur votre poste
   ```

   `/home/deploy-jumpujob/.ssh/authorized_keys` (propriétaire `deploy-jumpujob`, mode 600) :

   ```
   restrict ssh-ed25519 AAAA… github-actions-deploy-jumpujob
   ```

   Pas de filtre `from=` : les runners GitHub n'ont pas d'adresse fixe. La protection vient de la clé et du `ForceCommand` ci-dessous.

   `sudo visudo -f /etc/sudoers.d/jumpujob-deploy` :

   ```
   deploy-jumpujob ALL=(root) NOPASSWD: /opt/stacks/jumpujob/deploy.sh
   ```

   `/etc/ssh/sshd_config.d/51-jumpujob-deploy.conf`, puis `sudo sshd -t && sudo systemctl reload ssh` :

   ```
   Match User deploy-jumpujob
       ForceCommand sudo -n /opt/stacks/jumpujob/deploy.sh "$SSH_ORIGINAL_COMMAND"
       AuthenticationMethods publickey
       PermitTTY no
       AllowTcpForwarding no
       AllowAgentForwarding no
       AllowStreamLocalForwarding no
       PermitTunnel no
       X11Forwarding no
   ```

   Vérification depuis votre poste, par l'adresse publique : `ssh -i ~/.ssh/jumpujob_deploy -o IdentitiesOnly=yes deploy-jumpujob@<ip> id` doit répondre `[deploy] ERREUR : SHA attendu…`.

4. **GitHub** → Settings → Environments → `production` : n'autoriser que les tags `v*`, puis ajouter les secrets.

   | Secret               | Valeur                                                                                                             |
   | -------------------- | ------------------------------------------------------------------------------------------------------------------ |
   | `DEPLOY_SSH_KEY`     | clé **privée** `~/.ssh/jumpujob_deploy` : `gh secret set DEPLOY_SSH_KEY --env production < ~/.ssh/jumpujob_deploy` |
   | `DEPLOY_HOST`        | adresse IP publique du VPS                                                                                         |
   | `DEPLOY_KNOWN_HOSTS` | `<ip> ssh-ed25519 AAAA…`, d'après `/etc/ssh/ssh_host_ed25519_key.pub` sur le VPS                                   |

   Variable facultative `DEPLOY_USER` (défaut `deploy-jumpujob`). Si la clé d'hôte du VPS change (réinstallation), mettre `DEPLOY_KNOWN_HOSTS` à jour, sinon le déploiement est refusé.

5. **Image** : après la première publication, vérifier dans _Packages_ que le paquet est public. S'il est privé, connecter root avec un token classic `read:packages` : `sudo docker login ghcr.io -u <compte>`.

6. **Première version** : `pnpm release feat`, puis, une fois le déploiement vert, créer le super admin :

   ```bash
   cd /opt/stacks/jumpujob && sudo docker compose run --rm seed
   ```

7. **Sauvegarde quotidienne** : `sudo crontab -e`, puis `15 3 * * * /opt/stacks/jumpujob/backup.sh >> /opt/stacks/jumpujob/backup.log 2>&1`. La copie hors machine reste à configurer (§2.6).

#### Retour arrière

Actions → **Docker** → _Run workflow_ avec le tag précédent comme ref, ou sur le VPS :

```bash
sudo /opt/stacks/jumpujob/deploy.sh "$(sudo cat /opt/stacks/jumpujob/.image_tag.previous)"
```

Les migrations ne reculent pas : si la version fautive a supprimé ou renommé une colonne, restaurer le dump pris juste avant le déploiement (`backups/`, §2.6).

---

## 3. Exploitation

### 3.0 Publier une version

```bash
pnpm release fix               # v1.4.0 → v1.4.1 (ou patch)
pnpm release feat              # v1.4.0 → v1.5.0 (ou minor)
pnpm release major             # v1.4.0 → v2.0.0
pnpm release 1.6.0             # un numéro précis
pnpm release fix --commit <sha>  # un autre commit de main que le dernier
pnpm release fix --dry-run     # affiche la version et les notes, ne crée rien
```

`scripts/release.mjs` pose le tag `vX.Y.Z` sur `origin/main`, depuis n'importe quelle branche, puis crée la Release GitHub (`gh` connecté requis) avec des notes tirées des commits et des fiches `docs/changelog/`. Il demande confirmation (`--yes` pour la sauter).

**Le tag met en production** sur le VPS (§2.8). Suivi : Actions → **Docker**.

`release.mjs` et `release_notes.mjs` sont communs à plusieurs dépôts ; les réglages de celui-ci sont dans `scripts/release_config.mjs`.

### 3.1 Mettre à jour à la main (VM sans déploiement par tag)

**Le tag ne déploie rien** : aucun workflow ne l'écoute tant que la publication de l'image (§0.8) n'est pas en place. Mettre ensuite le serveur à jour à la main (§3.1).

`release.mjs` et `release_notes.mjs` sont communs à plusieurs dépôts ; les réglages de celui-ci sont dans `scripts/release_config.mjs`.

### 3.1 Mettre à jour (scénario 2)

```bash
cd ~/jumpujob
./backup.sh                                  # toujours avant une migration
docker compose pull
docker compose run --rm migrate
docker compose up -d jumpujob-app worker              # recrée uniquement ce qui a changé
docker compose ps && curl -s -o /dev/null -w "%{http_code}\n" https://<hôte>/health
docker image prune -f
```

Épingler une version plutôt que `latest` : `APP_IMAGE=ghcr.io/malolebrin/career-transition-ai:<sha complet>` dans `.env`.

### 3.2 Rollback à la main

Sur le VPS partagé, passer par `deploy.sh` (§2.8, « Retour arrière »).

```bash
# 1. revenir à l'image précédente
sed -i 's#^APP_IMAGE=.*#APP_IMAGE=ghcr.io/malolebrin/career-transition-ai:<sha précédent>#' .env
docker compose up -d jumpujob-app worker
# 2. si la migration livrée doit être annulée (et seulement si elle est réversible)
docker compose run --rm --entrypoint node jumpujob-app ace.js migration:rollback --force --batch=<n-1>
# 3. sinon : restaurer la sauvegarde faite en 3.1
```

### 3.3 Rotation des secrets

- `ADMIN_PASSWORD` : changer la valeur, puis `docker compose run --rm seed`.
- `APP_KEY` : changer = **déconnecte tout le monde** (sessions et cookies signés). À faire hors heures d'usage.
- `MISTRAL_API_KEY`, `RESEND_API_KEY` : changer la valeur puis `docker compose up -d jumpujob-app worker`.

### 3.4 Logs et supervision

- Scénario 2 : `docker compose logs -f --tail=200 jumpujob-app worker` ; limiter la taille dans `/etc/docker/daemon.json` : `{"log-driver":"json-file","log-opts":{"max-size":"20m","max-file":"5"}}` puis `sudo systemctl restart docker`.
- Uptime : UptimeRobot ou cron-job.org (gratuits) sur `https://<hôte>/health`, alerte e-mail.
- Espace disque : `df -h` ; `docker system df` ; les sauvegardes locales sont purgées à 14 jours.

### 3.5 Créer les comptes testeurs (beta)

Le super admin crée l'organisation puis les conseillers/candidats depuis l'UI. Avec un domaine vérifié (`MAIL_PROVIDER=resend`, [MAIL.md](MAIL.md#domaine-vérifié-production-issue-19)), chaque testeur reçoit son lien d'onboarding par e-mail. Les liens sont à usage unique et expirent (voir `docs/ONBOARDING.md`).

Plus de repli `console` en production (#177) : il écrivait destinataires et liens de prise de contrôle de compte dans les journaux de l'hébergeur et dans Sentry. Le serveur refuse de démarrer avec `MAIL_PROVIDER=console`, sauf `MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true` (tests de fumée), et la sortie console n'écrit alors que l'adresse réduite et le type d'e-mail : aucun lien n'est récupérable dans les logs.

---

## 4. Incidents courants

| Symptôme                                                                        | Cause probable                                                                 | Action                                                                                                                                       |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 500 sur toutes les pages, log `ERR_MODULE_NOT_FOUND …/build/build/ssr/ssr.js`   | §0.1 non appliqué                                                              | Corriger `config/inertia.ts` / `config/vite.ts`, rebuild.                                                                                    |
| Boot : `E_MISSING_ENV` / `Missing environment variable`                         | variable vide ou absente (une valeur vide compte comme absente)                | Comparer avec §5.                                                                                                                            |
| `The server does not support SSL connections`                                   | `DB_SSL` absent/`true` face à un Postgres sans TLS                             | `DB_SSL=false` (compose).                                                                                                                    |
| `ADMIN_PASSWORD est requis…` pendant `migration:run`                            | §0.3 non appliqué                                                              | Vider la migration de seed ; définir `ADMIN_PASSWORD` pour le seeder.                                                                        |
| Worker : `No jobs found for locations`                                          | glob relatif au `cwd` (§0.4) ou image lancée depuis `build/`                   | Appliquer §0.4 ; en Docker, passer par l'entrypoint (`worker`) ou `--entrypoint node … ace.js` depuis `/app`.                                |
| Export PDF `completed` mais téléchargement « fichier introuvable »              | PDF purgé (30 jours) ou supprimé de Cloudinary, identifiants d'un autre compte | Régénérer l'export ; vérifier que web et worker ont les mêmes `CLOUDINARY_*` ([§ stockage des fichiers](#stockage-des-fichiers-cloudinary)). |
| Démarrage : `Cloudinary : variables manquantes`                                 | `CLOUDINARY_*` absentes en production                                          | Les renseigner sur le web **et** le worker.                                                                                                  |
| Exports PDF ne passent jamais en `completed`                                    | pas de worker (ou `QUEUE_DRIVER=database` sans `queue:work`)                   | `docker compose ps worker`, logs ; en mono-process utiliser `QUEUE_DRIVER=sync`.                                                             |
| Lien d'onboarding en `http://`                                                  | `trustProxy` par défaut (`loopback`)                                           | §0.6.                                                                                                                                        |
| SSE coupés toutes les ~60–100 s, reconnexions en boucle                         | proxy qui bufferise / pas de keep-alive                                        | `flush_interval -1` (Caddy), `pingInterval: '30s'` (§0.6).                                                                                   |
| Analyse IA vide avec message d'erreur                                           | rate-limit plan Experiment / clé absente                                       | Vérifier `MISTRAL_API_KEY`, limites dans la console Mistral ; le job retente 2 fois.                                                         |
| E-mail non reçu par un testeur (Resend)                                         | domaine non vérifié : envoi restreint à ton adresse                            | Vérifier le domaine ([MAIL.md](MAIL.md#domaine-vérifié-production-issue-19)).                                                                |
| Démarrage : `Mail : RESEND_API_KEY manquante` / `MAIL_FROM_EMAIL …`             | `MAIL_PROVIDER=resend` incomplet, ou expéditeur encore en `@resend.dev`        | Renseigner `RESEND_API_KEY` et `MAIL_FROM_EMAIL=no-reply@<ton-domaine>` (domaine vérifié).                                                   |
| Démarrage : `Mail : MAIL_PROVIDER=console refusé …`                             | `console` (ou `MAIL_PROVIDER` absent) en production (#177)                     | `MAIL_PROVIDER=resend` ; `MAIL_ALLOW_CONSOLE_IN_PRODUCTION=true` seulement pour un test de fumée.                                            |
| `self-signed certificate` / `unable to verify the first certificate` (Postgres) | certificat du serveur non reconnu (#177)                                       | `DB_SSL_CA` avec la CA du fournisseur ; `DB_SSL_REJECT_UNAUTHORIZED=false` seulement en local.                                               |
| Oracle : instance disparue                                                      | récupération « idle » Always Free                                              | Restaurer depuis sauvegarde sur une nouvelle instance ; passer en PAYG.                                                                      |
| OOM / redémarrages                                                              | pas de plafond V8 sur 512 Mo                                                   | `NODE_OPTIONS=--max-old-space-size=384` (web), `256` (worker).                                                                               |

---

## 5. Référence : variables d'environnement de production

Modèle à copier : [`.env.production.example`](../.env.production.example) (le développement local part de `.env.example`, qui démarre tel quel). Toutes les variables lues par le serveur sont déclarées et validées au boot par `start/env_schema.ts` : une valeur invalide (`QUEUE_DRIVER=redis`, `MAIL_PROVIDER=smtp`…) empêche le démarrage. Les deux fichiers d'exemple sont validés contre ce schéma par `tests/unit/config/env_schema.spec.ts`.

| Variable                                                                  | Obligatoire                                         | Valeur prod                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                                | oui                                                 | `production`                                                                                                                                                                                                                                                                     |
| `HOST` / `PORT`                                                           | oui                                                 | `0.0.0.0` / port du conteneur ou de la plateforme                                                                                                                                                                                                                                |
| `APP_URL`                                                                 | oui                                                 | URL publique en `https://` (base des liens envoyés par e-mail, jamais dérivée de l'en-tête `Host`) ; compose : `https://${APP_DOMAIN}`, posé par `deploy/compose.yml`                                                                                                            |
| `APP_KEY`                                                                 | oui                                                 | `node ace generate:key`                                                                                                                                                                                                                                                          |
| `LOG_LEVEL`                                                               | oui                                                 | `info`                                                                                                                                                                                                                                                                           |
| `SESSION_DRIVER`                                                          | oui                                                 | `cookie`                                                                                                                                                                                                                                                                         |
| `DB_URL` **ou** `DB_HOST`+`DB_PORT`+`DB_USER`+`DB_PASSWORD`+`DB_DATABASE` | oui (l'un des deux)                                 | Postgres managé : URL (ses paramètres `sslmode`… sont ignorés, `DB_SSL*` décident) ; compose : `DB_HOST=postgres`                                                                                                                                                                |
| `DB_SSL`                                                                  | non (défaut `true`)                                 | `false` seulement pour un Postgres sans TLS                                                                                                                                                                                                                                      |
| `DB_SSL_CA`, `DB_SSL_REJECT_UNAUTHORIZED`                                 | non (défaut : CA publiques, vérification active)    | CA privée au format PEM (`\n` acceptés sur une ligne) ; `DB_SSL_REJECT_UNAUTHORIZED=false` seulement pour un Postgres local auto-signé ; refusé au démarrage en production (#177)                                                                                                |
| `QUEUE_DRIVER`                                                            | oui                                                 | `sync` (mono-process) ou `database` (worker) ; pas de `redis` (aucun adapter)                                                                                                                                                                                                    |
| `TRANSMIT_TRANSPORT`                                                      | non (défaut `postgres`)                             | `postgres` : diffusions du worker relayées au web par `LISTEN/NOTIFY` (§0.6) ; `none` seulement en mono-process                                                                                                                                                                  |
| `LIMITER_STORE`                                                           | non (défaut `database`)                             | `database` : compteurs du rate limiting dans `rate_limits`, partagés et persistants (§0.6)                                                                                                                                                                                       |
| `AI_PROVIDER`                                                             | non                                                 | `mistral` ou `none`                                                                                                                                                                                                                                                              |
| `MISTRAL_API_KEY`, `MISTRAL_MODEL`                                        | si `mistral`                                        | clé ; `mistral-small-latest`                                                                                                                                                                                                                                                     |
| `REGISTRATION_ENABLED`                                                    | non (défaut `false` en production, `true` ailleurs) | `false` pendant la beta fermée : `/auth/register` redirige vers la connexion, `POST /auth/register` renvoie 403 et le lien « S'inscrire » disparaît. Les comptes se créent depuis l'UI super admin                                                                               |
| `B2C_REGISTRATION_ENABLED`                                                | non (défaut `false` en production, `true` ailleurs) | Inscription des particuliers (épic B2C #93) : `false` tant que l'épic n'est pas complet — `/inscription` redirige vers la connexion, `POST /auth/register/candidat` renvoie 403 et le lien « Créer mon compte » disparaît de la connexion. Indépendant de `REGISTRATION_ENABLED` |
| `SEO_INDEXING`                                                            | non (défaut `false`)                                | `false` (`noindex, nofollow` + `robots.txt` en `Disallow: /`) tant que l'app est sur une URL provisoire ; `true` uniquement sur le domaine final (`config/seo.ts`)                                                                                                               |
| `STRIPE_ENABLED`                                                          | non (défaut `false`)                                | Forfait particuliers (épic B2C #90, `config/billing.ts`) : `false` tant que les CGV (`/cgv`) ne sont pas validées ; aucun paiement ne démarre et l'UI annonce « bientôt disponible »                                                                                             |
| `B2C_RESULTS_PRICE_CENTS`                                                 | non (défaut `4900`)                                 | Prix TTC du forfait particuliers, en centimes                                                                                                                                                                                                                                    |
| `STRIPE_SECRET_KEY`                                                       | si `STRIPE_ENABLED=true`                            | `sk_live_…` (clé secrète Stripe, `config/stripe.ts`) ; le serveur refuse de démarrer sans elle quand le paiement est activé. Voir `docs/STRIPE.md`                                                                                                                               |
| `STRIPE_WEBHOOK_SECRET`                                                   | si `STRIPE_ENABLED=true`                            | `whsec_…` du endpoint `POST /webhooks/stripe` (#104)                                                                                                                                                                                                                             |
| `GOOGLE_SITE_VERIFICATION`                                                | non                                                 | jeton Google Search Console ; la balise n'est rendue que s'il est défini                                                                                                                                                                                                         |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`    | oui en production                                   | stockage des fichiers (`config/cloudinary.ts`) ; le serveur refuse de démarrer en production s'il en manque une. Optionnelles en dev (seul l'export PDF échoue). Voir [§ stockage des fichiers](#stockage-des-fichiers-cloudinary)                                               |
| `SENTRY_DSN`                                                              | non (recommandé)                                    | DSN d'un projet Sentry **en région EU** (plan gratuit). Absent : aucune erreur n'est envoyée, seulement les logs. Voir [§ suivi des erreurs](#suivi-des-erreurs-sentry)                                                                                                          |
| `SENTRY_ENVIRONMENT`                                                      | non (défaut `NODE_ENV`)                             | `production`, `staging`… pour séparer les environnements dans Sentry                                                                                                                                                                                                             |
| `SENTRY_RELEASE`                                                          | non                                                 | sha du commit déployé (`git rev-parse HEAD`)                                                                                                                                                                                                                                     |

| `MAIL_PROVIDER` | **`resend` en production** (défaut `console`) | `resend` avec un domaine vérifié (garde au démarrage, `config/mail.ts`) ; `console` refusé au démarrage en production (#177) |
| `MAIL_ALLOW_CONSOLE_IN_PRODUCTION` | non (défaut `false`) | `true` : accepte `console` en production (test de fumée) ; sortie masquée hors développement (adresse réduite, type d'e-mail, ni sujet ni corps) |
| `MAIL_FROM_EMAIL` | **oui en production** (vérifié au démarrage, #177) | adresse du domaine vérifié, jamais `@resend.dev` avec `resend` |
| `MAIL_FROM_NAME` | non | nom d'expéditeur |
| `RESEND_API_KEY` | si `MAIL_PROVIDER=resend` | clé Resend |
| `ADMIN_CONTACT_EMAIL` | non | destinataire des demandes de contact / démo |
| `MAIL_RESEND_TEST_MODE`, `MAIL_RESEND_TEST_EVENT`, `MAIL_RESEND_TEST_TO`, `MAIL_RESEND_TEST_FROM` | non (ignorées en production) | boîtes de test Resend hors production, voir `docs/MAIL.md` |
| `ADMIN_PASSWORD` | pour le seed seulement | requis par `admin_seeder` (création/rotation du super admin) |
| `APP_NAME` | non | nom du logger |

Hors schéma (lues par Node ou l'hébergeur) :

| Variable       | Rôle                                                                 |
| -------------- | -------------------------------------------------------------------- |
| `TZ`           | `Europe/Paris` (nom IANA ; `UTC+2` en notation POSIX signifie UTC−2) |
| `NODE_OPTIONS` | `--max-old-space-size=384` recommandé sur 512 Mo                     |

Variables de **build** (embarquées dans le bundle navigateur, à ne pas confondre avec le runtime) : `VITE_APP_NAME` (optionnel). Aucune clé API ne doit être préfixée `VITE_`.

---

## Stockage des fichiers (Cloudinary)

Cloudinary est le seul stockage de fichiers (issue #49, détails dans
[CLOUDINARY.md](CLOUDINARY.md)). Le worker y écrit les exports PDF
(`#services/pdf_storage_service` → `#services/cloudinary_service`) ; le web
les relit pour les servir, **après** le contrôle d'accès de
`PdfExportDownloadsController`. Les PDF sont **privés**
(`type: authenticated`) : le serveur signe une URL de téléchargement de
5 minutes, relaie le contenu, et ne la transmet jamais au navigateur. En base,
`pdf_exports.file_path` contient le `public_id`
(`career-transition/production/organizations/<orgId>/exports/pdf_export_<id>.pdf`),
sans le nom du candidat.

Mise en place :

1. Créer un compte Cloudinary (ou réutiliser un compte existant : tout est
   rangé sous `career-transition/`, puis `production` ou `dev`).
2. _Settings → API Keys_ : renseigner `CLOUDINARY_CLOUD_NAME`,
   `CLOUDINARY_API_KEY` et `CLOUDINARY_API_SECRET` sur le web **et** le
   worker (`.env` du compose).
3. Région : le stockage est aux États-Unis par défaut (transfert encadré par
   les clauses contractuelles types, voir `SUBPROCESSORS`). Un hébergement UE
   relève d'une offre payante (issue #24).

Vérification : générer un export depuis la synthèse d'un candidat, puis le
télécharger depuis la page _Tâches_.

Rétention : chaque nuit à 3 h (heure de Paris), `PurgeExpiredPdfExportsJob`
(planifié par `start/scheduler.ts`, exécuté par le worker) supprime les PDF de
plus de 30 jours (`PDF_EXPORT_RETENTION_DAYS`). L'export reste listé sans lien
de téléchargement ; il suffit de le régénérer. Une clé d'avant Cloudinary
(`exports/…`, stockage Drive) est traitée comme absente : téléchargement
« fichier introuvable », à régénérer.

---

## Suivi des erreurs (Sentry)

Actif dès que `SENTRY_DSN` est défini, sur le serveur **et** le worker
(`start/error_tracking.ts`, `#services/error_tracking_service`) :

| Envoyé                                                                                                     | Non envoyé                                                              |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Erreurs HTTP **5xx** (`HttpExceptionHandler.report()`), avec méthode et route (`/dashboard/employees/:id`) | 4xx, erreurs métier (`ignoreCodes`), 404                                |
| Jobs en **échec définitif** (retries épuisés), avec queue, nom du job, id et nombre de tentatives          | tentatives rejouées, **payload** du job                                 |
| Utilisateur réduit à son **id**                                                                            | nom, e-mail, IP, cookies, corps de requête, query string (`scrubEvent`) |
| Erreurs de **rendu React** (`POST /client-errors`, #178), avec l'URL nettoyée et la pile des composants    | props de la page, nom, e-mail ; id lu dans la session                   |
| Breadcrumbs `http` / `navigation`, URL nettoyées (`scrubBreadcrumb`), sans `http.query` ni `http.fragment` | breadcrumbs `console` ; **jetons** des URL (`scrubUrl` → `:token`)      |

Pas de traces de performance (`tracesSampleRate: 0`) : le quota gratuit
(5 000 événements/mois) reste pour les erreurs.

Jetons dans les URL (#178) : les liens envoyés par e-mail portent leur jeton
dans le chemin (`/onboarding/:token`, `/auth/password-reset/:token`,
`/auth/verify-email/:token`). `scrubUrl`
(`#shared/helpers/error_tracking/scrub_url`) le remplace par `:token` dans
l'URL, la transaction, les breadcrumbs, le message et la stack, ainsi que tout
segment d'allure secrète (32 caractères ou plus, alphabet base64, base64url et JWT), et retire
query string, fragment et identifiants d'URL (`postgres://user:motdepasse@…`). Une nouvelle route à jeton s'ajoute à
`TOKEN_PATH_PREFIXES` (`#shared/constants/error_tracking`) : la garde
`tests/unit/hygiene/token_routes.spec.ts` échoue sinon.

Côté navigateur, une erreur de rendu React affiche un écran de secours
(`ErrorBoundary`) au lieu d'une page blanche :

- dans un layout (`DashboardLayout`, `PublicLayout`), une carte remplace la
  page ; en-tête et menu restent utilisables. « Réessayer » rerend la zone, et
  une navigation vers un **autre chemin** la remet à zéro. Un rechargement
  partiel ou un changement de query ne la remet pas à zéro, pour ne pas
  recasser la même page en boucle ;
- en dernier recours, autour de toute l'app, un écran plein ne propose que
  « Recharger la page » et le retour à l'accueil. Rerendre l'app côté client
  ramènerait la première page de la session (Inertia n'initialise son routeur
  qu'une fois).

L'erreur part par `navigator.sendBeacon` vers `POST /client-errors` (aucun SDK
ni DSN dans le bundle), qui la transmet à `reportError` :

- route exemptée de CSRF : la balise ne porte pas l'en-tête XSRF ;
- `clientErrorBeacon`, avant tout comptage : une requête qui n'est pas
  `Sec-Fetch-Site: same-origin` (autre site, curl…) reçoit un 204 et n'est ni
  comptée ni remontée ; la réponse est forcée en JSON, pour qu'un rapport
  invalide ne laisse pas d'erreurs dans la session de l'utilisateur ;
- 10 rapports/min par compte ou IP, puis 60/min au total
  (`throttleClientErrorsGlobal`, quota Sentry) ;
- même erreur dédoublonnée côté navigateur ; tag `url` tronqué à 200
  caractères (limite Sentry), URL complète dans `extra`.

Risque résiduel : `Sec-Fetch-Site` se forge hors navigateur. Un attaquant qui
fait tourner ses IP peut donc encore remplir le plafond global : le quota Sentry
reste protégé, au prix de rapports perdus pendant l'attaque.

Mise en place :

1. Créer un compte Sentry en **région EU** (choix à la création de
   l'organisation, non modifiable), puis un projet _Node.js_.
2. Copier le DSN dans `SENTRY_DSN` (web et worker, `.env` du compose).
3. Dans _Settings → Security & Privacy_ : laisser **Data Scrubber** actif et
   cocher **Prevent Storing of IP Addresses**.
4. Créer une alerte e-mail « nouvelle issue » (_Alerts → Create alert → Issues_).
5. Vérifier après déploiement, depuis le Shell du service web ou worker :

   ```bash
   node build/bin/console.js error-tracking:test
   # image Docker (scénario 2) :
   docker compose run --rm --entrypoint node jumpujob-app ace.js error-tracking:test
   ```

   L'erreur « Test du suivi des erreurs (error-tracking:test) » doit apparaître
   dans Sentry avec sa stack, l'environnement et la release. Sans DSN, la
   commande échoue avec « SENTRY_DSN non défini ».
