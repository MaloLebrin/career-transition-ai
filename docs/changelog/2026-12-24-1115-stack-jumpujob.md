# 2026-12-24 — Déploiement : la stack s'appelle `jumpujob`

La stack de production portait le nom provisoire `cta`. Elle prend le nom du produit avant la première mise en production : aucune donnée à migrer.

- **Compose.** Le projet s'appelle `jumpujob` (conteneurs, réseau et volumes en `jumpujob_…`) et le service web `jumpujob-app`. Le nom reste unique sur le réseau d'un proxy partagé, où un simple `app` recevrait les visiteurs d'une autre application.
- **VPS.** Dossier `/opt/stacks/jumpujob`, utilisateur `deploy-jumpujob` (défaut de `DEPLOY_USER` dans `docker.yml`), fichiers `/etc/sudoers.d/jumpujob-deploy` et `51-jumpujob-deploy.conf`.
- **Base de données.** `DB_USER` et `DB_DATABASE` valent `jumpujob` dans `deploy/.env.example`. Sur une installation qui a déjà démarré Postgres, garder les anciennes valeurs.
- **Inchangé.** Le dépôt et l'image gardent leur nom (`ghcr.io/malolebrin/career-transition-ai`).
