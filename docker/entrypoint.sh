#!/bin/sh
# Modes de l'image (docs/DEPLOYMENT.md §1.4). Le serveur ne lance jamais les
# migrations : `migrate` est une étape explicite du déploiement (deploy.sh), à
# lancer avant `server` et `worker`.
set -e

MODE="${1:-server}"

case "$MODE" in
  server)
    exec node bin/server.js
    ;;
  worker)
    exec node ace.js queue:work --queue=default,ai,pdfs,analytics
    ;;
  migrate)
    exec node ace.js migration:run --force
    ;;
  seed)
    exec node ace.js db:seed --files database/seeders/admin_seeder
    ;;
  *)
    echo "Unknown mode: $MODE. Use one of: server, worker, migrate, seed."
    exit 1
    ;;
esac
