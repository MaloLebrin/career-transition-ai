# 2026-12-24 — Déploiement sur le VPS par tag de version

Un tag `vX.Y.Z` (`pnpm release`) met maintenant l'application en production, sur un VPS partagé avec d'autres applications. Un merge sur `main` publie l'image sans la déployer.

- **Workflow.** `.github/workflows/docker.yml` : `build-push` publie `ghcr.io/malolebrin/career-transition-ai:<sha>` quand la CI de `main` passe ; `deploy` attend l'image du commit tagué, rejoint le tailnet et lance `deploy.sh <sha>` en SSH. Seuls les runs de CI issus d'un push publient : une PR ouverte depuis la branche `main` d'un fork ne peut pas produire d'image.
- **`deploy/deploy.sh`.** Dump, arrêt du worker, migrations, relance, contrôle de `/health` et du worker. Des migrations en échec laissent l'ancienne version en service.
- **Proxy partagé.** `deploy/compose.vps.example.yml`, à copier sur le VPS : le Caddy de la stack ne démarre pas, et seul le service web rejoint le réseau du proxy.
- **Service renommé.** `app` devient `cta-app` dans `deploy/compose.yml`, et le projet s'appelle `cta` : sur un réseau partagé, un second `app` recevrait une partie des visiteurs.
- **Sauvegardes.** Les dumps ne sont lisibles que par leur propriétaire.
- **CI.** `shellcheck` sur les scripts de `deploy/`.
- **Tests.** `tests/unit/hygiene/deploy_script.spec.ts` : ordre des étapes, échecs, arguments refusés, surcharge, token.
- **À faire une fois** sur le VPS, dans Tailscale et dans GitHub : `docs/DEPLOYMENT.md` §2.8.
