# 2026-12-29 — Profil : rien n'est enregistré si le lien de changement d'adresse ne part pas

Un conseiller qui modifie à la fois son nom et son adresse voit maintenant sa demande refusée en entier quand l'e-mail de confirmation ne part pas. Jusqu'ici, le nouveau nom était enregistré malgré l'erreur affichée.

- **Remplace** `2026-11-28-2130-profil-nom-enregistre-si-lien-email-non-envoye.md`. Ce choix évitait de perdre le nom saisi ; depuis `2026-12-29-1130-profil-succes-seulement-si-enregistre.md`, une erreur garde la saisie dans le formulaire : il suffit de renvoyer.
- **Comportement.** Nom et adresse restent inchangés en base, comme pour une adresse déjà prise ou un mot de passe faux. Un changement de nom seul s'enregistre toujours, sans e-mail.
- **Message.** « Le lien de confirmation n’a pas pu être envoyé : vos modifications ne sont pas enregistrées. Réessayez dans quelques minutes. », sous le champ de l'adresse.
- **Candidat.** L'adresse y a son propre formulaire, sans le nom : seul le message change.
- **Tests.** Unit (`auth_service`) et functional (`conseiller/profile`, `candidat/email_change`).
