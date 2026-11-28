# 2026-11-28 — Profil : le nom est enregistré même si le lien de changement d'adresse ne part pas

Un conseiller qui modifiait à la fois son nom et son adresse perdait le nouveau nom
quand l'envoi du lien de confirmation échouait (prestataire d'e-mail en panne) :
`AuthService.updateProfile` demandait le changement d'adresse avant d'enregistrer le
nom, et l'erreur interrompait tout.

- **Correctif.** Sur `EmailChangeLinkNotSentError`, le nom (valide) est enregistré
  avant de relancer l'erreur ; l'adresse reste inchangée et le message d'erreur
  s'affiche comme avant. Une adresse déjà prise (`EmailChangeConflictError`) refuse
  toujours l'ensemble, comme documenté (#143).
- **Tests.** `tests/unit/services/auth_service.spec.ts` : lien non envoyé → nom
  enregistré, adresse inchangée.
