# 2026-11-30 — Libellés du menu latéral qui débordaient

Malgré la colonne de 17 rem, « Demandes d'accompagnement » sortait encore de la carte du menu
super admin : le libellé, en capitales espacées (`uppercase tracking-wider`), formait un seul mot
plus large que la place disponible et ne pouvait pas passer à la ligne.

- **`NavLink`.** Libellé en casse de phrase (`text-sm`, DESIGN.md : pas de micro-texte en
  capitales), coupure de mot autorisée (`break-words`), icône, pastille et repère actif en
  `shrink-0` ; pastille en `font-bold` au lieu de `font-black`.
- **`AdvisorSidebar`.** Titres de section en casse de phrase sur le token `text-muted-soft` (au lieu
  de `brand-navy/40`) ; libellés « Supervision plateforme » et « PDF générés ».
- **Tests.** `NavLink.spec.tsx` (non-régression), cliquet `design_tokens.spec.ts` abaissé (231 → 227).
