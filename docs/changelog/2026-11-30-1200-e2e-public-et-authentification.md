# 2026-11-30 — Tests E2E : parcours public et authentification

Deuxième lot de la suite Playwright (`docs/E2E.md`) : zones `public` et `auth`.

- **Contact.** Demande valide (écran « Message envoyé ! » et e-mail de confirmation), champs
  requis signalés, adresse bloquée : même succès et aucun e-mail (le blocage n'est jamais révélé).
- **Liens internes.** Chaque lien interne de l'accueil, des pages cabinets, tarifs et contact mène
  à une page (aucune 4xx/5xx).
- **Inscription cabinet.** Création du compte et arrivée dans l'espace conseiller, adresse déjà
  utilisée (casse ignorée), mot de passe trop court.
- **Mot de passe oublié.** Lien reçu par e-mail → nouveau mot de passe → l'ancien est refusé et le
  nouveau ouvre la session ; lien déjà utilisé, lien expiré, adresse inconnue (même réponse, aucun
  e-mail).
- **Connexion.** Compte désactivé refusé avec son message.
- **Inscriptions fermées.** `/auth/register` et `/inscription` renvoient vers la connexion avec le
  message attendu, le lien « Créer mon compte » disparaît.
- **Harnais.** Surcharge de config par requête (`withConfig`, en-tête `x-e2e-config`) pour tester
  un flag fermé sans second serveur, scénarios `advisor { disabled }` et `blocked-contact`, route
  d'expiration des liens de réinitialisation.
