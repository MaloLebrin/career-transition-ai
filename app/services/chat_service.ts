import { CandidateProfileNotFoundError } from '#exceptions/candidate_data_errors'
import {
  ChatConversationFollowsRecordError,
  ChatConversationNotFoundError,
  ChatForbiddenError,
  ChatMessageEmptyError,
} from '#exceptions/chat_errors'
import { ExpertNotEligibleError } from '#exceptions/expert_request_errors'
import ChatConversation from '#models/chat_conversation'
import ChatMessage from '#models/chat_message'
import Employee from '#models/employee'
import User from '#models/user'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { PlatformTeamService } from '#services/platform_team_service'
import {
  CHAT_ASSIGNMENTS,
  CHAT_AUTHOR_ROLES,
  CHAT_PAGE_SIZE,
  CHAT_PREVIEW_MAX,
  chatChannel,
  type ChatAssignment,
  type ChatAuthorRole,
} from '#shared/constants/chat'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type { SendChatMessageInput } from '#shared/types/chat/inputs'
import type {
  CandidateChatPageProps,
  ChatConversationSummary,
  ChatManagementView,
  ChatMessagesPage,
  ExpertChatShowPageProps,
} from '#shared/types/chat/views'
import { chatMessageView } from '#transformers/chat_message_transformer'
import { canSubscribeToChatConversation } from '#utils/transmit_authorization'
import { onUniqueViolation } from '#utils/unique_violation'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import transmit from '@adonisjs/transmit/services/main'
import { DateTime } from 'luxon'

/**
 * Expert responsable d'une conversation : l'expert de la fiche
 * (`employees.advisor_id`, il prime) puis celui qui a pris la conversation,
 * chacun **seulement s'il est éligible** (`PlatformTeamService.eligibleExpertIds`,
 * liée aux deux `?`) : un compte désactivé ou supprimé ne retient rien (#216).
 * `null` : la conversation est dans la file de l'équipe. Le conseiller d'un
 * cabinet client n'est jamais l'interlocuteur du chat.
 */
const EFFECTIVE_EXPERT_SQL = `CASE
  WHEN employees.advisor_id = ANY(?::int[]) THEN employees.advisor_id
  WHEN chat_conversations.assigned_expert_user_id = ANY(?::int[]) THEN chat_conversations.assigned_expert_user_id
END`

/** Contrainte `unique()` de `chat_conversations.employee_id` (une conversation par candidat). */
const CHAT_CONVERSATION_EMPLOYEE_UNIQUE = 'chat_conversations_employee_id_unique'

type ConversationRow = {
  conversation: ChatConversation
  employee: Employee
  effectiveExpertId: number | null
}

/**
 * Chat candidat ↔ expert : une conversation par candidat avec l'équipe
 * d'experts de la plateforme, sans condition de paiement.
 *
 * Côté équipe, seuls les membres de l'organisation plateforme (`advisor`,
 * `expert`, `admin`) y accèdent (403 sinon) ; un expert voit sa file (ses
 * conversations et celles sans expert), l'admin tout. Une conversation d'un
 * autre expert → 404. Messages diffusés sur Transmit depuis le process web ;
 * l'autre partie est notifiée (id du candidat seulement, jamais son nom).
 */
@inject()
export class ChatService {
  constructor(
    private team: PlatformTeamService,
    private platformOrganization: PlatformOrganizationService,
    private notifications: CandidateNotificationsService
  ) {}

  // ----- Candidat -----

  /**
   * Conversation du candidat, créée à la première visite. Deux premières visites
   * simultanées (deux onglets) : l'index unique `employee_id` refuse la seconde
   * insertion, qui relit la conversation gagnante au lieu d'une 500 (#173).
   */
  public async conversationForCandidate(user: User): Promise<ChatConversation> {
    const employee = await this.ownEmployee(user)
    const existing = await ChatConversation.findBy('employeeId', employee.id)
    if (existing) return existing
    return onUniqueViolation(
      CHAT_CONVERSATION_EMPLOYEE_UNIQUE,
      (trx) => ChatConversation.create({ employeeId: employee.id }, { client: trx }),
      () => ChatConversation.findByOrFail('employeeId', employee.id)
    )
  }

  public async candidatePage(
    user: User,
    before: number | null = null
  ): Promise<CandidateChatPageProps> {
    const base = await this.conversationForCandidate(user)
    const row = await this.rowOrFail(base.id)
    const expert = row.effectiveExpertId
      ? await User.query().where('id', row.effectiveExpertId).select('id', 'name').first()
      : null
    const unread = await this.unreadCounts([base.id], CHAT_AUTHOR_ROLES.CANDIDATE)

    return {
      conversation: {
        id: base.id,
        channel: chatChannel(base.id),
        expert: expert ? { name: expert.name ?? 'Votre expert' } : null,
        lastMessageAt: base.lastMessageAt?.toISO() ?? null,
        unreadCount: unread.get(base.id) ?? 0,
      },
      ...(await this.messagesPage(base.id, before)),
    }
  }

  public async sendAsCandidate(user: User, input: SendChatMessageInput): Promise<ChatMessage> {
    const base = await this.conversationForCandidate(user)
    const row = await this.rowOrFail(base.id)
    const message = await this.persist(
      row.conversation,
      user.id,
      CHAT_AUTHOR_ROLES.CANDIDATE,
      input
    )

    const recipients = row.effectiveExpertId
      ? [row.effectiveExpertId]
      : await this.team.eligibleExpertIds()
    for (const recipientUserId of recipients) {
      await this.notifications.chatMessageReceived({
        recipientUserId,
        conversationId: row.conversation.id,
        employeeId: row.employee.id,
        audience: 'team',
      })
    }
    return message
  }

  public async markReadAsCandidate(user: User): Promise<void> {
    const conversation = await this.conversationForCandidate(user)
    conversation.candidateLastReadAt = DateTime.now()
    await conversation.save()
  }

  // ----- Équipe d'experts -----

  /** File de l'expert : à prendre et non lues d'abord, puis les plus récentes. */
  public async listForExpert(expert: User): Promise<ChatConversationSummary[]> {
    const eligibleIds = await this.assertTeamMember(expert)
    const query = this.baseQuery(eligibleIds).whereNotNull('chat_conversations.last_message_at')
    this.restrictToVisible(query, expert, eligibleIds)
    const rows = this.toRows(await query)
    if (rows.length === 0) return []

    const ids = rows.map((row) => row.conversation.id)
    const unread = await this.unreadCounts(ids, CHAT_AUTHOR_ROLES.EXPERT)
    const previews = await this.lastMessageBodies(ids)

    return rows
      .map((row) => this.toSummary(row, expert, unread, previews))
      .sort((a, b) => {
        const rank = (s: ChatConversationSummary) =>
          s.assignment === CHAT_ASSIGNMENTS.QUEUE ? 0 : s.unreadCount > 0 ? 1 : 2
        if (rank(a) !== rank(b)) return rank(a) - rank(b)
        return (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? '')
      })
  }

  public async expertPage(
    expert: User,
    conversationId: number,
    before: number | null = null
  ): Promise<ExpertChatShowPageProps> {
    const row = await this.accessibleRow(expert, conversationId)
    const unread = await this.unreadCounts([conversationId], CHAT_AUTHOR_ROLES.EXPERT)
    const previews = await this.lastMessageBodies([conversationId])
    return {
      conversation: this.toSummary(row, expert, unread, previews),
      management: expert.role === USERS_ROLES.ADMIN ? await this.managementFor(row) : null,
      ...(await this.messagesPage(conversationId, before)),
    }
  }

  /** Répondre prend la conversation si elle était dans la file. */
  public async sendAsExpert(
    expert: User,
    conversationId: number,
    input: SendChatMessageInput
  ): Promise<ChatMessage> {
    const row = await this.accessibleRow(expert, conversationId)
    // Même prise conditionnelle que `claim` (#173) : deux experts qui répondent
    // ensemble à une conversation de la file, un seul la prend ; l'autre reçoit
    // une 404 au lieu d'écraser l'attribution.
    // Prise et message dans la même transaction : un message refusé ne laisse
    // pas la conversation prise.
    const claimFor = row.effectiveExpertId === null ? expert : null
    const message = await this.persist(
      row.conversation,
      expert.id,
      CHAT_AUTHOR_ROLES.EXPERT,
      input,
      claimFor
    )
    if (claimFor) await row.conversation.refresh()

    if (row.employee.userId) {
      await this.notifications.chatMessageReceived({
        recipientUserId: row.employee.userId,
        conversationId,
        employeeId: row.employee.id,
        audience: 'candidate',
      })
    }
    return message
  }

  /** Prend une conversation de la file ; idempotent pour son propre expert, 404 si déjà prise par un autre. */
  public async claim(expert: User, conversationId: number): Promise<ChatConversation> {
    const row = await this.accessibleRow(expert, conversationId)
    if (row.effectiveExpertId === expert.id) return row.conversation
    if (row.effectiveExpertId !== null) throw new ChatConversationNotFoundError()

    await db.transaction((trx) => this.takeFromQueue(expert, conversationId, trx))
    await row.conversation.refresh()
    return row.conversation
  }

  /**
   * Sous le verrou de l'équipe, que prennent aussi la désactivation et le
   * changement de rôle (`TeamMembersService`, #216) : éligibilité et expert
   * responsable sont relus puis écrits sans que rien ne bouge entre les deux.
   * Deux experts qui prennent ensemble, un seul l'emporte ; le perdant reçoit
   * `ChatConversationNotFoundError` (404). Le même expert qui arrive second
   * (double clic, deux réponses rapprochées) trouve la conversation déjà à lui.
   */
  private async takeFromQueue(
    expert: User,
    conversationId: number,
    trx: TransactionClientContract
  ): Promise<void> {
    const eligibleIds = await this.team.lockEligibleExpertIds(trx)
    if (!eligibleIds.includes(expert.id)) throw new ChatForbiddenError()
    const row = await this.rowOrFail(conversationId, eligibleIds, trx)
    if (row.effectiveExpertId === expert.id) return
    if (row.effectiveExpertId !== null) throw new ChatConversationNotFoundError()
    await this.assignTo(conversationId, expert.id, trx)
  }

  public async markReadAsExpert(expert: User, conversationId: number): Promise<void> {
    const row = await this.accessibleRow(expert, conversationId)
    row.conversation.expertLastReadAt = DateTime.now()
    await row.conversation.save()
  }

  // ----- Administration (#216) -----

  /**
   * Remet dans la file une conversation prise ; sans effet si elle y est déjà.
   * Quand l'expert vient de la fiche, elle le suit : 422, il faut transférer.
   */
  public async release(admin: User, conversationId: number): Promise<void> {
    await this.assertTeamAdmin(admin)
    await db.transaction(async (trx) => {
      const eligibleIds = await this.team.lockEligibleExpertIds(trx)
      const row = await this.rowOrFail(conversationId, eligibleIds, trx)
      if (row.effectiveExpertId === null) return
      if (followsRecord(row)) throw new ChatConversationFollowsRecordError()
      await this.assignTo(conversationId, null, trx)
    })
  }

  /**
   * Confie la conversation à un expert éligible (422 sinon). Si la fiche a un
   * expert de la plateforme, même désactivé, elle change aussi d'expert : sans
   * cela il primerait encore. Le conseiller d'un cabinet n'est jamais touché.
   */
  public async transfer(admin: User, conversationId: number, expertUserId: number): Promise<void> {
    await this.assertTeamAdmin(admin)
    const { row, expert, recordMoved } = await db.transaction(async (trx) => {
      const eligibleIds = await this.team.lockEligibleExpertIds(trx)
      const current = await this.rowOrFail(conversationId, eligibleIds, trx)
      const target = await this.team.findEligibleExpert(expertUserId, trx)
      if (!target) throw new ExpertNotEligibleError()

      const moves =
        current.employee.advisorId !== target.id &&
        (await this.recordHasPlatformExpert(current.employee, trx))
      if (moves) {
        await current.employee.merge({ advisorId: target.id }).useTransaction(trx).save()
      }
      await this.assignTo(conversationId, target.id, trx)
      return { row: current, expert: target, recordMoved: moves }
    })
    if (row.effectiveExpertId === expert.id) return

    if (recordMoved) await this.notifications.candidateAssigned(expert, row.employee)
    const unread = await this.unreadCounts([conversationId], CHAT_AUTHOR_ROLES.EXPERT)
    if (unread.has(conversationId)) {
      await this.notifications.chatMessageReceived({
        recipientUserId: expert.id,
        conversationId,
        employeeId: row.employee.id,
        audience: 'team',
      })
    }
  }

  private async managementFor(row: ConversationRow): Promise<ChatManagementView> {
    const experts = await this.team.listAssignable()
    const current = experts.find((expert) => expert.id === row.effectiveExpertId)
    return {
      expertName: current?.name ?? null,
      canRelease: row.effectiveExpertId !== null && !followsRecord(row),
      movesRecord: await this.recordHasPlatformExpert(row.employee),
      targets: experts
        .filter((expert) => expert.id !== row.effectiveExpertId)
        .map(({ id, name }) => ({ id, name })),
    }
  }

  /** L'expert de la fiche appartient à la plateforme, actif ou non. */
  private async recordHasPlatformExpert(
    employee: Employee,
    trx?: TransactionClientContract
  ): Promise<boolean> {
    if (employee.advisorId === null) return false
    const platformId = await this.platformOrganization.getId(trx)
    const advisor = await User.query({ client: trx })
      .where('id', employee.advisorId)
      .where('organizationId', platformId)
      .select('id')
      .first()
    return advisor !== null
  }

  private async assignTo(
    conversationId: number,
    expertUserId: number | null,
    trx: TransactionClientContract
  ): Promise<void> {
    await ChatConversation.query({ client: trx })
      .where('id', conversationId)
      .update({ assignedExpertUserId: expertUserId })
  }

  // ----- Transmit -----

  /** Droit de souscrire au canal d'une conversation (cf. `canSubscribeToChatConversation`). */
  public async canSubscribe(
    user: Pick<User, 'id' | 'role' | 'organizationId'> | null | undefined,
    conversationId: number
  ): Promise<boolean> {
    if (!user || !Number.isInteger(conversationId)) return false
    const eligibleIds = await this.team.eligibleExpertIds()
    const [row] = this.toRows(
      await this.baseQuery(eligibleIds).where('chat_conversations.id', conversationId)
    )
    if (!row) return false
    return canSubscribeToChatConversation(user, {
      candidateUserId: row.employee.userId,
      effectiveExpertId: row.effectiveExpertId,
      isPlatformMember: eligibleIds.includes(user.id),
    })
  }

  // ----- Interne -----

  private async persist(
    conversation: ChatConversation,
    authorUserId: number,
    authorRole: ChatAuthorRole,
    input: SendChatMessageInput,
    claimFor: User | null = null
  ): Promise<ChatMessage> {
    const body = input.body.trim()
    if (!body) throw new ChatMessageEmptyError()

    // Message et horodatages de la conversation ensemble ou pas du tout (#173) ;
    // diffusion après le commit, jamais pour un message annulé.
    const message = await db.transaction(async (trx) => {
      if (claimFor) await this.takeFromQueue(claimFor, conversation.id, trx)
      const created = await ChatMessage.create(
        { conversationId: conversation.id, authorUserId, authorRole, body },
        { client: trx }
      )
      conversation.lastMessageAt = created.createdAt
      if (authorRole === CHAT_AUTHOR_ROLES.CANDIDATE) {
        conversation.candidateLastReadAt = created.createdAt
      } else {
        conversation.expertLastReadAt = created.createdAt
      }
      await conversation.useTransaction(trx).save()
      return created
    })

    transmit.broadcast(chatChannel(conversation.id), { ...chatMessageView(message) })
    return message
  }

  /** Les `CHAT_PAGE_SIZE` derniers messages, ou ceux qui précèdent `before`, du plus ancien au plus récent. */
  private async messagesPage(
    conversationId: number,
    before: number | null
  ): Promise<ChatMessagesPage> {
    const query = ChatMessage.query()
      .where('conversationId', conversationId)
      .orderBy('id', 'desc')
      .limit(CHAT_PAGE_SIZE + 1)
    if (before !== null) query.where('id', '<', before)
    const rows = await query
    const hasMore = rows.length > CHAT_PAGE_SIZE
    return {
      messages: rows.slice(0, CHAT_PAGE_SIZE).reverse().map(chatMessageView),
      hasMore,
    }
  }

  /** Messages de l'autre partie que `reader` n'a pas lus, par conversation. */
  private async unreadCounts(
    conversationIds: number[],
    reader: ChatAuthorRole
  ): Promise<Map<number, number>> {
    const candidateReads = reader === CHAT_AUTHOR_ROLES.CANDIDATE
    const readAtColumn = candidateReads ? 'c.candidate_last_read_at' : 'c.expert_last_read_at'
    const rows = await db
      .from('chat_messages as m')
      .join('chat_conversations as c', 'c.id', 'm.conversation_id')
      .whereIn('c.id', conversationIds)
      .where(
        'm.author_role',
        candidateReads ? CHAT_AUTHOR_ROLES.EXPERT : CHAT_AUTHOR_ROLES.CANDIDATE
      )
      .where((q) => q.whereNull(readAtColumn).orWhereRaw(`m.created_at > ${readAtColumn}`))
      .groupBy('c.id')
      .select('c.id')
      .count('* as total')
    return new Map(rows.map((row) => [Number(row.id), Number(row.total)]))
  }

  private async lastMessageBodies(conversationIds: number[]): Promise<Map<number, string>> {
    const rows = await ChatMessage.query().whereIn(
      'id',
      db
        .from('chat_messages')
        .whereIn('conversation_id', conversationIds)
        .groupBy('conversation_id')
        .select(db.raw('max(id)'))
    )
    return new Map(rows.map((row) => [row.conversationId, row.body]))
  }

  private toSummary(
    row: ConversationRow,
    expert: User,
    unread: Map<number, number>,
    previews: Map<number, string>
  ): ChatConversationSummary {
    const preview = previews.get(row.conversation.id)
    let assignment: ChatAssignment = CHAT_ASSIGNMENTS.OTHER
    if (row.effectiveExpertId === null) assignment = CHAT_ASSIGNMENTS.QUEUE
    else if (row.effectiveExpertId === expert.id) assignment = CHAT_ASSIGNMENTS.ME

    return {
      id: row.conversation.id,
      channel: chatChannel(row.conversation.id),
      employeeId: row.employee.id,
      candidateLabel: `Candidat #${row.employee.id}`,
      accountType: row.employee.accountType,
      assignment,
      lastMessageAt: row.conversation.lastMessageAt?.toISO() ?? null,
      lastMessagePreview: preview
        ? preview.length > CHAT_PREVIEW_MAX
          ? `${preview.slice(0, CHAT_PREVIEW_MAX)}…`
          : preview
        : null,
      unreadCount: unread.get(row.conversation.id) ?? 0,
    }
  }

  /** Conversations des fiches non supprimées, avec l'expert responsable calculé en SQL. */
  private baseQuery(eligibleIds: number[], trx?: TransactionClientContract) {
    return ChatConversation.query({ client: trx })
      .join('employees', 'employees.id', 'chat_conversations.employee_id')
      .whereNull('employees.deleted_at')
      .select('chat_conversations.*')
      .select(db.raw(`${EFFECTIVE_EXPERT_SQL} as effective_expert_id`, [eligibleIds, eligibleIds]))
      .preload('employee')
  }

  /** L'admin voit toutes les conversations ; advisor et expert, les leurs et celles de la file. */
  private restrictToVisible(
    query: ReturnType<ChatService['baseQuery']>,
    expert: User,
    eligibleIds: number[]
  ) {
    if (expert.role === USERS_ROLES.ADMIN) return
    // File (aucun expert responsable) ou conversation de l'expert lui-même.
    query.whereRaw(`COALESCE(${EFFECTIVE_EXPERT_SQL}, ?) = ?`, [
      eligibleIds,
      eligibleIds,
      expert.id,
      expert.id,
    ])
  }

  private toRows(conversations: ChatConversation[]): ConversationRow[] {
    return conversations.map((conversation) => {
      const effective = conversation.$extras.effective_expert_id
      return {
        conversation,
        employee: conversation.employee,
        effectiveExpertId: effective === null || effective === undefined ? null : Number(effective),
      }
    })
  }

  private async rowOrFail(
    conversationId: number,
    eligibleIds?: number[],
    trx?: TransactionClientContract
  ): Promise<ConversationRow> {
    const ids = eligibleIds ?? (await this.team.eligibleExpertIds(trx))
    const [row] = this.toRows(
      await this.baseQuery(ids, trx).where('chat_conversations.id', conversationId)
    )
    if (!row) throw new ChatConversationNotFoundError()
    return row
  }

  /** Conversation visible de l'expert (403 hors équipe, 404 si d'un autre expert). */
  private async accessibleRow(expert: User, conversationId: number): Promise<ConversationRow> {
    const eligibleIds = await this.assertTeamMember(expert)
    const query = this.baseQuery(eligibleIds).where('chat_conversations.id', conversationId)
    this.restrictToVisible(query, expert, eligibleIds)
    const [row] = this.toRows(await query)
    if (!row) throw new ChatConversationNotFoundError()
    return row
  }

  /** Rend les experts éligibles, dont `user` fait partie (403 sinon). */
  private async assertTeamMember(user: User): Promise<number[]> {
    const eligibleIds = await this.team.eligibleExpertIds()
    if (!eligibleIds.includes(user.id)) throw new ChatForbiddenError()
    return eligibleIds
  }

  /** Admin de la plateforme : celui d'un cabinet passe le middleware, pas ce contrôle. */
  private async assertTeamAdmin(user: User): Promise<void> {
    await this.assertTeamMember(user)
    if (user.role !== USERS_ROLES.ADMIN) throw new ChatForbiddenError()
  }

  private async ownEmployee(user: User): Promise<Employee> {
    const employee = await Employee.query()
      .where('userId', user.id)
      .where('organizationId', user.organizationId)
      .whereNull('deletedAt')
      .first()
    if (!employee) throw new CandidateProfileNotFoundError()
    return employee
  }
}

/** L'expert responsable vient de la fiche (et non d'une prise). */
function followsRecord(row: ConversationRow): boolean {
  return row.effectiveExpertId !== null && row.employee.advisorId === row.effectiveExpertId
}
