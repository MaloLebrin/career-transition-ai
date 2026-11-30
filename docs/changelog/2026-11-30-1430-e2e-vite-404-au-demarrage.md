# 2026-11-30 — E2E : Vite figé en 404 au démarrage du serveur (#179)

Les jobs E2E de la CI échouaient de temps en temps dès le préchauffage : toutes les pages
répondaient sans s'hydrater, car `/@vite/client` et `/inertia/app.tsx` étaient servis en 404
jusqu'à l'arrêt du serveur (vu sur la PR #203 et sur `main` après #202). Ce n'était pas un
cache Vite corrompu, mais une course au démarrage, reproduite en local à chaque essai.

- **Cause.** AdonisJS écoute le port HTTP avant d'appeler le `ready()` des providers, où
  `@adonisjs/vite` crée son serveur de dev. Le middleware du paquet lit ce serveur une seule fois,
  dans son constructeur, et c'est un singleton : la sonde `/__e2e/ping` de Playwright (envoyée en
  boucle pendant le démarrage) l'instanciait sans serveur Vite, et toutes les requêtes Vite
  passaient ensuite au routeur, donc en 404. `pnpm dev` était exposé à la même course.
- **Correctif.** `#middleware/vite_dev_server_middleware` remplace celui du paquet dans
  `start/kernel.ts` : même relais vers le serveur de dev, relu à chaque requête. En production
  (build), il n'y a pas de serveur de dev et le middleware passe la main.
- **Sonde honnête.** `GET /__e2e/ping` (attendu par `webServer.url` de Playwright) répond 503
  tant que l'app n'a pas fini `ready()` et que le serveur de dev Vite n'existe pas : préchauffage
  et specs ne partent plus avant Vite.
- **Garde.** Le spec du middleware échoue si `start/kernel.ts` reprend celui de `@adonisjs/vite`
  (ce que ferait `node ace configure @adonisjs/vite`).
- **Vérification.** Serveur E2E lancé avec une sonde dès l'ouverture du port : 3 essais sur 3 en
  404 avec l'ancien middleware, 3 sur 3 en 200 avec le nouveau.
- **Tests.** `tests/unit/middleware/vite_dev_server_middleware.spec.ts`, dont un test de
  non-régression (serveur de dev créé après le middleware) qui échoue avec le middleware du paquet.
  `docs/E2E.md` décrit la cause.
