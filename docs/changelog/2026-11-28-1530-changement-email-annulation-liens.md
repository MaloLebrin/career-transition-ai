# 2026-11-28 — Changement d'e-mail : annuler une demande, liens de l'ancienne adresse invalidés (#143)

Relevé en revue de la PR #182. Une adresse saisie par erreur ne pouvait pas
être retirée : remettre son adresse actuelle dans le profil laissait le premier
lien valable, et un clic, même des jours plus tard, remplaçait l'adresse de
connexion. Et une fois une nouvelle adresse confirmée, un lien de vérification
envoyé à l'ancienne restait utilisable 7 jours.

- **Annulation explicite.** Le bandeau « Confirmation en attente » des réglages
  porte un bouton « Annuler la demande »
  (`DELETE /dashboard/conseiller/profile/email-change`,
  `EmailVerificationService.cancelEmailChange`) : le lien envoyé à la nouvelle
  adresse devient invalide. Soumettre le profil avec l'adresse actuelle — ce
  que fait le formulaire quand seul le nom change — ne touche pas à la demande.
- **Liens de l'ancienne adresse.** La confirmation d'une nouvelle adresse
  (`OnboardingTokensService.consumeForEmailVerification`) invalide tous les
  autres liens encore actifs du compte. Un renvoi du lien de vérification
  (`sendLink`) n'invalide plus que les liens sans `newEmail` : il n'annule plus
  en silence un changement que le profil affiche comme en attente.
- **Tests.** Service (nom seul modifié, annulation, ancien lien de
  vérification après le changement, renvoi qui conserve la demande),
  contrôleur, parcours functional du profil, `ProfileForm` (bouton
  d'annulation).
