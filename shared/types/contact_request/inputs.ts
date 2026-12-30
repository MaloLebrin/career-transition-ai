import type { CONTACT_REQUEST_TYPES, ContactFormType } from '#shared/constants/contact_request'

/** Données d'une demande de contact / démo (payload de `createContactRequestValidator`). */
export interface CreateContactRequestInput {
  name: string
  email: string
  phone?: string | null
  organization?: string | null
  message: string
  type: ContactFormType
}

/** Inscription à la liste d'attente (`joinWaitlistValidator`) : aucune autre donnée collectée. */
export interface WaitlistAttributes {
  email: string
  type: typeof CONTACT_REQUEST_TYPES.WAITLIST
}
