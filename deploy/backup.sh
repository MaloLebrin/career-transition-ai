#!/usr/bin/env bash
# Sauvegarde Postgres du compose de production (docs/DEPLOYMENT.md §2.6).
# Cron conseillé : 15 3 * * * /opt/stacks/jumpujob/backup.sh >> /opt/stacks/jumpujob/backup.log 2>&1
set -euo pipefail
# Un dump contient des données personnelles : lisible par son propriétaire seul.
umask 077
cd "$(dirname "$0")"

# Lecture ciblée plutôt que `source .env` : des valeurs contiennent des espaces.
read_env() { grep -E "^$1=" .env | tail -n1 | cut -d= -f2-; }
DB_USER=$(read_env DB_USER)
DB_DATABASE=$(read_env DB_DATABASE)

mkdir -p backups
F="backups/jumpujob-$(date +%F-%H%M%S).sql.gz"
docker compose exec -T postgres pg_dump -U "$DB_USER" "$DB_DATABASE" | gzip > "$F"
[ -s "$F" ] || { echo "sauvegarde vide : $F" >&2; exit 1; }
find backups -name '*.sql.gz' -mtime +14 -delete
echo "$F"

# Copie hors machine : dans une ligne de cron séparée (docs/DEPLOYMENT.md §2.6),
# deploy.sh remplace ce fichier à chaque mise en production.
