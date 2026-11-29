# 2026-11-28 — Index des clés étrangères, barre latérale et accueil conseiller bornés (#176)

L'accueil conseiller chargeait toutes les fiches du cabinet avec leurs étapes et
leurs exercices pour compter en mémoire, et chaque réponse Inertia sérialisait
les fiches `Employee` complètes (e-mail, résumé, notes privées du conseiller) dans
la prop partagée `employees`, sans borne ni exclusion des fiches supprimées.
Plusieurs clés étrangères très lues n'étaient pas indexées.

- **Index.** Migration `1791000001760_add_foreign_key_indexes` (avec `down()`) :
  `employees (organization_id, account_type, created_at)` et `(advisor_id)`,
  `employee_id` sur `experiences`, `educations`, `notes`, `pdf_exports`,
  `support_plan_steps (employee_id, scheduled_at)`, `exercise_results (employee_id, type)`
  (le seul index existant était partiel), `notes (organization_id)`,
  `pdf_exports (organization_id)` et `(created_at)` pour la purge nocturne.
- **Accueil conseiller.** `#services/advisor_home_service` (`home`) : indicateurs
  en `count(*) FILTER (…)`, 12 fiches détaillées (`ADVISOR_HOME_LIMITS`,
  `#shared/constants/advisor_home`), progression et prochain rendez-vous en
  sous-requêtes, 10 prochains rendez-vous avec `LIMIT` — 4 requêtes quel que soit
  le nombre de candidats. Lien « Voir les N candidats » vers la liste paginée
  quand le cabinet en compte davantage. Le contrôleur ne fait plus de requête.
- **Prop partagée.** `employees` est remplacée par `sidebarEmployees`
  (`{ items, total }`) : rôles de l'espace conseiller seulement (ni candidat, ni
  super admin), colonnes `id`, `name`, `onboarded`, fiches supprimées exclues,
  50 au plus (total par fonction de fenêtre, une requête). La barre latérale
  propose « Voir les N candidats » ou « Chercher dans tous les candidats ». Elle
  ne s'appelle plus comme la prop paginée de `conseiller/employees/List`.
- **Un seul périmètre.** `followedEmployeesScope` (`#services/team_employee_scope_service`)
  sert l'accueil, la barre latérale et la liste paginée `EmployeesService.listForTeam` :
  le total « Voir les N candidats » est celui de la liste où mène le lien. La liste
  exclut désormais les fiches supprimées, et la barre latérale d'un admin de
  l'organisation plateforme inclut ses particuliers, comme la liste. Tri des noms
  à la française (`FRENCH_NAME_ORDER`, collation ICU `fr-x-icu`) : les bases en
  `C.UTF-8` ou sous musl (`postgres:16-alpine`) classaient « Émilie » après « Zoé ».
- **Recherche de la barre latérale.** Filtre par nom seulement (« Filtrer par
  nom… », les e-mails ne sont plus envoyés) ; dès qu'un terme est saisi, le lien
  « Chercher dans tous les candidats » mène à la recherche serveur (nom et
  e-mail). Sur une liste tronquée, l'état vide dit « Pas parmi les 50 premiers
  noms » au lieu d'un faux « Aucun résultat ».
- **Badge des notifications.** `unreadNotificationsCount` est un vrai `count(*)`,
  il ne plafonne plus aux 20 notifications listées.
- **Props paresseuses.** `sidebarEmployees`, `notifications` et
  `unreadNotificationsCount` sont des fonctions : calculées lors d'une visite
  complète, jamais lors d'un rechargement partiel (`only: [...]`, brouillons,
  chat, listes).
  Choix plutôt que `inertia.optional` : la barre latérale est présente sur toutes
  les pages conseiller, une prop optionnelle imposerait une requête de plus à
  chaque navigation.
- **Tests.** Service (bornes, périmètre, colonnes, nombre de requêtes constant),
  middleware (aucune requête tant qu'une prop paresseuse n'est pas lue), accueil
  en functional avec `countQueries` (9 requêtes plafonnées, indépendantes du
  nombre de candidats ; 13 pour l'accueil candidat ; aucune notification relue
  sur un rechargement partiel), migration (index présents et utilisés), front
  (page `conseiller/home/Home`, `AccompanimentsSection`, filtre et états vides de
  la barre latérale), tri français et périmètre commun.
