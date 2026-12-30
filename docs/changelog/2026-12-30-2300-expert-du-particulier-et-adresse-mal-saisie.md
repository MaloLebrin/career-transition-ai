# 2026-12-30 — Particuliers : changer ou retirer l'expert, corriger une adresse mal saisie (#236)

Deux impasses du parcours particulier : un expert affecté ne pouvait plus être changé, et une faute de frappe dans l'adresse d'inscription bloquait la confirmation, donc le paiement.

- **Expert.** Depuis `/dashboard/super-admin/b2c`, le super admin remplace l'expert d'un particulier ou le retire, après confirmation. La conversation suit le nouvel expert avec son historique, ou revient dans la file commune ; l'ancien expert perd l'accès à la fiche et au chat. Après un retrait, le particulier peut refaire une demande. Un candidat de cabinet n'est jamais concerné (404).
- **Concurrence.** `ExpertAssignmentService` écrit sous verrou et refuse (409) une action partie d'un écran périmé.
- **Notifications.** Deux types, `expert_unassigned` et `candidate_unassigned` (migration de la contrainte SQL), sans nom de candidat.
- **Adresse mal saisie.** « Adresse incorrecte ? La corriger » dans le bandeau de vérification et sur l'écran de paiement. Avant la fin de l'onboarding, qui ferme le profil, la correction s'ouvre dans une fenêtre sans perdre la saisie. Le mécanisme existant est réutilisé, avec ses limites de débit.
- **Correctifs.** L'onboarding s'ouvrait défilé après l'inscription, bandeau hors de l'écran : la page s'ouvre maintenant en haut. Le message « adresse confirmée » disparaissait quand le lien était ouvert avant la fin de l'onboarding : la redirection vers l'assistant conserve désormais les messages.
- **Limite connue.** Un flux temps réel déjà ouvert par l'ancien expert n'est pas coupé par le changement (voir `docs/CHAT.md`).
- **Tests.** Service, contrôleur, accès de l'ancien expert, course entre deux changements, parcours E2E des deux sujets, 320 px compris.
