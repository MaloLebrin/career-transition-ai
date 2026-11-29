# 2026-11-24 — Menu latéral du tableau de bord plus large

Les libellés longs du menu (« Demandes d'accompagnement », « Supervision plateforme ») débordaient
de la carte : le menu n'occupait qu'un sixième de la grille (~185 px).

- **Grille.** `DashboardLayout` réserve au menu une colonne fixe de 17 rem
  (`lg:grid-cols-[17rem_minmax(0,1fr)]`) au lieu de `1/6`, pour les menus super admin, conseiller
  et candidat ; le contenu prend le reste (`min-w-0`).
- **Libellés.** `NavLink` : le libellé peut rétrécir (`min-w-0`) et passe à la ligne dans la carte
  plutôt que d'en sortir.
- **Tests.** `DashboardLayoutSidebar.spec.tsx` (non-régression sur la colonne fixe).
- **Position.** Sur grand écran (`xl` et plus), la grille déborde dans la marge gauche du conteneur
  centré (jusqu'à 5 rem) : le menu se décale à gauche du logo et le contenu retrouve sa largeur.
