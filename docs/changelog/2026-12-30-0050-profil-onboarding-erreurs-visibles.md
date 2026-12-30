# 2026-12-30 — Profil et onboarding : rien ne se perd en silence (#226)

Un candidat ne pouvait pas effacer son poste, son objectif ou son résumé, un envoi refusé ne montrait rien, et une expérience sans date lisible disparaissait. Un compte sans fiche tombait sur un « 401 » nu.

- **Profil.** Un champ facultatif vidé est effacé, un champ absent garde sa valeur. Vider le nom est refusé sous le champ.
- **Onboarding.** Les champs à corriger sont récapitulés, annoncés et accessibles d'un clic, dans le bon onglet ; la saisie est conservée après un refus ou un retour à l'étape précédente. Les expériences et formations incomplètes ou sans date lisible sont signalées avant l'envoi et refusées par le serveur.
- **Import de CV.** Un échec est expliqué et la saisie à la main reste possible. Un CV incomplet n'efface plus ce qui était saisi.
- **Compte candidat sans fiche.** Page d'erreur 404 avec déconnexion, sans boucle de redirection.
- **Inscription d'un cabinet.** Les erreurs du serveur s'affichent en français sous leur champ.
- **Compétences.** Le catalogue global est réutilisé d'abord, puis celui du cabinet, sans tenir compte de la casse ni des espaces, et sans doublon en cas d'ajouts simultanés (`#services/skills_catalog_service`). Les doublons déjà enregistrés ne sont pas fusionnés.
