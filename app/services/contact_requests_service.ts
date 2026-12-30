import { ContactRequestNotFoundError } from '#exceptions/contact_request_errors'
import ContactRequest from '#models/contact_request'
import {
  BLOCKED_CONTACT_RESPONSE_DELAY_MS,
  CONTACT_REQUEST_STATUSES,
  CONTACT_REQUEST_TYPES,
  type ContactRequestStatus,
} from '#shared/constants/contact_request'
import { ContactBlocklistService } from '#services/contact_blocklist_service'
import { ContactRequestMailService } from '#services/mail/contact_request_mail_service'
import { LIST_PAGE_SIZE } from '#shared/constants/pagination'
import { normalizeContactEmail } from '#shared/helpers/contact_request/sender_account'
import type {
  ContactRequestItem,
  ContactRequestListParams,
} from '#shared/types/contact_request/admin'
import type {
  CreateContactRequestInput,
  WaitlistAttributes,
} from '#shared/types/contact_request/inputs'
import type { Paginated } from '#shared/types/pagination'
import { paginationMeta, whereAnyColumnContains } from '#utils/pagination'
import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import { setTimeout } from 'node:timers/promises'

/**
 * Demandes de contact / démo (`ContactDemoForm`) et liste d'attente (`WaitlistForm`) du site public.
 */
@inject()
export class ContactRequestsService {
  constructor(
    private mailService: ContactRequestMailService,
    private blocklist: ContactBlocklistService = new ContactBlocklistService()
  ) {}

  /**
   * Enregistre la demande (statut `pending`) puis prévient l'équipe et le
   * demandeur. Un échec d'envoi n'annule pas la demande : elle reste en base.
   * Adresse bloquée : rien n'est enregistré ni envoyé (`null`), et l'appelant répond comme
   * pour un envoi réussi pour ne pas révéler le blocage.
   */
  public async create(input: CreateContactRequestInput): Promise<ContactRequest | null> {
    return this.record(input, () => [
      this.mailService.sendAdminNotification(input),
      this.mailService.sendConfirmationToRequester(input),
    ])
  }

  /**
   * Liste d'attente des particuliers (#227) : l'adresse seule, avec les mêmes protections que
   * `create` (adresse bloquée ignorée en silence, échec d'envoi sans effet).
   */
  public async joinWaitlist(email: string): Promise<ContactRequest | null> {
    return this.record({ email, type: CONTACT_REQUEST_TYPES.WAITLIST }, () => [
      this.mailService.sendWaitlistNotification(email),
      this.mailService.sendWaitlistConfirmation(email),
    ])
  }

  private async record(
    attributes: CreateContactRequestInput | WaitlistAttributes,
    sendMails: () => Promise<void>[]
  ): Promise<ContactRequest | null> {
    if (await this.blocklist.isBlocked(attributes.email)) {
      logger.info('demande de contact ignorée : adresse bloquée')
      await this.waitLikeASend()
      return null
    }

    const contactRequest = await ContactRequest.create({
      ...attributes,
      status: CONTACT_REQUEST_STATUSES.PENDING,
    })
    await Promise.allSettled(sendMails())
    return contactRequest
  }

  /**
   * Attente comparable à l'envoi des deux e-mails d'une demande acceptée : sans elle, la
   * rapidité de la réponse révélerait le blocage.
   */
  protected async waitLikeASend(): Promise<void> {
    const { MIN, MAX } = BLOCKED_CONTACT_RESPONSE_DELAY_MS
    await setTimeout(MIN + Math.floor(Math.random() * (MAX - MIN)))
  }

  /**
   * Une page de la boîte des demandes (back-office super admin) : les plus récentes d'abord,
   * recherche nom / e-mail / organisation, filtres de statut et de type. Chaque demande porte
   * l'état de son expéditeur (adresse bloquée, compte existant) vu par `actorId`.
   */
  public async list(
    params: ContactRequestListParams,
    actorId: number
  ): Promise<Paginated<ContactRequestItem>> {
    const query = ContactRequest.query()
      .if(params.status !== null, (q) => q.where('status', params.status!))
      .if(params.type !== null, (q) => q.where('type', params.type!))
      .orderBy([
        { column: 'createdAt', order: 'desc' },
        { column: 'id', order: 'desc' },
      ])
    whereAnyColumnContains(query, ['name', 'email', 'organization'], params.search)

    const paginator = await query.paginate(params.page, LIST_PAGE_SIZE)
    const rows = paginator.all()
    const senders = await this.blocklist.senderStates(
      rows.map((row) => row.email),
      actorId
    )
    return {
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        organization: row.organization,
        message: row.message,
        type: row.type,
        status: row.status,
        createdAt: row.createdAt.toISO()!,
        ...senders.get(normalizeContactEmail(row.email))!,
      })),
      pagination: paginationMeta(paginator, LIST_PAGE_SIZE),
    }
  }

  /** Marque une demande comme traitée, archivée ou de nouveau en attente. */
  public async updateStatus(id: number, status: ContactRequestStatus): Promise<ContactRequest> {
    const contactRequest = await ContactRequest.find(id)
    if (!contactRequest) throw new ContactRequestNotFoundError()
    contactRequest.status = status
    await contactRequest.save()
    return contactRequest
  }
}
