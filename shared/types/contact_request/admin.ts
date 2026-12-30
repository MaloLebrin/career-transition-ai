import type { ContactRequestStatus, ContactRequestType } from '#shared/constants/contact_request'
import type { UserRole } from '#shared/types/advisor/roles'
import type { ListParams } from '#shared/types/pagination'

/** Paramètres de la boîte des demandes de contact (`?page=&search=&status=&type=`). */
export interface ContactRequestListParams extends ListParams {
  /** Statut filtré ; `null` = tous. */
  status: ContactRequestStatus | null
  /** Type filtré ; `null` = tous. */
  type: ContactRequestType | null
}

/** Compte existant qui porte l'adresse e-mail d'une demande. */
export interface ContactRequestSenderAccount {
  id: number
  name: string
  role: UserRole
  disabled: boolean
  /** Faux pour soi-même, un super admin ou l'équipe plateforme. */
  canDisable: boolean
}

/** État de l'expéditeur d'une demande : adresse bloquée, compte rapproché. */
export interface ContactRequestSenderState {
  /** L'adresse est bloquée pour le formulaire public. */
  senderBlocked: boolean
  /** Compte portant l'adresse (unique sur la plateforme, #169) ; `null` s'il n'y en a aucun. */
  account: ContactRequestSenderAccount | null
}

/** Une adresse bloquée pour le formulaire de contact, vue du back-office. */
export interface BlockedContactEmailItem {
  id: number
  email: string
  blockedAt: string
}

/** Une demande de contact vue du back-office. */
export interface ContactRequestItem extends ContactRequestSenderState {
  id: number
  /** `null` pour la liste d'attente, comme `message` : seule l'adresse est demandée. */
  name: string | null
  email: string
  phone: string | null
  organization: string | null
  message: string | null
  type: ContactRequestType
  status: ContactRequestStatus
  createdAt: string
}
