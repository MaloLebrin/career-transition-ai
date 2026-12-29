# 2026-12-29 — Réglages sur mobile : les messages du profil tiennent dans l'écran

Sur un écran étroit, « Action effectuée avec succès ! » sortait de la page des réglages, qui défilait alors horizontalement (416 px de large pour 390 comme pour 320).

- **Cause.** Le message partage une ligne `flex` sans retour avec le titre « Mon cabinet », et un badge ne passe pas à la ligne.
- **Correctif.** L'en-tête passe à la ligne quand la place manque : le message s'affiche sous le titre. Rien ne change sur grand écran.
- **Adresse longue.** « Confirmation en attente pour … » et le bandeau « Un lien de confirmation a été envoyé à … » élargissaient aussi la page : l'adresse est désormais coupée (`PendingEmailNotice`, `FlashBanner`).
- **Tests.** E2E `conseiller/settings` à 390 et 320 px, sur la largeur réelle de la page (jsdom ne calcule pas la mise en page).
