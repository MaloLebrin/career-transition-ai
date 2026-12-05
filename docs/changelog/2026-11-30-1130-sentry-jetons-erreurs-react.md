# 2026-11-30 — Suivi des erreurs : jetons retirés des URL, erreurs React remontées, écran d'erreur récupérable (#178)

Les liens envoyés par e-mail (onboarding, réinitialisation du mot de passe,
vérification d'e-mail) portent leur jeton dans le chemin : `scrubEvent` ne
retirait que la query string, et les jetons partaient donc chez Sentry. Côté
navigateur, les crashs React n'étaient jamais signalés, et l'écran d'erreur
restait affiché jusqu'au rechargement de la page.

- **Jetons.** Nouveau helper pur `scrubUrl` / `scrubUrlsInText`
  (`#shared/helpers/error_tracking/scrub_url`) : le segment qui suit
  `/onboarding`, `/auth/password-reset` ou `/auth/verify-email`, ainsi que tout
  segment d'allure secrète (32 caractères ou plus, alphabet base64, base64url
  et JWT), devient `:token`, y compris dans une URL relative au protocole
  (`//hôte/…`) ; query string et fragment sont
  retirés, ainsi que les identifiants d'URL (`scheme://user:motdepasse@`). Il
  s'applique à l'URL de la requête, à la transaction (`GET /chemin`), au
  message de l'événement, aux messages d'exception et à la stack. Dans un
  texte, un `/` au milieu d'un mot (`a/b?x=1`, dates) n'est pas pris pour une
  URL.
- **Breadcrumbs.** `beforeBreadcrumb: scrubBreadcrumb` : catégorie `console`
  écartée, champs `url` / `from` / `to` nettoyés quelle que soit la catégorie, champs `http.query` et
  `http.fragment` (rangés à part par Sentry) retirés. L'intégration Console est
  retirée.
- **Erreurs React.** `ErrorBoundary` → `reportClientError` (`sendBeacon`) →
  `POST /client-errors` → `reportError`. Aucun SDK ni DSN dans le bundle,
  l'id utilisateur est lu dans la session, et rien des props n'est envoyé.
  Route exemptée de CSRF, requêtes d'un autre site ignorées, limiteur
  `throttleClientErrors` (10/min par compte ou IP) doublé d'un plafond global
  `throttleClientErrorsGlobal` (60/min tous clients confondus) qui préserve le
  quota Sentry face à une rotation d'IP ou une boucle de crash. Le middleware
  `clientErrorBeacon` écarte, avant tout comptage, ce qui n'est pas
  `Sec-Fetch-Site: same-origin` et force la réponse JSON (un rapport invalide
  ne laisse rien en session). Tag `url` tronqué à 200 caractères, URL complète
  dans `extra`. Une erreur sans message (`new Error()`) part
  avec son nom. Le dédoublonnage côté navigateur purge sa carte (fenêtre de
  10 s, 50 entrées au plus).
- **Écran d'erreur.** Une boundary par layout (`DashboardLayout`,
  `PublicLayout`) affiche une carte dans la page : en-tête et menu restent
  utilisables, « Réessayer » rerend la zone, et une navigation vers un autre
  chemin la remet à zéro (pas un rechargement partiel, qui la recasserait).
  L'écran plein autour de l'app ne propose que le rechargement complet :
  rerendre l'app ramènerait la première page de la session.
- **Garde.** `tests/unit/hygiene/token_routes.spec.ts` échoue si une route
  `:token` n'est pas couverte par `TOKEN_PATH_PREFIXES`.
- **Tests.** Non-régression `scrubEvent` (3 routes à jeton, URL et
  transaction), `scrubBreadcrumb`, `ClientErrorsService`, contrôleur,
  fonctionnel `POST /client-errors` (invité, connecté, autre site, 422, 429),
  Vitest `scrub_url`, `client_error_reporter`, `ErrorBoundary` (remontée,
  remise à zéro après navigation, « Réessayer »), `ErrorFallbackCard` et layouts.
