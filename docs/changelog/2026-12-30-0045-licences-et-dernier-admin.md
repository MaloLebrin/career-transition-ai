# 2026-12-30 — Licences et dernier administrateur : contrôlés sur tous les chemins (#214)

Certains chemins activaient un candidat ou un conseiller sans vérifier les licences du cabinet, ou pouvaient lui retirer son dernier administrateur.

- **Fiches candidat.** `EmployeesService` est le seul passage d'une fiche existante vers `active` (`restore`, `completeOnboarding`) : le cabinet puis la fiche sont verrouillés dans la transaction qui écrit, et la licence est contrôlée si la fiche sort des archives. L'ancien ordre de verrouillage de `restore` pouvait s'interbloquer avec la réassignation des candidats.
- **Fin d'onboarding sans licence libre.** La saisie du candidat est enregistrée, sa fiche reste archivée et un message l'invite à contacter son conseiller. La page reste ouverte ; rechargée, elle reprend compétences, expériences et formations. Un onboarding déjà terminé ne change plus le statut.
- **Champs retirés.** `status`, `onboarded` et `nextAppointment` de la mise à jour d'une fiche, `onboarded` du profil candidat. Aucun écran ne s'en servait hors onboarding.
- **Super admin.** Mêmes garde-fous que l'administrateur du cabinet, sans dérogation : licence conseiller à la création, au changement de rôle et à la réactivation ; dernier admin actif protégé de la rétrogradation, de la désactivation et de la suppression. Seule exception : désactiver ou supprimer l'unique compte d'un cabinet, pour pouvoir le fermer.
- **Expert promu.** Un expert qui devient conseiller ou admin prend une licence, côté cabinet aussi.
- **Fenêtre « Nouvel utilisateur ».** Un refus la laisse ouverte, avec la saisie et le motif.
- **Plateforme.** Particuliers et équipe interne restent sans plafond.
- **Tests.** Un test de non-régression par chemin, courses simultanées dans `tests/functional/concurrency/`, parcours E2E de l'onboarding refusé.
