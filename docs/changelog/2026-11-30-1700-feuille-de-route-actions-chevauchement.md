# 2026-11-30 — Feuille de route : les actions d'un RDV ne masquent plus ses badges

Sur la fiche candidat (conseiller / expert), les boutons verrouiller, modifier et supprimer d'un
RDV s'affichaient au survol en position absolue, par-dessus les badges « À faire » /
« Verrouillée ».

- Les actions rejoignent la ligne des badges (`inertia/pages/dashboard/conseiller/employees/Detail.tsx`) :
  elles réservent leur place, les badges passent à la ligne si besoin.
- Elles apparaissent aussi au focus clavier (`focus-within`), plus seulement au survol.
- Test de non-régression dans `tests/inertia/pages/dashboard/conseiller/employees/Detail.spec.tsx`.
