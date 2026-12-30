# 2026-12-30 — Paiement du forfait : chaque paiement a une issue (#212)

- **Page de retour.** Un paiement refusé, annulé, remboursé, en double ou incohérent n'est plus
  annoncé « en cours » : chaque état a son message et une sortie (réessayer ou écrire à l'équipe).
  Une ligne annulée ou en échec est relue chez Stripe avant d'inviter à réessayer.
- **Balayage horaire.** `SweepStalePaymentsJob` recoupe avec Stripe les paiements restés en attente
  plus d'une heure et reprend les déblocages dont les effets n'ont pas abouti. Aucun paiement réglé
  n'est annulé ; si Stripe est injoignable, aucun statut ne change.
- **Déblocage.** Les analyses et la notification ne partent plus qu'une fois quand le webhook et le
  retour navigateur arrivent ensemble.
- **Chiffre d'affaires.** Un doublon à rembourser n'est plus compté.
- **Accompagnement.** Après un remboursement ou un retrait d'accès, la demande en attente est
  clôturée ; un expert déjà assigné le reste. L'assignation revérifie le droit.
- **Tests.** États de retour, balayage, instances simultanées, webhook et parcours E2E, sans appel
  réseau. Aucune migration.
