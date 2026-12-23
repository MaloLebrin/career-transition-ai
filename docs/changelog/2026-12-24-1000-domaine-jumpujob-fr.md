# 2026-12-24 — Domaine public : jumpujob.fr

Le site passe de `transitioncarriere.fr` à `jumpujob.fr`. L'ancien domaine restait affiché comme contact RGPD et servait d'adresse par défaut aux e-mails.

- **Contact.** `PRIVACY_CONTACT_EMAIL` (pages légales, pied de page, contact) et le destinataire par défaut des demandes de contact deviennent `contact@jumpujob.fr`.
- **Expéditeurs par défaut.** `noreply@jumpujob.fr` pour les demandes de contact et les alertes d'équipe ; `MAIL_FROM_EMAIL` reste prioritaire.
- **Configuration.** `.env.production.example` et `deploy/.env.example` : `APP_URL`, `MAIL_FROM_EMAIL` et adresses de contact.
- **Docs.** `docs/DEPLOYMENT.md` (route du proxy), `docs/MAIL.md`, `docs/RGPD.md`, `docs/deploiement/`.
- **Tests.** `tests/unit/hygiene/public_domain.spec.ts` refuse l'ancien domaine dans le code et les modèles d'environnement.
