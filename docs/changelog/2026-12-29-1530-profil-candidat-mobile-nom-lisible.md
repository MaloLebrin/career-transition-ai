# 2026-12-29 — Profil candidat : page à la largeur du mobile, nom lisible

Sur téléphone, le profil du candidat (`/dashboard/candidat/profile`, aussi ouvert par le conseiller)
était plus large que l'écran, et le nom en haut de page s'affichait sombre sur fond sombre.

- **Cause (largeur).** Le conteneur de la page, centré (`mx-auto`) dans une colonne flex, prenait la
  largeur de son contenu le plus large : boutons sans retour à la ligne, adresse e-mail et noms
  longs, lignes de compétence et de document.
- **Cause (nom).** La règle globale des titres (`app.css`, `h1…h4` en `text-ink`) l'emporte sur le
  blanc hérité du bandeau.
- **Correctif.** Conteneur borné à la largeur disponible et textes longs coupés ; sous 640 px,
  en-têtes de cartes, dates, compétences et documents s'empilent et les marges internes sont
  réduites. `Button` gagne `wrapOnMobile` (opt-in) pour les libellés longs. Nom en `text-on-ink`.
  Rendu sur ordinateur inchangé, hormis la couleur du nom.
- **Tests.** E2E à 390 et 320 px (profil rempli, formulaires ouverts, vue conseiller) et contraste
  du nom ; nouveau scénario `b2b-long-profile` ; Vitest pour `Button` et la page.
