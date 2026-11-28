# 2026-11-28 — Concurrence : licences, dernier admin, chat et demandes d'expert (#173)

Plusieurs contrôles « lire puis écrire » laissaient passer deux requêtes simultanées :
deux créations prenaient ensemble la dernière licence, deux admins pouvaient se
désactiver l'un l'autre et laisser le cabinet sans admin, et une violation d'index
unique remontait en 500 au lieu d'une erreur métier.

- **Licences.** `EmployeesService.assertCandidateSeatAvailable` et
  `TeamMembersService.assertAdvisorSeatAvailable` prennent le verrou
  `organizations … FOR NO KEY UPDATE` (`#utils/organization_lock`, via
  `#utils/row_lock`) dans la transaction qui écrit : `create`, `inviteAdvisor` et la
  réactivation d'un membre comptent puis écrivent sous ce verrou. `FOR NO KEY UPDATE`
  plutôt que `FOR UPDATE` : les insertions qui référencent le cabinet (comptes, fiches,
  compétences…) ne sont pas bloquées. L'organisation plateforme, sans limite, n'est pas
  verrouillée.
- **Contournement du plafond.** `EmployeesService.restore()` ne vérifiait rien : sortir une
  fiche des archives reprend une licence et lève `CandidateLicenseLimitReachedError` au
  plafond. La fiche est relue sous verrou : un double clic sur « Restaurer » ne renvoie
  plus de faux refus de licence.
- **Dernier admin et réassignation.** `changeRole` et `setDisabled` relisent le membre
  et vérifient `assertNotLastAdmin` sous le même verrou ; `reassignCandidates` aussi,
  pour ne jamais confier des candidats à un membre désactivé au même moment.
- **Invitation d'un conseiller.** Compte et jeton en une transaction ; l'e-mail part
  après le commit.
- **Chat.** `sendAsExpert` prend une conversation de la file par la même mise à jour
  conditionnelle que `claim`, dans la transaction du message (le perdant reçoit une 404
  au lieu d'écraser l'attribution ; le même expert qui arrive second — double clic, deux
  réponses rapprochées — n'a pas d'erreur) ; deux premières visites simultanées relisent la conversation au lieu
  d'une 500 ; message et horodatages de la conversation sont écrits en une transaction,
  diffusés après le commit.
- **Demandes d'expert.** La violation de `expert_requests_one_pending_per_employee`
  devient `ExpertRequestAlreadyPendingError` (409).
- **Utilitaire.** `#utils/unique_violation` (`isUniqueViolation`, `onUniqueViolation`) :
  écriture isolée dans un savepoint, violation `23505` d'un index précis confiée à un
  repli. `UserEmailService.isUniqueViolation` s'appuie dessus.
- **Exercices et profil.** `ExerciseResultsService.saveResult` écrit le résultat et
  recalcule les étapes du plan en une transaction (analyse IA et notification après le
  commit), sans chaînes magiques `'draft'` / `'completed'`. `saveResult` et `saveDraft`
  verrouillent la fiche du candidat (`FOR NO KEY UPDATE`), même avant le premier
  résultat : deux premiers enregistrements simultanés ne créent qu'une ligne (plus de
  500), et un enregistrement automatique tardif n'écrase plus les réponses d'un
  résultat terminé. Le repli de `saveDraft` sur violation d'index devient inutile. `CandidatProfileService.updateForUser`
  ouvre toujours sa transaction, listes envoyées ou non ; un compte sans fiche reçoit
  `CandidateProfileNotFoundError` (404) dans tous les cas.
- **Tests.** `tests/functional/concurrency/` : `Promise.allSettled` de deux appels
  (licences candidat et conseiller, restauration et double restauration, réactivation,
  dernier admin, réassignation, première visite du chat, réponses de deux experts ou du
  même expert, double prise, demande d'expert, premiers résultats d'exercice,
  brouillon tardif), en connexions réelles. Non-régression unitaire de `restore()` au plafond
  et du rollback du profil ; tests miroirs des deux utilitaires.
