# 2026-12-29 — Liens envoyés par e-mail : un usage explicite par jeton

La table `onboarding_tokens` sert à trois sortes de liens : activation d'un
compte, vérification d'une adresse (#98) et changement d'adresse (#143). Chaque
jeton enregistre désormais son usage, et un lien ne sert qu'à celui-ci.

- **Modèle.** Colonne `purpose` (`ONBOARDING_TOKEN_PURPOSES` : `activation`,
  `email_verification`, `email_change`), obligatoire dans
  `OnboardingToken.createForUser` et sans valeur par défaut en base. Deux
  contraintes `CHECK` : valeurs autorisées, et `new_email` renseigné si et
  seulement si l'usage est `email_change`.
- **Lecture.** `OnboardingTokensService.findForOnboarding` n'accepte que les
  liens d'activation, `findForEmailVerification` que les liens de vérification
  et de changement d'adresse. Un lien présenté sur une autre route est traité
  comme inconnu et n'est pas consommé.
- **Mots de passe.** Choisir un mot de passe (activation, réinitialisation,
  changement une fois connecté) invalide les liens d'activation encore actifs
  du compte. Une demande de changement d'adresse en cours est conservée.
- **Vérification d'adresse.** L'envoi d'un lien de vérification n'invalide plus
  que les précédents liens de vérification, pas une invitation en cours.
- **Liens déjà envoyés.** Migration `1791000001770` : les invitations de comptes
  pas encore activés et les changements d'adresse en cours restent valables ;
  les autres jetons de comptes déjà activés deviennent des liens de vérification.
- **Tests.** Functional `onboarding/onboarding_token.spec.ts` (usages croisés,
  invitation et renvoi de bout en bout), migration (reprise, contraintes),
  services de jetons, de mots de passe et de vérification, factory.
- **Docs.** `docs/ONBOARDING.md`, `docs/MAIL.md`, `CLAUDE.md`.
