# 2026-12-30 — Organisations : le slug ne change plus au renommage (#272)

- **Renommage.** Le slug est généré à la création, puis ne change que s'il est modifié à la main.
  Vidé dans le formulaire, il est conservé. Les formulaires du cabinet et du super admin affichent
  les valeurs enregistrées.
- **Format.** Un slug saisi n'accepte que des minuscules sans accent, des chiffres et des tirets,
  avec l'erreur sous le champ. Un ancien slug hors format reste accepté tant qu'il n'est pas
  modifié ; rien n'est renommé en base.
- **Accents.** « Cabinet Élan » donne `cabinet-elan` au lieu de `cabinet-lan`, pour les nouvelles
  organisations et compétences (ou une compétence renommée).
- **Fenêtre de création.** Elle passe sur `ui/Modal` : plus coupée par l'en-tête sur un petit
  écran, et elle ne se ferme plus pendant l'envoi.
