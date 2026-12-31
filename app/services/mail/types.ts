export type MailAddress = {
  email: string
  name?: string
}

export type MailMessage = {
  from: MailAddress
  to: MailAddress | MailAddress[]
  subject: string
  text?: string
  html?: string
  tags?: string[]
  metadata?: Record<string, unknown>
}

export interface MailProvider {
  /** Vrai si le destinataire ne reçoit rien (e-mail journalisé ou détourné vers une boîte de test). */
  readonly simulated?: boolean
  send(message: MailMessage): Promise<void>
}
