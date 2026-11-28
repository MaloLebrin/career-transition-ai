# 2026-11-28 — Index des clés étrangères, barre latérale et accueil conseiller bornés (#176)

L'accueil conseiller chargeait toutes les fiches du cabinet avec leurs étapes et
leurs exercices pour compter en mémoire, et chaque réponse Inertia sérialisait
les fiches `Employee` complètes (e-mail, résumé, notes privées du conseiller) dans
la prop partagée `employees`, sans borne ni exclusion des fiches supprimées.
Plusieurs clés étrangères très lues n'étaient pas indexées.

- **Index.** Migration `1791000000010_add_foreign_key_indexes` (avec `down()`) :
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
- **Props paresseuses.** `sidebarEmployees`, `notifications` et
  `unreadNotificationsCount` sont des fonctions : calculées lors d'une visite
  complète, jamais lors d'un rechargement partiel (`only: [...]`, brouillons,
  chat, listes) ; liste et compteur de notifications partagent une seule lecture.
  Choix plutôt que `inertia.optional` : la barre latérale est présente sur toutes
  les pages conseiller, une prop optionnelle imposerait une requête de plus à
  chaque navigation.
- **Tests.** Service (bornes, périmètre, colonnes, nombre de requêtes constant),
  middleware (aucune requête tant qu'une prop paresseuse n'est pas lue), accueil
  en functional avec `countQueries` (8 requêtes plafonnées, indépendantes du
  nombre de candidats ; 12 pour l'accueil candidat ; aucune notification relue
  sur un rechargement partiel), migration (index présents et utilisés), front
  (lien « Voir les N candidats », filtre de la barre latérale).
