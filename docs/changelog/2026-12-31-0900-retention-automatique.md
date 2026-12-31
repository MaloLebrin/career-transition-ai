# 2026-12-31 — Rétention automatique des données (#195)

Les durées de conservation publiées s'appliquent désormais seules, chaque nuit, là où l'effacement automatique a été décidé.

- **Comptes particuliers inactifs** : effacés après 3 ans sans connexion ni visite, jamais sans un e-mail d'avertissement réellement parti depuis au moins 30 jours. Se connecter suffit à tout annuler. Pour les comptes existants, le décompte part de la mise en ligne.
- **Exclus et signalés à l'équipe** : paiement ou demande d'accompagnement en attente, accompagnement par un expert en cours, compte désactivé. Les paiements réglés restent conservés, anonymisés.
- **Dernière activité** : `users.last_activity_at`, mise à jour à la connexion puis au plus une fois par jour ; la consultation « en tant que » par un super admin ne compte pas.
- **Notifications** : supprimées au bout d'un an. **Demandes de contact** et liste d'attente : 3 ans après le dernier message de l'adresse.
- **Dossiers de cabinet** : aucune purge automatique, la procédure manuelle reste en place.
- **Page de confidentialité** : dit ce qui est automatique et ce que l'équipe traite elle-même.
- **Mise en ligne** : deux migrations ; vérifier que le worker tourne (`node ace queue:scheduler:list`).
