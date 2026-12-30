import { Head } from '@inertiajs/react'
import { CheckCircle2, CircleAlert, Clock, RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'
import {
  BILLING_PATHS,
  CHECKOUT_RETURN_STATES,
  type CheckoutReturnState,
} from '#shared/constants/billing'
import AppLink from '~/components/ui/AppLink'
import { buttonClassName } from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import { Companion } from '~/components/ui/Companion'
import { Eyebrow } from '~/components/ui/Eyebrow'
import { CONTACT_EMAIL } from '~/config/marketing'

interface ReturnAction {
  label: string
  /** Absent : écrire à l'équipe, avec le numéro du paiement en objet. */
  href?: string
}

interface ReturnContent {
  eyebrow: string
  icon: ReactNode
  title: string
  text: string
  actions: [ReturnAction, ReturnAction]
}

const HOME: ReturnAction = { label: 'Retour à mon espace', href: BILLING_PATHS.home }
const CONTACT: ReturnAction = { label: 'Écrire à l’équipe' }
const RETRY: ReturnAction = { label: 'Réessayer le paiement', href: BILLING_PATHS.offer }

const CLOCK = <Clock className="h-4 w-4" />
const ALERT = <CircleAlert className="h-4 w-4" />
const RETURNED = <RotateCcw className="h-4 w-4" />

/** Chaque état a une sortie (#212) : poursuivre, réessayer ou écrire à l'équipe. */
const CONTENT: Record<CheckoutReturnState, ReturnContent> = {
  [CHECKOUT_RETURN_STATES.PAID]: {
    eyebrow: 'Paiement confirmé',
    icon: <CheckCircle2 className="h-4 w-4" />,
    title: 'Merci, vos résultats sont débloqués',
    text: 'Tous les exercices, leurs analyses IA et votre synthèse sont désormais accessibles. Votre facture vous est envoyée par e-mail.',
    actions: [
      { label: 'Reprendre mon parcours', href: BILLING_PATHS.home },
      { label: 'Voir ma synthèse', href: BILLING_PATHS.synthesis },
    ],
  },
  [CHECKOUT_RETURN_STATES.PROCESSING]: {
    eyebrow: 'Paiement en cours',
    icon: CLOCK,
    title: 'Votre paiement est en cours de confirmation',
    text: 'Dès que Stripe nous confirme le paiement, vos résultats sont débloqués automatiquement. Inutile de payer une seconde fois : rechargez cette page ou revenez à votre espace.',
    actions: [HOME, CONTACT],
  },
  [CHECKOUT_RETURN_STATES.INCOMPLETE]: {
    eyebrow: 'Paiement non terminé',
    icon: CLOCK,
    title: 'Votre paiement n’est pas terminé',
    text: 'La page de paiement n’a pas été validée : rien n’a été débité. Vous pouvez la reprendre quand vous le souhaitez.',
    actions: [{ label: 'Reprendre le paiement', href: BILLING_PATHS.offer }, HOME],
  },
  [CHECKOUT_RETURN_STATES.FAILED]: {
    eyebrow: 'Paiement refusé',
    icon: ALERT,
    title: 'Votre paiement n’a pas abouti',
    text: 'Le règlement a été refusé et vos résultats restent verrouillés. Vous pouvez réessayer, avec une autre carte si besoin.',
    actions: [RETRY, CONTACT],
  },
  [CHECKOUT_RETURN_STATES.CANCELED]: {
    eyebrow: 'Paiement annulé',
    icon: ALERT,
    title: 'Ce paiement a été annulé',
    text: 'La page de paiement a expiré ou a été abandonnée : rien n’a été débité. Vous pouvez recommencer.',
    actions: [RETRY, CONTACT],
  },
  [CHECKOUT_RETURN_STATES.REFUNDED]: {
    eyebrow: 'Paiement remboursé',
    icon: RETURNED,
    title: 'Ce paiement vous a été remboursé',
    text: 'Le forfait lié à ce paiement n’est plus actif. Une question sur ce remboursement ? Écrivez-nous.',
    actions: [HOME, CONTACT],
  },
  [CHECKOUT_RETURN_STATES.DUPLICATE]: {
    eyebrow: 'Paiement en double',
    icon: RETURNED,
    title: 'Vous aviez déjà réglé le forfait',
    text: 'Ce second paiement est en trop : notre équipe est prévenue et doit vous le rembourser. Écrivez-nous pour toute question.',
    actions: [HOME, CONTACT],
  },
  [CHECKOUT_RETURN_STATES.REVOKED]: {
    eyebrow: 'Accès retiré',
    icon: ALERT,
    title: 'Ce paiement n’ouvre plus l’accès au forfait',
    text: 'L’accès lié à ce paiement a été retiré par notre équipe. Écrivez-nous pour en connaître la raison.',
    actions: [CONTACT, HOME],
  },
  [CHECKOUT_RETURN_STATES.INCONSISTENT]: {
    eyebrow: 'Paiement à vérifier',
    icon: ALERT,
    title: 'Votre paiement doit être vérifié',
    text: 'Le règlement reçu ne correspond pas au prix du forfait : l’accès n’a pas été ouvert. Ne payez pas une seconde fois et écrivez-nous, nous vérifions avec vous.',
    actions: [CONTACT, HOME],
  },
}

interface CheckoutReturnCardProps {
  state: CheckoutReturnState
  /** Référence à donner à l'équipe. */
  paymentId: number
}

/** Issue d'un paiement au retour de Stripe (#102, #212). */
export function CheckoutReturnCard({ state, paymentId }: CheckoutReturnCardProps) {
  const { eyebrow, icon, title, text, actions } = CONTENT[state]
  const isPaid = state === CHECKOUT_RETURN_STATES.PAID
  const contactHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Paiement n° ${paymentId}`)}`

  return (
    <Card variant={isPaid ? 'accent' : 'sun'} className="space-y-4" role="status">
      <Head title={eyebrow} />
      <Companion pose={isPaid ? 'cheer' : 'think'} size="lg" animated={isPaid} />
      <Eyebrow tone={isPaid ? undefined : 'muted'} icon={icon}>
        {eyebrow}
      </Eyebrow>
      <h1 className="font-display text-display-sm text-ink">{title}</h1>
      <p className="text-base text-ink-soft">{text}</p>
      <div className="flex flex-wrap gap-3">
        {actions.map(({ label, href }, index) => {
          const className = buttonClassName({ variant: index === 0 ? 'primary' : 'outline' })
          return href ? (
            <AppLink key={label} href={href} className={className}>
              {label}
            </AppLink>
          ) : (
            <a key={label} href={contactHref} className={className}>
              {label}
            </a>
          )
        })}
      </div>
      {!isPaid && <p className="text-sm text-muted">Référence : paiement n° {paymentId}</p>}
    </Card>
  )
}
