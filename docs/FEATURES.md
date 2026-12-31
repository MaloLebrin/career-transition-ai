# Fonctionnalités par rôle

Ce que fait l'application aujourd'hui, vu de chaque rôle. Les scénarios de recette sont dans [MANUAL_TESTS.md](MANUAL_TESTS.md), le détail technique dans les documents cités.

| Rôle                                         | Entrée                                                  | Espace                                      |
| -------------------------------------------- | ------------------------------------------------------- | ------------------------------------------- |
| [Visiteur](#visiteur)                        | —                                                       | Pages publiques                             |
| [Conseiller](#conseiller-de-cabinet)         | Compte créé par l'administrateur du cabinet             | `/dashboard/conseiller`                     |
| [Administrateur](#administrateur-de-cabinet) | Inscription du cabinet (`/auth/register`) ou rôle donné | `/dashboard/conseiller`, droits élargis     |
| [Candidat de cabinet](#candidat-de-cabinet)  | Invitation par e-mail de son conseiller                 | `/dashboard/candidat`                       |
| [Particulier](#particulier)                  | Inscription libre (`/inscription`)                      | `/dashboard/candidat`                       |
| [Équipe interne](#équipe-interne)            | Invitation par le super admin                           | `/dashboard/conseiller`, plus la messagerie |
| [Super admin](#super-admin)                  | Compte créé par le seeder                               | `/dashboard/super-admin`                    |

## Visiteur

- **Pages particuliers** : accueil `/`, `/parcours`, `/tarifs`. Le bouton « Commencer gratuitement » devient « Être prévenu de l'ouverture » tant que `B2C_REGISTRATION_ENABLED` est fermé, et mène à la **liste d'attente** : un seul champ, l'adresse e-mail.
- **Pages cabinets** : `/cabinets` (demande de démo), `/cabinets/tarifs`, `/offre`, `/methodologie`.
- **Autres pages** : `/qui-sommes-nous`, `/contact`, pages légales. Les formulaires de contact arrivent dans la boîte du super admin.
- **Compte** : connexion, mot de passe oublié. Il n'y a pas de choix de rôle : `/auth/register` crée un cabinet et son administrateur, `/inscription` un particulier ; les deux demandent d'accepter les CGU. Un mot de passe choisi fait 8 caractères au moins. Chaque inscription a son flag et est fermée par défaut en production.

## Conseiller de cabinet

Un conseiller n'accède qu'aux candidats **qui lui sont assignés**, partout (listes, liens directs, PDF).

- **Bureau** : compteurs (actifs, en attente d'onboarding, prochains rendez-vous, étapes du mois), vue des accompagnements, prochains rendez-vous.
- **Candidats** : liste paginée avec recherche et filtre par statut ; création et invitation d'un candidat, avec import de son CV ([ONBOARDING.md](ONBOARDING.md)).
- **Fiche candidat**
  - Profil, compétences, expériences, formations, documents (PDF, Word ou image, 10 Mo, 30 au plus).
  - Notes d'accompagnement, lues par l'équipe qui accède à la fiche ; notes de suivi, partagées avec elle ou **privées** : lues alors par leur seul auteur, pas même par l'administrateur.
  - Statut du suivi : actif, en pause ou terminé, une fois l'onboarding terminé. Simple repère, sans effet sur l'accès ni les notifications ; le candidat le voit sur son profil.
  - Renvoi de l'invitation, archivage et restauration. L'archivage coupe la connexion et les notifications du candidat, sans rien supprimer ; la restauration rend à la fiche le statut qu'elle avait.
  - Dossier ZIP : profil et résultats terminés en PDF, générés à la demande.
- **Plan d'accompagnement** : étapes datées, avec ou sans exercices. Une étape avec exercices se termine d'elle-même quand tous le sont ; une étape sans exercice se valide à la main. Les notes de rendez-vous restent internes.
- **Rendez-vous** : terminé, absent (une fois l'heure passée) ou annulé, avec retour en arrière. Une annulation se confirme, prévient le candidat et quitte les rendez-vous à venir en restant visible dans le plan ; un nouvel horaire remet le rendez-vous à « planifié ». Le statut n'ouvre ni ne ferme aucun exercice. Un changement fait par un collègue est signalé au conseiller dans l'application. Chaque rendez-vous à venir s'ajoute à un agenda (fichier `.ics`).
- **Exercices** : remplir un exercice avec le candidat, lire résultats et analyse IA, relancer une analyse en échec, réinitialiser un exercice.
- **Synthèse** : commentaires, résumé facultatif et notes internes. Le candidat la voit après « Partager au talent » ; l'export PDF exige ce partage.
- **PDF générés** : exports demandés, mis à jour en temps réel ; relance et suppression d'un export en échec.
- **Réglages** : ses informations, son mot de passe, et la fiche de son cabinet.

## Administrateur de cabinet

Tout ce que fait un conseiller, sur **tous** les candidats du cabinet, et :

- filtrer la liste par conseiller, repérer les fiches « Sans conseiller actif » et les confier à un membre ;
- modifier le nom, le slug et le logo du cabinet ;
- gérer l'équipe : ajout d'un conseiller, rôle (administrateur ou conseiller), désactivation, réaffectation des candidats d'un membre. Un cabinet garde toujours un administrateur actif.

Licences par cabinet : 50 candidats et 2 membres. Les ajouts au-delà sont refusés.

## Candidat de cabinet

- **Activation** par le lien reçu par e-mail, puis vérification du profil en étapes, pré-rempli par l'import du CV.
- **Accueil** : feuille de route, progression, expertises.
- **Rendez-vous** : date, statut et fichier `.ics` sur la feuille de route ; notification s'il est pris, déplacé ou annulé, et rappel par e-mail la veille.
- **Exercices** : ouverts par le plan d'accompagnement ; ceux d'une étape verrouillée ne le sont pas.
- **Résultats** : chaque exercice terminé a sa page, avec ses graphiques et son analyse IA. Elle suit les règles de l'exercice : étape verrouillée, page introuvable.
- **Synthèse** à l'écran et en PDF, au même contenu, une fois partagée par le conseiller.
- **Messagerie** avec un expert de la plateforme ([CHAT.md](CHAT.md)).
- **Profil** : informations, parcours, compétences, documents, mot de passe, changement d'adresse confirmé par lien.
- **Ses données** : export ZIP et demande d'effacement ([RGPD.md](RGPD.md)).

## Particulier

Même espace que le candidat de cabinet, messagerie comprise, sans cabinet ni conseiller au départ ([epics/b2c.md](epics/b2c.md)).

- **Gratuit** : les exercices Motivations et Valeurs, analyse IA comprise. L'adresse e-mail doit être confirmée pour payer, pas pour utiliser ces exercices ; une adresse mal saisie se corrige seul, dès l'onboarding.
- **Forfait** : un paiement unique par carte, 49 € TTC par défaut, code promo possible, ouvre les autres exercices, la synthèse et son PDF ([STRIPE.md](STRIPE.md)). Un remboursement ou un retrait referme l'accès.
- **Accompagnement** : avec le forfait, demande d'un expert interne. Une fois l'expert affecté, sa feuille de route apparaît sur l'accueil, à titre de suivi : elle n'ouvre ni ne ferme aucun exercice. Si l'expert est retiré, une nouvelle demande est possible.
- **Textes de l'expert** : visibles dans la synthèse après partage seulement.

## Équipe interne

Les experts de la plateforme suivent les particuliers qui leur sont affectés, avec les outils du conseiller. En plus :

- **Messages** : file commune des conversations de candidats, à prendre, rendre ou transférer. L'administrateur de la plateforme les voit toutes.

## Super admin

- **Supervision** : organisations clientes, utilisateurs, demandes à traiter, inscrits, forfaits réglés, chiffre d'affaires du mois.
- **Organisations** : création, fiche, renommage.
- **Utilisateurs** : recherche et filtre par rôle ; création avec invitation (conseiller, administrateur ou expert), modification, désactivation, suppression si le compte n'a rien produit, envoi d'un lien de mot de passe. Le rôle super admin ne s'attribue pas depuis l'application.
- **Se connecter en tant que** un utilisateur, sauf un super admin, un compte désactivé ou un candidat archivé ; un bandeau permet de revenir à son compte.
- **Particuliers et paiements** : liste, suivi des encaissements, ouverture ou retrait manuel d'un accès ; changement ou retrait de l'expert d'un particulier.
- **Demandes d'accompagnement** et **équipe interne** : affecter un expert ou refuser avec un motif ; inviter un membre.
- **Demandes de contact** et inscriptions à la liste d'attente : statut, blocage d'une adresse, désactivation du compte lié.
- **Compétences** du catalogue global.
- **Usage des exercices** par organisation et par période, avec export CSV (le seul de l'application).
- **Exports PDF** de toutes les organisations.

## Commun

### Les huit exercices

| Exercice                     | Ce que fait le candidat                                                                                                 |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Motivations                  | Choisit entre deux motivations, paire par paire                                                                         |
| Valeurs                      | Classe dix valeurs, puis décrit trois personnes marquantes                                                              |
| Courbe de vie                | Place les événements de son parcours et leur ressenti                                                                   |
| Personnalité                 | Se situe sur les cinq traits du Big Five                                                                                |
| DISC                         | Répond à 24 blocs de choix                                                                                              |
| Cartographie des compétences | Raconte une expérience ; un tableau mission, activité, preuve en est tiré, avec l'aide de l'IA s'il le souhaite         |
| Ciblage                      | Liste ses cibles (secteurs suggérés par l'IA compris), puis tient un plan d'action pour chacune sur la page de résultat |
| Cercle de contrôle           | Trie vingt situations : ce qu'il contrôle, ce qu'il ne contrôle pas                                                     |

La saisie est enregistrée au fil de l'eau dans les huit exercices. Refaire un exercice terminé garde l'ancien résultat jusqu'à la nouvelle validation.

### Analyses, PDF et notifications

- **Analyse IA** : lancée en arrière-plan quand un exercice est terminé. Sans fournisseur configuré, l'écran l'indique et rien n'est inventé. Le candidat peut relancer un échec trois fois ([AI_JOBS.md](AI_JOBS.md)).
- **PDF de synthèse** : généré en arrière-plan, conservé 30 jours, à régénérer quand la synthèse change ([QUEUES.md](QUEUES.md)).
- **Notifications** : dans l'application en temps réel et par e-mail, avec un lien vers l'écran concerné ([MAIL.md](MAIL.md)).
