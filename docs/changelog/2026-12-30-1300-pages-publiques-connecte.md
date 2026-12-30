# 2026-12-30 — Pages légales, contact et tarifs lisibles une fois connecté (#224)

Un utilisateur connecté qui ouvrait `/confidentialite`, `/mentions-legales`, `/securite`, `/contact`
ou `/tarifs` était renvoyé vers son tableau de bord, y compris depuis les liens des CGU et des CGV.

- **Cause.** Ces pages étaient dans le groupe `guest` de `start/routes/public.ts`.
- **Routes.** Toutes les pages de contenu (légales, contact, tarifs, parcours, méthodologie, offre,
  cabinets, qui sommes-nous) passent en `silentAuth`. `/`, `/auth/login`, `/auth/register` et
  `/inscription` restent réservées aux invités : l'adresse du site mène toujours un connecté à son
  espace.
- **En-tête et pied de page.** Connecté, « Mon espace » (`/dashboard`) remplace « Se connecter » et
  l'inscription, sur ordinateur et sur mobile ; le logo y mène aussi.
- **Contenu.** Les boutons d'inscription et de liste d'attente (tarif, parcours, qui sommes-nous,
  cabinets) deviennent « Mon espace » ; le formulaire de liste d'attente du tarif est masqué.
- **Contact.** Envoi, limitation, blocage d'expéditeur et message de succès inchangés connecté.
- **Tests.** Functional (chaque page × chaque type de compte, plafond SQL, contact), Vitest et E2E.
