import type { PaymentProvider, PaymentStatus } from '#shared/constants/billing'

/** Un particulier vu du back-office super admin (#107). */
export interface B2cCandidateRow {
  id: number
  name: string
  email: string
  emailVerified: boolean
  createdAt: string | null
  hasPaidAccess: boolean
  /** Paiement qui ouvre l'accès aujourd'hui (cible d'une révocation), `null` sinon. */
  activePaymentId: number | null
  expert: { id: number; name: string } | null
  pendingExpertRequest: boolean
}

/** Page de particuliers du back-office (#107). */
export interface B2cCandidatesListResult {
  items: B2cCandidateRow[]
  page: number
  total: number
  lastPage: number
}

/** Indicateurs B2C de l'accueil super admin et de la page des particuliers (#107). */
export interface B2cStats {
  /** « Inscrits » : particuliers non supprimés ; total de la liste des particuliers. */
  candidates: number
  /** « Forfaits réglés » : particuliers avec un paiement `paid` non révoqué, octroi manuel compris. */
  paid: number
  /** Somme des paiements Stripe `paid` du mois civil en cours (heure de Paris), en centimes. */
  monthRevenueCents: number
  currency: string
  /** Demandes d'accompagnement au statut `pending`. */
  pendingExpertRequests: number
}

/** Compteurs de l'accueil super admin (#107). **Définition de référence de chaque compteur** (#220). */
export interface SuperAdminHomeStats {
  /** « Organisations clientes » : toutes sauf la plateforme ; total de la liste des organisations. */
  organizations: number
  /**
   * « Utilisateurs » : comptes des organisations clientes, candidats et comptes désactivés
   * compris ; total de la liste des utilisateurs. Ni équipe interne ni particuliers.
   */
  users: number
  /** Demandes de contact / démo à traiter (`status = pending`). */
  pendingContactRequests: number
  b2c: B2cStats
}

/** Un paiement du forfait vu du back-office (#107). */
export interface PaymentRow {
  id: number
  candidate: { id: number; name: string; email: string } | null
  provider: PaymentProvider
  status: PaymentStatus
  /** Montant encaissé après remise, en centimes (#139). */
  amountCents: number
  /** Remise d'un code promo Stripe, en centimes ; 0 sans code (#139). */
  discountCents: number
  /** Libellé du code promo utilisé, `null` sans code ou si Stripe n'a pas pu le relire (#139). */
  promoCode: string | null
  currency: string
  paidAt: string | null
  refundedAt: string | null
  revokedAt: string | null
  revokeReason: string | null
  grantedBy: { id: number; name: string } | null
  /** Super admin à l'origine d'une révocation manuelle (`null` : remboursement Stripe ou non révoqué). */
  revokedBy: { id: number; name: string } | null
  createdAt: string | null
  /** Ce paiement ouvre-t-il l'accès aujourd'hui ? */
  grantsAccess: boolean
}

export interface PaymentsListFilter {
  status: PaymentStatus | null
  page: number
}

export interface PaymentsListResult {
  items: PaymentRow[]
  filter: PaymentsListFilter
  total: number
  lastPage: number
}

export interface RevokePaymentInput {
  paymentId: number
  reason: string
}
