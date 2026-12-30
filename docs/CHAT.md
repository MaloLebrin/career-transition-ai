# Chat candidat ↔ expert

Branche `feat/chat-candidat-expert`. Un candidat (particulier payé ou non, ou candidat d'un
cabinet) écrit à l'équipe d'experts de la **plateforme** ; aucune condition de paiement.
Le conseiller d'un cabinet client n'est jamais l'interlocuteur du chat.

## Architecture

- **Données** : `chat_conversations` (une par candidat, `employee_id` unique, `ON DELETE
CASCADE`, `assigned_expert_user_id` en `SET NULL`, `last_message_at`,
  `candidate_last_read_at`, `expert_last_read_at`) et `chat_messages` (`author_role` en CHECK
  synchronisée avec `CHAT_AUTHOR_ROLES`, `body` ≤ `CHAT_MESSAGE_MAX`, jamais modifié).
  `author_user_id` est en `RESTRICT` : un compte est désactivé (`disabled_at`, accès coupé,
  réversible) ou marqué supprimé (`deleted_at`), jamais effacé tant qu'il a écrit.
- **Service** : `#services/chat_service` (`conversationForCandidate`, `candidatePage`,
  `sendAsCandidate`, `listForExpert`, `expertPage`, `sendAsExpert`, `claim`, `release`,
  `transfer`, `markRead*`, `canSubscribe`). Erreurs dans `app/exceptions/chat_errors.ts`
  (`E_CHAT_CONVERSATION_NOT_FOUND` 404, `E_CHAT_FORBIDDEN` 403, `E_CHAT_MESSAGE_EMPTY` 422,
  `E_CHAT_CONVERSATION_FOLLOWS_RECORD` 422).
- **Routes** : `start/routes/dashboard/candidat/chat.ts` (`auth` → `candidate` →
  `checkOnboarding`) et `start/routes/dashboard/conseiller/chat.ts` (`auth` →
  `advisorOrAdmin`) ; le service refuse (403) tout membre qui n'est pas de l'organisation
  plateforme. `release` et `transfer` sont en plus réservées à l'admin (`middleware.admin()`). Envoi limité par `throttleChatMessage` (30 messages / minute / compte).
- **Types et constantes** : `shared/constants/chat.ts`, `shared/types/chat/`.
- **Notifications** : `chat_message_received` (CHECK de `notifications.type` complétée), une
  seule non lue par destinataire et par conversation ; côté équipe, **id du candidat
  seulement**, jamais son nom. Non lus calculés depuis `*_last_read_at`.

## File et assignation

L'expert responsable d'une conversation est calculé en SQL (`EFFECTIVE_EXPERT_SQL`) :

1. l'expert de la fiche (`employees.advisor_id`) s'il est **éligible** (il prime) ;
2. sinon celui qui a pris la conversation (`assigned_expert_user_id`) s'il est éligible ;
3. sinon la conversation est **dans la file** : tout expert la voit, un message du candidat
   notifie toute l'équipe.

**Éligible** = membre de l'organisation plateforme, rôle de `PLATFORM_TEAM_ROLES`, ni désactivé
(`disabled_at`) ni supprimé (`deleted_at`). La règle n'existe qu'à un endroit,
`PlatformTeamService` (`eligibleExpertIds`, `findEligibleExpert`, `listAssignable`) : file,
accès, canal temps réel, destinataires des notifications et assignation d'une demande
d'accompagnement en découlent.

Un expert voit ses conversations et celles de la file ; l'**admin** voit tout. Répondre à une
conversation de la file la prend ; `claim` est atomique (`UPDATE … WHERE assigned IS NULL`,
un seul expert l'emporte). Conversation d'un autre expert → **404**, jamais 403. Seules les
conversations ayant au moins un message sont listées.

### Départ et retour d'un expert (#216)

- **Désactivation, changement de rôle** (`TeamMembersService`, organisation plateforme) : dans la
  même transaction, `assigned_expert_user_id` est effacé pour ses conversations, qui reviennent
  dans la file. Un compte supprimé ou désactivé autrement (back-office) cesse d'être éligible :
  la règle de lecture suffit, y compris pour les lignes antérieures à #216 (aucune migration).
- **`employees.advisor_id` n'est jamais effacé** : la fiche garde la trace du suivi. Les candidats
  à réassigner sont comptés dans Réglages › Mon Équipe et dans l'équipe du back-office.
- **Réactivation** : l'expert retrouve les candidats dont il est resté l'expert de la fiche, même
  si un collègue avait pris la conversation entre-temps ; il ne retrouve pas ses simples prises.
- **Concurrence** : une prise depuis la file, un transfert et l'assignation d'une demande relisent
  l'éligibilité sous le verrou de l'organisation plateforme (`lockEligibleExpertIds`), le même que
  la désactivation. Une prise ne peut donc pas aboutir au nom d'un compte coupé.

### Changer ou retirer l'expert d'un particulier (super admin, #236)

`ExpertAssignmentService` (`/dashboard/super-admin/b2c`) écrit dans une seule transaction l'expert
de la fiche et la prise de la conversation :

- **remplacement** : la conversation et son historique suivent le nouvel expert ;
- **retrait** : elle revient dans la file commune, et le particulier peut refaire une demande ;
- l'ancien expert reçoit 404 sur la fiche et la conversation ; ses notes privées restent lisibles de
  lui seul, rien n'est supprimé.

Réservé aux particuliers de l'organisation plateforme : un candidat de cabinet → 404. Le formulaire
envoie l'expert affiché (`currentExpertUserId`) : s'il a changé entre-temps, l'action est refusée
(`E_EXPERT_ASSIGNMENT_CHANGED`, 409). Le nouvel expert est prévenu du candidat, pas des messages
déjà en attente : ils sont signalés dans sa liste.

### Libérer et transférer (admin de la plateforme)

- `POST /dashboard/conseiller/chat/:id/release` remet une conversation prise dans la file. Refusé
  (`E_CHAT_CONVERSATION_FOLLOWS_RECORD`) si elle suit l'expert de la fiche : il faut la transférer.
- `POST /dashboard/conseiller/chat/:id/transfer` la confie à un expert éligible. Si l'expert de la
  fiche appartient à la plateforme, la fiche change aussi d'expert (sinon il primerait toujours) ;
  la fiche d'un candidat suivi par un cabinet client n'est jamais modifiée.

## Temps réel (Transmit)

Canal `chat/conversations/:id` (`chatChannel`), autorisation dans `start/transmit.ts` via
`ChatService.canSubscribe` → `canSubscribeToChatConversation` (candidat propriétaire,
expert responsable ou file, admin). L'autorisation est vérifiée à l'abonnement : un flux déjà
ouvert n'est pas coupé par une désactivation ou un transfert. Les messages sont diffusés depuis le **process web**
(`transmit.broadcast` dans `persist`).

**Plusieurs process (#172)** : `config/transmit.ts` branche un bus Postgres `LISTEN/NOTIFY`
(`TRANSMIT_TRANSPORT=postgres`, défaut ; `#utils/postgres_transmit_transport`). Chaque process
ouvre une connexion d'écoute dédiée et relaie ses diffusions aux autres : avec **deux
instances web** (ou plus), candidat et expert reçoivent les messages en direct même s'ils sont
connectés à des instances différentes. Aucun Redis requis. Si la connexion d'écoute tombe,
elle est rouverte (délai croissant) et les diffusions en échec sont rejouées ; dans tous les cas
le message reste enregistré et visible au rechargement. Le `pingInterval` est de `'30s'` ;
Caddy (`deploy/Caddyfile`) pose `flush_interval -1` pour `/__transmit/events`.

## RGPD

Les messages sont des données personnelles du candidat : inclus dans l'export
(`chatMessages` de `donnees.json` : rôle de l'auteur, texte, date — jamais le nom de
l'expert), supprimés par `candidate:purge` (CASCADE depuis la fiche), conservés avec le
dossier (`RETENTION_PERIODS`). Aucun message n'est envoyé à un fournisseur IA. Voir
[RGPD.md](RGPD.md).

## Limites de la v1

Pas de pièces jointes, d'indicateur « en train d'écrire », de réponses IA, de modification
ni de suppression de message, ni de purge automatique des conversations.

## Tests

`tests/unit/services/chat_service.spec.ts`, contrôleurs, validators, autorisation Transmit,
`tests/functional/candidat/chat.spec.ts` et `tests/functional/conseiller/chat.spec.ts`,
export et purge dans `tests/unit/services/candidate_data_service.spec.ts`, courses prise /
désactivation dans `tests/functional/concurrency/chat_expert_requests.spec.ts`, E2E
`tests/e2e/specs/particulier/chat.spec.ts`.
