# 2026-12-29 — Paiement du forfait : une session validée n'est plus annulée à tort (#211)

- **Cause.** Un nouveau clic sur « Payer » annulait localement toute session Stripe qui n'était plus
  ouverte, y compris une session validée en attente de règlement, et en créait une autre. Un paiement
  reçu ensuite sur la ligne annulée était ignoré. Une session abandonnée restait par ailleurs payable
  chez Stripe.
- **Correctif.** Une session validée n'est jamais annulée et bloque un nouveau départ (message « Votre
  paiement est en cours de confirmation »). Une session abandonnée est expirée chez Stripe avant d'être
  annulée. Un paiement reçu sur une ligne annulée ou en échec ouvre l'accès ; si l'accès est déjà
  ouvert, il est signalé comme doublon à rembourser (Sentry et `PAYMENT_ALERT_EMAIL`). Un paiement
  remboursé ne rouvre pas l'accès. Deux clics simultanés mènent à la même page de paiement.
- **Moyens de paiement.** Carte uniquement, comme l'annoncent les CGV : Apple Pay et Google Pay restent
  possibles, Link est masqué. `payment_method_types` étant refusé par la version d'API Stripe installée,
  la restriction passe par `allowed_payment_method_types`. La carte doit être activée dans le tableau de
  bord Stripe. Aucune migration.
- **Tests.** Sessions en attente, expirées ou payées pendant l'expiration, rejeu du webhook,
  remboursement, doublons, double clic et encaissements simultanés, sans appel réseau.
