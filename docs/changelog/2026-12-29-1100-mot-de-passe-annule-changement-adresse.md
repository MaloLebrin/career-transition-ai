# 2026-12-29 — Changer de mot de passe annule le changement d'adresse e-mail en attente

Quand le mot de passe d'un compte est changé ou réinitialisé, sa demande de changement d'adresse en attente est annulée : le lien déjà envoyé à la nouvelle adresse devient invalide et « Confirmation en attente pour … » disparaît du profil. Vaut pour les candidats comme pour l'équipe.

- **Une seule règle.** `OnboardingTokensService.invalidateOnPasswordChange` (ex-`invalidateActivationLinks`) invalide les liens d'activation et la demande de changement d'adresse, dans la transaction qui enregistre le mot de passe : changement une fois connecté, réinitialisation par lien et activation du compte.
- **Conservés.** Les liens de simple vérification d'adresse et les demandes des autres comptes. Un mot de passe actuel faux n'annule rien.
- **Sans doublon.** Le bouton « Annuler la demande » et une nouvelle demande passent par `OnboardingTokensService.cancelEmailChanges`.
- **Tests.** Unit (`passwords_service`, `onboarding_tokens_service`), functional (`auth/password_reset`) et E2E (`conseiller/settings`).
