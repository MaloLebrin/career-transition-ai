# 2026-11-28 — Concurrence : licences, dernier admin, chat et demandes d'expert (#173)

Plusieurs contrôles « lire puis écrire » laissaient passer deux requêtes simultanées :
deux créations prenaient ensemble la dernière licence, deux admins pouvaient se
désactiver l'un l'autre et laisser le cabinet sans admin, et une violation d'index
unique remontait en 500 au lieu d'une erreur métier.

- **Licences.** `EmployeesService.assertCandidateSeatAvailable` et
  `TeamMembersService.assertAdvisorSeatAvailable` prennent le verrou
  `organizations … FOR UPDATE` (`#utils/organization_lock`) dans la transaction qui
  écrit : `create`, `inviteAdvisor` et la réactivation d'un membre comptent puis
  écrivent sous ce verrou.
- **Contournement du plafond.** `EmployeesService.restore()` ne vérifiait rien : sortir une
  fiche des archives reprend une licence et lève `CandidateLicenseLimitReachedError` au
  plafond.
- **Dernier admin.** `changeRole` et `setDisabled` relisent le membre et vérifient
  `assertNotLastAdmin` sous le même verrou.
- **Invitation d'un conseiller.** Compte et jeton en une transaction ; l'e-mail part
  après le commit.
- **Chat.** `sendAsExpert` prend une conversation de la file par la même mise à jour
  conditionnelle que `claim` (le perdant reçoit une 404 au lieu d'écraser
  l'attribution) ; deux premières visites simultanées relisent la conversation au lieu
  d'une 500 ; message et horodatages de la conversation sont écrits en une transaction,
  diffusés après le commit.
- **Demandes d'expert.** La violation de `expert_requests_one_pending_per_employee`
  devient `ExpertRequestAlreadyPendingError` (409).
- **Utilitaire.** `#utils/unique_violation` (`isUniqueViolation`, `onUniqueViolation`) :
  écriture isolée dans un savepoint, violation `23505` d'un index précis confiée à un
  repli. `UserEmailService.isUniqueViolation` s'appuie dessus.
- **Exercices et profil.** `ExerciseResultsService.saveResult` écrit le résultat et
  recalcule les étapes du plan en une transaction (analyse IA et notification après le
  commit), sans chaînes magiques `'draft'` / `'completed'`. `CandidatProfileService.updateForUser`
  ouvre toujours sa transaction, listes envoyées ou non ; un compte sans fiche reçoit
  `CandidateProfileNotFoundError` (404) dans tous les cas.
- **Tests.** `tests/functional/concurrency/` : `Promise.allSettled` de deux appels
  (licences candidat et conseiller, restauration, réactivation, dernier admin, première
  visite du chat, réponse de deux experts, demande d'expert), en connexions réelles —
  tous échouent sur le code d'avant. Non-régression unitaire de `restore()` au plafond
  et du rollback du profil ; tests miroirs des deux utilitaires.
