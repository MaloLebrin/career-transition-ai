#!/usr/bin/env bash
# Mise en production sur le VPS — voir docs/DEPLOYMENT.md §2.8.
#
#   deploy.sh <sha>    déploie ghcr.io/malolebrin/career-transition-ai:<sha>
#
# <sha> : SHA complet (40 caractères hexadécimaux) d'un commit de `main` dont
# l'image a été publiée par `.github/workflows/docker.yml`. Redéployer un SHA
# précédent = retour arrière (les migrations ne reculent pas).
#
# Installé dans `/opt/stacks/jumpujob/deploy.sh`, propriété de root, et lancé par
# l'utilisateur `deploy-jumpujob` via `sudo` (ForceCommand SSH). Le script n'est PAS
# mis à jour par le déploiement : il tourne en root, il ne se réécrit pas depuis
# Internet. Une nouvelle version se copie à la main.
set -Eeuo pipefail
umask 077

STACK_DIR="${STACK_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
REPO="MaloLebrin/career-transition-ai"
IMAGE="ghcr.io/malolebrin/career-transition-ai"
HEALTH_TIMEOUT_S="${HEALTH_TIMEOUT_S:-180}"
# Surcharge propre au VPS (proxy partagé), facultative et jamais remplacée :
# voir compose.vps.example.yml.
LOCAL_OVERRIDE="compose.vps.yml"
# Token GitHub en lecture seule (Contents: read), utile seulement si le dépôt
# devient privé. Propriété de root, mode 0600.
GITHUB_TOKEN_FILE=".github_token"
# Repris du dossier `deploy/` du dépôt au SHA déployé, donc écrasés à chaque
# fois : une personnalisation va dans `.env` ou dans la surcharge.
SYNCED_FILES=(compose.yml Caddyfile backup.sh)

log() { echo "[deploy] $*"; }
fail() {
  echo "[deploy] ERREUR : $*" >&2
  exit 1
}

# Une seule valeur acceptée, strictement : elle arrive de SSH
# (`$SSH_ORIGINAL_COMMAND`) et finit dans une URL et un tag d'image.
SHA="${1:-}"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || fail "SHA attendu (40 caractères hexadécimaux), reçu : « ${SHA:0:64} »"
[ "$#" -eq 1 ] || fail "un seul argument attendu"

cd "$STACK_DIR"
[ -f .env ] || fail "$STACK_DIR/.env absent"

# Un déploiement à la fois, CI ou manuel.
exec 9>"$STACK_DIR/.deploy.lock"
flock -n 9 || fail "un autre déploiement est en cours"

# L'environnement l'emporte sur `.env`, qui n'est réécrit qu'une fois la
# nouvelle version en service.
export APP_IMAGE="$IMAGE:$SHA"
unset COMPOSE_FILE COMPOSE_PROJECT_NAME

# compose_in <dossier du compose.yml> <arguments…>
compose_in() {
  local files=(-f "$1/compose.yml")
  shift
  if [ -f "$LOCAL_OVERRIDE" ]; then files+=(-f "$STACK_DIR/$LOCAL_OVERRIDE"); fi
  docker compose --project-directory "$STACK_DIR" "${files[@]}" "$@"
}
compose() { compose_in "$STACK_DIR" "$@"; }
is_running() { [ -n "$(compose ps -q --status running "$1" 2>/dev/null || true)" ]; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
trap 'echo "[deploy] ERREUR : échec à la ligne $LINENO" >&2' ERR

# 1. Fichiers de la stack au SHA demandé, dans un dossier temporaire.
github_token=""
if [ -f "$GITHUB_TOKEN_FILE" ]; then
  github_token="$(tr -d '[:space:]' <"$GITHUB_TOKEN_FILE")"
  [[ "$github_token" =~ ^[A-Za-z0-9_]+$ ]] || fail "$STACK_DIR/$GITHUB_TOKEN_FILE vide ou invalide"
fi
# En-têtes passés à curl par un descripteur (`-H @fichier`), jamais en
# argument : la ligne de commande est lisible par tous dans `ps`.
github_headers() {
  echo "Accept: application/vnd.github.raw+json"
  if [ -n "$github_token" ]; then echo "Authorization: Bearer $github_token"; fi
}
log "Récupération des fichiers de la stack ($SHA)"
for f in "${SYNCED_FILES[@]}"; do
  curl -fsSL --retry 3 -H @<(github_headers) -o "$tmp/$f" \
    "https://api.github.com/repos/$REPO/contents/deploy/$f?ref=$SHA" ||
    fail "téléchargement de deploy/$f impossible (dépôt devenu privé : voir $GITHUB_TOKEN_FILE)"
done
compose_in "$tmp" config -q || fail "compose.yml invalide au SHA $SHA"

# 2. Image tirée avant de toucher aux fichiers ou à la stack en service.
log "Pull de $APP_IMAGE"
compose_in "$tmp" --profile ops pull --quiet ||
  fail "pull impossible, rien n'a changé (paquet ghcr privé : docker login ghcr.io en root)"

# 3. Dump avant migration. Rien à sauvegarder sur une installation neuve.
if is_running postgres; then
  log "Dump de la base avant migration"
  ./backup.sh || fail "dump en échec, déploiement annulé, rien n'a changé"
fi

# 4. Les fichiers en place sont gardés de côté jusqu'au succès des migrations.
mkdir "$tmp/previous"
for f in "${SYNCED_FILES[@]}"; do
  if [ -f "$f" ]; then cp -p "$f" "$tmp/previous/$f"; fi
  mode=0644
  if [[ "$f" == *.sh ]]; then mode=0755; fi
  install -m "$mode" "$tmp/$f" "$f"
done
worker_was_running=false
abort_migration() {
  log "Retour aux fichiers précédents, l'ancienne version reste en service"
  for f in "${SYNCED_FILES[@]}"; do
    if [ -f "$tmp/previous/$f" ]; then cp -p "$tmp/previous/$f" "$f"; fi
  done
  if [ "$worker_was_running" = true ]; then compose start worker || true; fi
  fail "$1"
}

# 5. Migrations, worker arrêté : elles ne tournent jamais sous un worker de la
# version précédente. L'ancienne version web continue de répondre pendant ce temps.
if is_running worker; then
  worker_was_running=true
  log "Arrêt du worker"
  compose stop worker || abort_migration "arrêt du worker en échec"
fi
log "Migrations"
compose run --rm -T migrate </dev/null || abort_migration "migrations en échec"

# 6. Relance, puis contrôle de /health et du worker.
rollback_hint() {
  if [ -f .image_tag ]; then echo "Retour arrière : $STACK_DIR/deploy.sh $(cat .image_tag)" >&2; fi
}
log "Démarrage de la stack"
if ! compose up -d --remove-orphans; then
  rollback_hint
  fail "docker compose up en échec"
fi
log "Attente de /health (${HEALTH_TIMEOUT_S} s max)"
deadline=$((SECONDS + HEALTH_TIMEOUT_S))
body=""
until body="$(compose exec -T jumpujob-app wget -qO- http://127.0.0.1:8080/health </dev/null 2>/dev/null)" &&
  [[ "$body" == *'"isHealthy":true'* ]] && is_running worker; do
  if [ "$SECONDS" -ge "$deadline" ]; then
    compose ps -a >&2 || true
    compose logs --no-color --tail 100 jumpujob-app worker >&2 || true
    rollback_hint
    fail "/health ou le worker en échec après ${HEALTH_TIMEOUT_S} s (dernière réponse : ${body:-aucune})"
  fi
  sleep 5
done

# 7. Version en service, dans `.env` pour qu'un `docker compose` lancé à la main
# reprenne la même image. Copie puis renommage : jamais de `.env` à moitié écrit.
cp -p .env .env.new
{
  grep -v '^APP_IMAGE=' .env || true
  echo "APP_IMAGE=$APP_IMAGE"
} >.env.new
mv .env.new .env
# Redéployer le même SHA ne doit pas perdre la cible du retour arrière.
if [ -f .image_tag ] && [ "$(cat .image_tag)" != "$SHA" ]; then cp .image_tag .image_tag.previous; fi
echo "$SHA" >.image_tag

log "OK : $SHA en production"
