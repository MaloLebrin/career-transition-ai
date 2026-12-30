# Déploiement

La production tourne sur un VPS, en Docker Compose (dossier [`deploy/`](../deploy/)) : Postgres, web, worker et un reverse proxy. **Un tag `vX.Y.Z` met en production** (`pnpm release`, §3.1).

Sommaire :

1. [Vue d'ensemble](#1-vue-densemble)
2. [Installer le serveur](#2-installer-le-serveur)
3. [Exploitation](#3-exploitation)
4. [Incidents courants](#4-incidents-courants)
5. [Référence : variables d'environnement de production](#5-référence--variables-denvironnement-de-production)

Annexes : [stockage des fichiers](#stockage-des-fichiers-cloudinary), [suivi des erreurs](#suivi-des-erreurs-sentry). Avant d'activer le paiement ou d'ouvrir les inscriptions : [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md).

---

## 1. Vue d'ensemble

### 1.1 Du merge à la production

| Étape                   | Ce qui se passe                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Merge sur `main`        | CI verte → `docker.yml` (`build-push`) publie `ghcr.io/malolebrin/career-transition-ai:<sha>` et `:latest`. **Rien n'est déployé.**         |
| `pnpm release <niveau>` | Pose un tag `vX.Y.Z` sur `main` → `docker.yml` (`deploy`) attend l'image du commit (30 min au plus), puis lance `deploy.sh <sha>` en SSH.   |
| `deploy.sh <sha>`       | Dump de la base, migrations, relance, contrôle de `/health` et du worker (détail au [§2.8](#28-vps-partagé-et-mise-en-production-par-tag)). |

Seuls les commits de `main` qui ont passé la CI ont une image : un tag posé ailleurs ne déploie rien. Si plusieurs merges s'enchaînent, seule l'image du plus récent est garantie ; relancer le run **Docker** manquant avant de taguer un commit intermédiaire.

### 1.2 L'image

`Dockerfile` : un stage `builder` (`node ace build`), puis un stage `runner` qui ne contient que `build/` et ses dépendances de production, dans `/app`. Il écoute sur `0.0.0.0:8080`, tourne en utilisateur `node` et déclare un `HEALTHCHECK` sur `/health`. Le job CI `docker-image` la construit et rejoue le compose de production à chaque PR (`scripts/smoke_compose_prod.sh`).

La même vérification en local, avec un Postgres accessible et un `.env` de production :

```bash
docker build -t jumpujob:local .
docker run --rm --network host --env-file .env jumpujob:local migrate
docker run --rm --network host --env-file .env jumpujob:local seed
docker run -d --name jumpujob --network host --env-file .env jumpujob:local   # server
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/health         # 200
```

### 1.3 Base, temps réel et proxy

- **Postgres.** Le service du compose est sur un réseau interne, sans TLS (`DB_SSL=false`). Pour un Postgres distant, le certificat est vérifié : CA publiques par défaut, `DB_SSL_CA` (PEM) pour une CA privée. `DB_SSL_REJECT_UNAUTHORIZED=false` avec TLS actif empêche le démarrage en production. Les paramètres TLS de `DB_URL` (`sslmode`…) sont ignorés. Utiliser `DB_URL` **ou** le jeu `DB_*`, jamais un mélange.
- **Temps réel (SSE).** Le navigateur est connecté au process web, mais les jobs du worker diffusent aussi. `TRANSMIT_TRANSPORT=postgres` (défaut) relaie ces diffusions par `LISTEN/NOTIFY` : une connexion Postgres de plus par process, reconnexion automatique, aucun service en plus. Cette connexion ne supporte pas un pooler en mode transaction. Une diffusion de plus de ~7,9 Ko n'est pas relayée (journalisée, visible au rechargement).
- **Proxy.** Il doit transmettre `Host` et `X-Forwarded-Proto`, placer l'IP du visiteur en **dernière** position de `X-Forwarded-For`, et ne pas bufferiser les SSE. Le rate limiting lit cette dernière entrée (`clientIp()`) : **un seul proxy** devant l'application. Avec deux proxys chaînés (CDN devant Caddy), tous les visiteurs partageraient un compteur.
- **Rate limiting.** Limites dans `start/limiter.ts`, compteurs dans la table `rate_limits` (`LIMITER_STORE=database`, défaut) : partagés entre instances et conservés au redémarrage.
- **`/health`** vérifie la base. La réponse publique ne contient que l'état de chaque contrôle ; le détail d'une panne est dans les logs.

### 1.4 Modes de l'entrypoint

`docker/entrypoint.sh` prend un mode en argument ; tout autre mot est refusé.

| Mode              | Commande                                                    | Usage                                                                                   |
| ----------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `server` (défaut) | `node bin/server.js`                                        | web, **sans migration**                                                                 |
| `worker`          | `node ace.js queue:work --queue=default,ai,pdfs,analytics`  | jobs et tâches planifiées                                                               |
| `migrate`         | `node ace.js migration:run --force`                         | one-shot, avant `server` et `worker`                                                    |
| `seed`            | `node ace.js db:seed --files database/seeders/admin_seeder` | one-shot, super admin ([§2.4](#24-premier-démarrage), [§3.3](#33-rotation-des-secrets)) |

Pour une autre commande ace, contourner l'entrypoint : `docker compose run --rm --entrypoint node jumpujob-app ace.js <commande>`.

---

## 2. Installer le serveur

### 2.1 Comptes et secrets à préparer

| Service                                               | À récupérer                                                                                                                                           |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clé de l'application                                  | `APP_KEY` : `node ace generate:key --show` ou `openssl rand -base64 32`. À conserver : la changer déconnecte tout le monde.                           |
| [Resend](MAIL.md#domaine-vérifié-production-issue-19) | Domaine vérifié (SPF, DKIM) et clé limitée à l'envoi (_Sending access_). Sans domaine vérifié, seul le titulaire du compte Resend reçoit les e-mails. |
| [Cloudinary](#stockage-des-fichiers-cloudinary)       | Nom du cloud, clé et secret, dans trois variables séparées : `CLOUDINARY_URL` n'est pas lue.                                                          |
| Mistral                                               | Clé API. Régler l'opt-out d'entraînement ([RGPD.md](RGPD.md)). Avec `AI_PROVIDER=none`, l'application fonctionne sans analyse IA.                     |
| Sentry (recommandé)                                   | DSN d'un projet en région EU ([suivi des erreurs](#suivi-des-erreurs-sentry)).                                                                        |

Stripe vient plus tard, à l'activation du paiement ([PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md)).

### 2.2 Préparer l'hôte

Un VPS dans l'UE, Ubuntu 24.04, 2 Go de RAM au moins pour cette application seule. Ports ouverts : 22, 80, 443. Les limites mémoire de la stack totalisent environ 1,7 Go : vérifier `free -h` sur une machine déjà occupée.

```bash
sudo apt update && sudo apt -y upgrade
curl -fsSL https://get.docker.com | sudo sh
# swap 1 Go (indispensable sur 2 Go de RAM)
sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
# mises à jour de sécurité automatiques
sudo apt -y install unattended-upgrades && sudo dpkg-reconfigure -plow unattended-upgrades
```

Limiter la taille des logs dans `/etc/docker/daemon.json`, puis `sudo systemctl restart docker` (redémarre les conteneurs de la machine) :

```json
{ "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "5" } }
```

### 2.3 Fichiers de la stack

Dans un dossier que seul root modifie :

```bash
sudo install -d -o root -g root -m 755 /opt/stacks/jumpujob
# depuis un clone du dépôt
sudo install -o root -g root -m 755 deploy/deploy.sh /opt/stacks/jumpujob/deploy.sh
sudo install -o root -g root -m 600 deploy/.env.example /opt/stacks/jumpujob/.env
sudo install -o root -g root -m 644 deploy/compose.vps.example.yml /opt/stacks/jumpujob/compose.vps.yml
```

| Fichier                             | Rôle                                                                                            | Mis à jour par                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------- |
| `compose.yml`                       | `postgres`, `jumpujob-app`, `worker`, `caddy` ; `migrate` et `seed` à la demande (profil `ops`) | `deploy.sh`                             |
| `Caddyfile`                         | TLS automatique et proxy, quand cette stack a son propre Caddy (§2.7)                           | `deploy.sh`                             |
| `backup.sh`                         | dump Postgres compressé, rotation 14 jours (§2.6)                                               | `deploy.sh`                             |
| `compose.vps.yml`                   | surcharge pour un proxy partagé : pas de Caddy, réseau du proxy                                 | à la main                               |
| `deploy.sh`                         | mise en production (§2.8)                                                                       | **à la main**                           |
| `.env`                              | configuration et secrets (§5)                                                                   | à la main (`APP_IMAGE` par `deploy.sh`) |
| `.image_tag`, `.image_tag.previous` | version en service et version précédente                                                        | `deploy.sh`                             |

Remplir `.env` : chaque `change-me-…`, `APP_DOMAIN` égal au domaine public, puis décommenter `COMPOSE_FILE` et `PROXY_NETWORK` (nom du réseau Docker du proxy, `docker network ls`).

`jumpujob-app` et `worker` n'ont aucun volume : les fichiers vont sur Cloudinary. Seuls Postgres et les certificats de Caddy sont persistés.

**Proxy partagé** : faire pointer le DNS du domaine sur le VPS, puis ajouter une route vers `http://jumpujob-app:8080`. Avec Caddy :

```
jumpujob.fr {
	encode zstd gzip
	reverse_proxy jumpujob-app:8080 {
		flush_interval -1
	}
}
```

Avec un autre proxy, respecter les règles du [§1.3](#13-base-temps-réel-et-proxy). Ne pas renommer le service `jumpujob-app` en `app` ou `web` : sur le réseau du proxy, le nom du service est un nom DNS, et deux applications du même nom se partageraient les visiteurs.

### 2.4 Premier démarrage

Une fois le déploiement par tag en place ([§2.8](#28-vps-partagé-et-mise-en-production-par-tag)), `pnpm release feat` crée la base, applique les migrations et démarre la stack. Créer ensuite le super admin :

```bash
cd /opt/stacks/jumpujob
sudo docker compose run --rm seed
```

`seed` exige `ADMIN_EMAIL` et `ADMIN_PASSWORD` dans `.env`. Il crée l'organisation plateforme et le compte. Relancé, il ne change que le mot de passe ; si `ADMIN_EMAIL` ne correspond pas au super admin existant, il refuse sans rien écrire.

Sans déploiement par tag, les mêmes étapes à la main, dans le dossier de la stack (ce que rejoue `scripts/smoke_compose_prod.sh`) :

```bash
docker compose pull
docker compose up -d postgres
docker compose run --rm migrate
docker compose run --rm seed
docker compose up -d
```

### 2.5 Vérifier

```bash
H=https://<domaine>
curl -s -o /dev/null -w "%{http_code}\n" $H/health                        # 200
curl -s $H/ | grep -o '<title[^<]*'                                       # rendu serveur
curl -sI $H/ | grep -iE 'strict-transport|x-frame-options|x-robots-tag'   # HSTS, DENY, noindex éventuel
curl -s $H/robots.txt                                                     # « Disallow: / » tant que SEO_INDEXING=false
cd /opt/stacks/jumpujob
sudo docker compose ps                                                    # tout « running », web « healthy »
sudo docker compose logs --tail=100 jumpujob-app worker                   # aucune erreur de démarrage
sudo docker compose run --rm --entrypoint node jumpujob-app ace.js migration:status
```

Puis, dans le navigateur :

- [ ] Connexion du super admin ; cookie `adonis-session` en `Secure`, `HttpOnly`, `SameSite=Lax`.
- [ ] Organisation → conseiller → candidat : l'invitation arrive par e-mail, son lien est en `https://` sur le bon domaine.
- [ ] Exercice terminé → analyse IA affichée.
- [ ] Synthèse partagée → export PDF : la page passe à « prêt » **sans recharger** (temps réel), le fichier se télécharge.
- [ ] Document déposé puis téléchargé ; dossier ZIP du conseiller.
- [ ] Erreur de test reçue dans Sentry ([suivi des erreurs](#suivi-des-erreurs-sentry)).
- [ ] Supervision externe sur `/health` avec alerte (§3.4), sauvegarde planifiée et **restauration testée** (§2.6).

Recette complète : [MANUAL_TESTS.md](MANUAL_TESTS.md).

### 2.6 Sauvegardes

`backup.sh` écrit `backups/jumpujob-<date>.sql.gz` dans le dossier de la stack, affiche son chemin, échoue si le dump est vide et supprime ceux de plus de 14 jours. `deploy.sh` le lance avant chaque migration. Le planifier aussi chaque nuit (`sudo crontab -e`) :

```
15 3 * * * /opt/stacks/jumpujob/backup.sh >> /opt/stacks/jumpujob/backup.log 2>&1
```

**Copie hors machine : à configurer.** Sans elle, la perte du VPS emporte aussi les sauvegardes. `backup.sh` est remplacé à chaque déploiement : planifier la copie (`rclone copy /opt/stacks/jumpujob/backups <remote>:<bucket>`) dans une ligne de cron séparée.

Tester la restauration dans une base à part (`jumpujob` = `DB_USER` et `DB_DATABASE` du `.env`) :

```bash
cd /opt/stacks/jumpujob && sudo -s
docker compose exec -T postgres createdb -U jumpujob jumpujob_restore
gunzip -c backups/<fichier>.sql.gz | docker compose exec -T postgres psql -q -v ON_ERROR_STOP=1 -U jumpujob jumpujob_restore
docker compose exec -T postgres psql -U jumpujob jumpujob_restore -c 'select count(*) from users;'
docker compose exec -T postgres dropdb -U jumpujob jumpujob_restore
```

**Restaurer pour de bon** : les données écrites depuis le dump sont perdues. Charger le dump dans `jumpujob_restore` comme ci-dessus, sans le supprimer, puis échanger les deux bases :

```bash
docker compose stop jumpujob-app worker
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U jumpujob postgres \
  -c 'ALTER DATABASE jumpujob RENAME TO jumpujob_avant_restauration' \
  -c 'ALTER DATABASE jumpujob_restore RENAME TO jumpujob'
docker compose up -d
```

Les PDF et les documents sont sur Cloudinary : ils ne sont pas dans le dump.

### 2.7 Machine dédiée, sans proxy partagé

Ne pas installer `compose.vps.yml` et laisser `COMPOSE_FILE` commenté : le service `caddy` du compose tient alors 80 et 443 et obtient le certificat de `APP_DOMAIN`. Sans domaine, `<ip-avec-des-tirets>.sslip.io` résout vers l'IP et suffit pour un essai. Le reste est identique.

### 2.8 VPS partagé et mise en production par tag

Le VPS de production héberge aussi d'autres applications, derrière un proxy partagé. `pnpm release` (§3.1) pose un tag `vX.Y.Z` ; le job `deploy` de `.github/workflows/docker.yml` attend l'image du commit, puis lance `deploy.sh <sha>` en SSH sur l'adresse publique du VPS.

```
GitHub Actions ──(SSH, port 22, clé d'hôte connue d'avance)──▶ VPS
  ssh deploy-jumpujob@VPS <sha>  ──ForceCommand──▶  sudo /opt/stacks/jumpujob/deploy.sh <sha>
```

**Ce que fait [`deploy.sh`](../deploy/deploy.sh)** ; chaque étape en échec arrête le script et fait échouer le job :

1. Valide le SHA et prend un verrou.
2. Récupère `compose.yml`, `Caddyfile` et `backup.sh` au même SHA, puis tire l'image. Jusqu'ici rien n'a changé sur le serveur.
3. Fait un dump de la base (`backup.sh`), arrête le worker et lance les migrations. En cas d'échec, les anciens fichiers reviennent, le worker redémarre et l'ancienne version reste en service.
4. Relance la stack et attend que `/health` réponde et que le worker tourne (180 s). En cas d'échec, **pas de retour automatique** : la nouvelle version reste en place et le script affiche la commande de retour arrière.
5. Écrit la version en service dans `.env` (`APP_IMAGE`) et `.image_tag`, la précédente dans `.image_tag.previous`.

#### Mise en place (une fois)

Prérequis : les fichiers du [§2.3](#23-fichiers-de-la-stack) sont en place (`deploy.sh` compris, qui se recopie à la main) et le proxy est configuré.

1. **Utilisateur `deploy-jumpujob`**, hors du groupe `docker`. Un utilisateur par application : la clé de l'une ne peut pas déployer l'autre.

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

2. **GitHub** → Settings → Environments → `production` : n'autoriser que les tags `v*`, puis ajouter les secrets.

   | Secret               | Valeur                                                                                                             |
   | -------------------- | ------------------------------------------------------------------------------------------------------------------ |
   | `DEPLOY_SSH_KEY`     | clé **privée** `~/.ssh/jumpujob_deploy` : `gh secret set DEPLOY_SSH_KEY --env production < ~/.ssh/jumpujob_deploy` |
   | `DEPLOY_HOST`        | adresse IP publique du VPS                                                                                         |
   | `DEPLOY_KNOWN_HOSTS` | `<ip> ssh-ed25519 AAAA…`, d'après `/etc/ssh/ssh_host_ed25519_key.pub` sur le VPS                                   |

   Variable facultative `DEPLOY_USER` (défaut `deploy-jumpujob`). Si la clé d'hôte du VPS change (réinstallation), mettre `DEPLOY_KNOWN_HOSTS` à jour, sinon le déploiement est refusé.

3. **Image** : après la première publication, vérifier dans _Packages_ que le paquet est public. S'il est privé, connecter root avec un token classic `read:packages` : `sudo docker login ghcr.io -u <compte>`.

#### Retour arrière

Actions → **Docker** → _Run workflow_ avec le tag précédent comme ref, ou sur le VPS :

```bash
sudo /opt/stacks/jumpujob/deploy.sh "$(sudo cat /opt/stacks/jumpujob/.image_tag.previous)"
```

`.image_tag.previous` est la version qui précède celle **en service**. Si un déploiement vient d'échouer après les migrations (étape 4), la version en service est encore dans `.image_tag` : utiliser ce fichier-là, comme l'indique le message d'erreur.

Les migrations ne reculent pas : si la version fautive a supprimé ou transformé des données, restaurer le dump pris juste avant le déploiement ([§2.6](#26-sauvegardes)).

---

## 3. Exploitation

### 3.1 Publier une version

```bash
pnpm release fix               # v1.4.0 → v1.4.1 (ou patch)
pnpm release feat              # v1.4.0 → v1.5.0 (ou minor)
pnpm release major             # v1.4.0 → v2.0.0
pnpm release 1.6.0             # un numéro précis
pnpm release fix --commit <sha>  # un autre commit de main que le dernier
pnpm release fix --dry-run     # affiche la version et les notes, ne crée rien
```

`scripts/release.mjs` pose le tag `vX.Y.Z` sur `origin/main`, depuis n'importe quelle branche, puis crée la Release GitHub (`gh` connecté requis) avec des notes tirées des commits et des fiches `docs/changelog/`. Il demande confirmation (`--yes` pour la sauter).

**Le tag met en production.** Suivi : Actions → **Docker**. Avant de taguer, vérifier si [`deploy/deploy.sh`](../deploy/deploy.sh) a changé depuis la dernière version : il se recopie à la main (§2.3).

`release.mjs` et `release_notes.mjs` sont communs à plusieurs dépôts ; les réglages de celui-ci sont dans `scripts/release_config.mjs`.

### 3.2 Déployer à la main

Si GitHub Actions est indisponible, le même script se lance sur le VPS, avec le SHA complet d'un commit de `main` dont l'image est publiée :

```bash
sudo /opt/stacks/jumpujob/deploy.sh <sha>
```

### 3.3 Rotation des secrets

Modifier `/opt/stacks/jumpujob/.env`, puis `sudo docker compose up -d` dans ce dossier : les conteneurs dont l'environnement a changé sont recréés.

- `ADMIN_PASSWORD` : `sudo docker compose run --rm seed`. **Relancer `seed` remplace toujours le mot de passe du super admin** par cette valeur, même s'il a été changé depuis l'interface. `ADMIN_EMAIL` doit être l'adresse du compte existant ; en cas de doute :

  ```sql
  SELECT email FROM users WHERE role = 'super_admin' AND deleted_at IS NULL;
  ```

- `APP_KEY` : déconnecte tout le monde. À faire hors des heures d'usage.
- `DB_PASSWORD` : changer le mot de passe dans Postgres d'abord (`ALTER USER … PASSWORD …`) ; le conteneur ne lit `POSTGRES_PASSWORD` qu'à la création du volume.

### 3.4 Logs et supervision

- `sudo docker compose logs -f --tail=200 jumpujob-app worker`, dans le dossier de la stack.
- Disponibilité : un service externe (UptimeRobot, cron-job.org) sur `https://<domaine>/health`, avec alerte e-mail.
- Disque : `df -h`, `docker system df` ; `docker image prune -a` supprime les images qu'aucun conteneur n'utilise.

### 3.5 Créer les comptes

Le super admin crée les organisations et leurs conseillers depuis le back-office ; les conseillers invitent leurs candidats. Chacun reçoit par e-mail un lien à usage unique qui expire ([ONBOARDING.md](ONBOARDING.md)). Aucun lien n'est lisible dans les logs de production.

---

## 4. Incidents courants

| Symptôme                                                                       | Cause probable                                                                                              | Action                                                                                                     |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Job `deploy` : image introuvable après 30 min                                  | tag hors de `main`, CI rouge, ou image intermédiaire non publiée                                            | Relancer le run **Docker** du commit, puis le job `deploy`.                                                |
| `deploy.sh` : « autre déploiement en cours »                                   | verrou pris par un déploiement CI ou manuel                                                                 | Attendre sa fin.                                                                                           |
| `deploy.sh` : migrations en échec                                              | données incompatibles (ex. e-mails en double)                                                               | L'ancienne version reste en service ; lire l'erreur, corriger, redéployer.                                 |
| `deploy.sh` : `/health` ou worker en échec                                     | erreur au démarrage de la nouvelle version                                                                  | **Aucun retour automatique** : lire les logs affichés, puis lancer la commande de retour arrière indiquée. |
| Boot : `E_INVALID_ENV_VARIABLES`, `Missing environment variable`               | variable absente, vide ou invalide                                                                          | Comparer avec §5.                                                                                          |
| Démarrage : `Mail : …`, `Stripe : …`, `Cloudinary : …`                         | garde-fou de production : clé manquante ou mal formée, expéditeur en `@resend.dev`, `MAIL_PROVIDER=console` | Corriger la variable citée.                                                                                |
| `password authentication failed`                                               | `DB_PASSWORD` changé après la création du volume                                                            | §3.3.                                                                                                      |
| `relation "…" does not exist`                                                  | migrations non appliquées                                                                                   | `docker compose run --rm migrate`.                                                                         |
| `The server does not support SSL connections`                                  | `DB_SSL` absent face au Postgres du compose                                                                 | `DB_SSL=false`.                                                                                            |
| `self-signed certificate`, `unable to verify the first certificate` (Postgres) | CA privée                                                                                                   | `DB_SSL_CA` avec la CA du fournisseur.                                                                     |
| `seed` : `ADMIN_EMAIL ne correspond pas…`                                      | adresse différente du super admin existant                                                                  | §3.3.                                                                                                      |
| Liens des e-mails vers une mauvaise adresse                                    | `APP_DOMAIN` erroné (`APP_URL` en dérive)                                                                   | Corriger `.env`, `docker compose up -d`.                                                                   |
| Tous les visiteurs bloqués par « trop de tentatives »                          | deux proxys devant l'application, ou IP du visiteur non transmise                                           | §1.3.                                                                                                      |
| Temps réel coupé toutes les ~60 à 100 s                                        | proxy qui bufferise les SSE                                                                                 | `flush_interval -1` (Caddy) ou équivalent.                                                                 |
| Exports PDF ou analyses bloqués « en attente »                                 | worker arrêté                                                                                               | `docker compose ps worker`, logs du worker.                                                                |
| Export « prêt » mais fichier introuvable                                       | PDF purgé après 30 jours, ou `CLOUDINARY_*` d'un autre compte                                               | Régénérer l'export ; vérifier les identifiants.                                                            |
| Analyse IA en échec                                                            | clé Mistral invalide ou quota atteint                                                                       | Console Mistral ; relancer l'analyse depuis l'application.                                                 |
| Paiement encaissé sans accès                                                   | webhook non reçu ou secret erroné                                                                           | [STRIPE.md](STRIPE.md) ; le balayage horaire recoupe les paiements en attente.                             |
| E-mail non reçu                                                                | domaine Resend non vérifié                                                                                  | [MAIL.md](MAIL.md#domaine-vérifié-production-issue-19).                                                    |
| Conteneur redémarré en boucle, `exited 137`                                    | mémoire insuffisante                                                                                        | `free -h`, `docker stats` ; ajuster `mem_limit` et `NODE_OPTIONS` ensemble dans le dépôt.                  |

---

## 5. Référence : variables d'environnement de production

Modèle à copier sur le VPS : [`deploy/.env.example`](../deploy/.env.example). [`.env.production.example`](../.env.production.example) sert hors du compose, avec un Postgres externe ; le développement local part de `.env.example`. Toutes les variables lues par le serveur sont déclarées et validées au boot par `start/env_schema.ts` : une valeur invalide (`QUEUE_DRIVER=redis`, `MAIL_PROVIDER=smtp`…) empêche le démarrage. Les fichiers d'exemple sont validés contre ce schéma par `tests/unit/config/env_schema.spec.ts`.

| Variable                                                                                          | Obligatoire                                         | Valeur prod                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                                                        | oui                                                 | `production`                                                                                                                                                                                                                                                                                 |
| `HOST` / `PORT`                                                                                   | oui                                                 | `0.0.0.0` / `8080` (attendu par le compose et le proxy)                                                                                                                                                                                                                                      |
| `APP_URL`                                                                                         | oui                                                 | URL publique en `https://` (base des liens envoyés par e-mail, jamais dérivée de l'en-tête `Host`) ; compose : `https://${APP_DOMAIN}`, posé par `deploy/compose.yml`                                                                                                                        |
| `APP_KEY`                                                                                         | oui                                                 | `node ace generate:key --show` ou `openssl rand -base64 32`                                                                                                                                                                                                                                  |
| `LOG_LEVEL`                                                                                       | oui                                                 | `info`                                                                                                                                                                                                                                                                                       |
| `SESSION_DRIVER`                                                                                  | oui                                                 | `cookie`                                                                                                                                                                                                                                                                                     |
| `DB_URL` **ou** `DB_HOST`+`DB_PORT`+`DB_USER`+`DB_PASSWORD`+`DB_DATABASE`                         | oui (l'un des deux)                                 | Postgres managé : URL (ses paramètres `sslmode`… sont ignorés, `DB_SSL*` décident) ; compose : `DB_HOST=postgres`                                                                                                                                                                            |
| `DB_SSL`                                                                                          | non (défaut `true`)                                 | `false` seulement pour un Postgres sans TLS                                                                                                                                                                                                                                                  |
| `DB_SSL_CA`, `DB_SSL_REJECT_UNAUTHORIZED`                                                         | non (défaut : CA publiques, vérification active)    | CA privée au format PEM (`\n` acceptés sur une ligne) ; `DB_SSL_REJECT_UNAUTHORIZED=false` seulement pour un Postgres local auto-signé ; refusé au démarrage en production (#177)                                                                                                            |
| `QUEUE_DRIVER`                                                                                    | oui                                                 | `sync` (mono-process) ou `database` (worker) ; pas de `redis` (aucun adapter)                                                                                                                                                                                                                |
| `TRANSMIT_TRANSPORT`                                                                              | non (défaut `postgres`)                             | `postgres` : diffusions du worker relayées au web par `LISTEN/NOTIFY` (§1.3) ; `none` seulement en mono-process                                                                                                                                                                              |
| `LIMITER_STORE`                                                                                   | non (défaut `database`)                             | `database` : compteurs du rate limiting dans `rate_limits`, partagés et persistants (§1.3)                                                                                                                                                                                                   |
| `AI_PROVIDER`                                                                                     | non                                                 | `mistral` ou `none`                                                                                                                                                                                                                                                                          |
| `MISTRAL_API_KEY`, `MISTRAL_MODEL`                                                                | si `mistral`                                        | clé ; `mistral-small-latest`                                                                                                                                                                                                                                                                 |
| `REGISTRATION_ENABLED`                                                                            | non (défaut `false` en production, `true` ailleurs) | `false` pendant la beta fermée : `/auth/register` redirige vers la connexion, `POST /auth/register` renvoie 403 et le lien « S'inscrire » disparaît. Les comptes se créent depuis l'UI super admin                                                                                           |
| `B2C_REGISTRATION_ENABLED`                                                                        | non (défaut `false` en production, `true` ailleurs) | Inscription des particuliers (épic B2C #93) : `false` jusqu'à l'ouverture (PRODUCTION_CHECKLIST.md) — `/inscription` redirige vers la connexion, `POST /auth/register/candidat` renvoie 403 et le lien « Créer mon compte » disparaît de la connexion. Indépendant de `REGISTRATION_ENABLED` |
| `SEO_INDEXING`                                                                                    | non (défaut `false`)                                | `false` (`noindex, nofollow` + `robots.txt` en `Disallow: /`) tant que l'indexation n'est pas décidée ; `true` uniquement sur le domaine final (`config/seo.ts`)                                                                                                                             |
| `STRIPE_ENABLED`                                                                                  | non (défaut `false`)                                | Forfait particuliers (épic B2C #90, `config/billing.ts`) : `false` tant que les CGV (`/cgv`) ne sont pas validées ; aucun paiement ne démarre et l'UI annonce « bientôt disponible »                                                                                                         |
| `B2C_RESULTS_PRICE_CENTS`                                                                         | non (défaut `4900`)                                 | Prix TTC du forfait particuliers, en centimes                                                                                                                                                                                                                                                |
| `STRIPE_SECRET_KEY`                                                                               | si `STRIPE_ENABLED=true`                            | `sk_live_…` (clé secrète Stripe, `config/stripe.ts`) ; le serveur refuse de démarrer sans elle quand le paiement est activé. Voir `docs/STRIPE.md`                                                                                                                                           |
| `STRIPE_WEBHOOK_SECRET`                                                                           | si `STRIPE_ENABLED=true`                            | `whsec_…` du endpoint `POST /webhooks/stripe` (#104)                                                                                                                                                                                                                                         |
| `GOOGLE_SITE_VERIFICATION`                                                                        | non                                                 | jeton Google Search Console ; la balise n'est rendue que s'il est défini                                                                                                                                                                                                                     |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`                            | oui en production                                   | stockage des fichiers (`config/cloudinary.ts`) ; le serveur refuse de démarrer en production s'il en manque une. Optionnelles en dev (seul l'export PDF échoue). Voir [§ stockage des fichiers](#stockage-des-fichiers-cloudinary)                                                           |
| `SENTRY_DSN`                                                                                      | non (recommandé)                                    | DSN d'un projet Sentry **en région EU** (plan gratuit). Absent : aucune erreur n'est envoyée, seulement les logs. Voir [§ suivi des erreurs](#suivi-des-erreurs-sentry)                                                                                                                      |
| `SENTRY_ENVIRONMENT`                                                                              | non (défaut `NODE_ENV`)                             | `production`, `staging`… pour séparer les environnements dans Sentry                                                                                                                                                                                                                         |
| `SENTRY_RELEASE`                                                                                  | non                                                 | sha du commit déployé (`git rev-parse HEAD`)                                                                                                                                                                                                                                                 |
| `MAIL_PROVIDER`                                                                                   | **`resend` en production** (défaut `console`)       | `resend` avec un domaine vérifié (garde au démarrage, `config/mail.ts`) ; `console` refusé au démarrage en production (#177)                                                                                                                                                                 |
| `MAIL_ALLOW_CONSOLE_IN_PRODUCTION`                                                                | non (défaut `false`)                                | `true` : accepte `console` en production (test de fumée) ; sortie masquée hors développement (adresse réduite, type d'e-mail, ni sujet ni corps)                                                                                                                                             |
| `MAIL_FROM_EMAIL`                                                                                 | **oui en production** (vérifié au démarrage, #177)  | adresse du domaine vérifié, jamais `@resend.dev` avec `resend`                                                                                                                                                                                                                               |
| `MAIL_FROM_NAME`                                                                                  | non                                                 | nom d'expéditeur                                                                                                                                                                                                                                                                             |
| `RESEND_API_KEY`                                                                                  | si `MAIL_PROVIDER=resend`                           | clé Resend                                                                                                                                                                                                                                                                                   |
| `ADMIN_CONTACT_EMAIL`                                                                             | non                                                 | destinataire des demandes de contact / démo                                                                                                                                                                                                                                                  |
| `MAIL_RESEND_TEST_MODE`, `MAIL_RESEND_TEST_EVENT`, `MAIL_RESEND_TEST_TO`, `MAIL_RESEND_TEST_FROM` | non (ignorées en production)                        | boîtes de test Resend hors production, voir `docs/MAIL.md`                                                                                                                                                                                                                                   |
| `PAYMENT_ALERT_EMAIL`                                                                             | non (**à renseigner avec `STRIPE_ENABLED=true`**)   | alerte à chaque forfait réglé et à chaque doublon à rembourser ; vide : aucun envoi                                                                                                                                                                                                          |
| `EXPERT_REQUEST_ALERT_EMAIL`                                                                      | non                                                 | alerte à chaque demande d'accompagnement ; vide : aucun envoi                                                                                                                                                                                                                                |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`                                                                   | pour `seed` seulement                               | super admin (§2.4, §3.3) ; `ADMIN_EMAIL` = l'adresse du compte s'il existe déjà                                                                                                                                                                                                              |
| `APP_NAME`                                                                                        | non                                                 | nom du logger                                                                                                                                                                                                                                                                                |

Hors schéma (lues par Node) :

| Variable       | Rôle                                                                        |
| -------------- | --------------------------------------------------------------------------- |
| `TZ`           | `Europe/Paris` (nom IANA ; `UTC+2` en notation POSIX signifie UTC−2)        |
| `NODE_OPTIONS` | `--max-old-space-size`, posé par `deploy/compose.yml` (384 web, 256 worker) |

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
   rangé sous `career-transition/`, puis `production` ou `dev`). Cette racine
   garde l'ancien nom du projet : la changer rendrait introuvables les fichiers
   déjà stockés.
2. _Settings → API Keys_ : renseigner `CLOUDINARY_CLOUD_NAME`,
   `CLOUDINARY_API_KEY` et `CLOUDINARY_API_SECRET` sur le web **et** le
   worker (`.env` du compose).
3. Région : le stockage est aux États-Unis par défaut (transfert encadré par
   les clauses contractuelles types, voir `SUBPROCESSORS`). Un hébergement UE
   relève d'une offre payante (issue #24).

Vérification : générer un export depuis la synthèse d'un candidat, puis le
télécharger depuis la page _PDF générés_ (conseiller) ou _Exports PDF_
(super admin).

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
5. Vérifier après déploiement, dans le dossier de la stack :

   ```bash
   sudo docker compose run --rm --entrypoint node jumpujob-app ace.js error-tracking:test
   ```

   L'erreur « Test du suivi des erreurs (error-tracking:test) » doit apparaître
   dans Sentry avec sa stack, l'environnement et la release. Sans DSN, la
   commande échoue avec « SENTRY_DSN non défini ».
