# 2026-12-24 — Déploiement : SSH direct vers le VPS, sans Tailscale

Le job `deploy` rejoignait un réseau Tailscale avant de se connecter au VPS. Il passe désormais par l'adresse publique, comme une autre application du même serveur : ni compte ni client OAuth Tailscale à gérer.

- **Workflow.** L'étape Tailscale disparaît de `docker.yml`. La clé d'hôte du VPS vient du secret `DEPLOY_KNOWN_HOSTS` au lieu d'être relevée pendant le job : sur Internet, la relever accepterait n'importe quel serveur. Un secret manquant arrête le job avec un message clair.
- **Secrets.** L'environnement `production` attend `DEPLOY_SSH_KEY`, `DEPLOY_HOST` (adresse IP publique) et `DEPLOY_KNOWN_HOSTS`. `TS_OAUTH_CLIENT_ID` et `TS_OAUTH_SECRET` ne servent plus.
- **VPS.** La ligne `authorized_keys` de `deploy-jumpujob` perd son filtre `from=` (les runners GitHub n'ont pas d'adresse fixe). La clé ne peut toujours lancer que `deploy.sh <sha>`.
- **Test.** `deploy_script.spec.ts` vérifie que le job n'accepte que la clé d'hôte enregistrée.
