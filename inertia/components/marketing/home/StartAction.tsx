import React from 'react'
import AppLink from '~/components/ui/AppLink'
import { buttonClassName, type ButtonVariant } from '~/components/ui/Button'
import { useAuth } from '~/hooks/use_auth'
import { REGISTER_ACTION, SPACE_ACTION, WAITLIST_ACTION } from '~/config/marketing'

interface StartActionProps {
  /** Inscription des particuliers ouverte (`b2cRegistrationEnabled`). */
  registrationOpen: boolean
  variant?: ButtonVariant
  /** Pages qui portent elles-mêmes la liste d'attente (accueil, tarif) : ancre `#contact`. */
  onHome?: boolean
  className?: string
}

/**
 * Le bouton « Commencer gratuitement » des pages particuliers, ou « Être prévenu de
 * l'ouverture » (formulaire de l'accueil) quand l'inscription est fermée. Connecté : « Mon
 * espace » (#224), l'inscription et l'accueil renvoyant de toute façon vers le tableau de bord.
 */
export const StartAction: React.FC<StartActionProps> = ({
  registrationOpen,
  variant = 'primary',
  onHome = false,
  className = '',
}) => {
  const { user } = useAuth()
  const classes = buttonClassName({ variant, size: 'lg', className })
  if (user) {
    return (
      <AppLink href={SPACE_ACTION.href} className={classes}>
        {SPACE_ACTION.label}
      </AppLink>
    )
  }
  if (registrationOpen) {
    return (
      <AppLink href={REGISTER_ACTION.href} className={classes}>
        {REGISTER_ACTION.label}
      </AppLink>
    )
  }
  if (onHome) {
    return (
      <a href="#contact" className={classes}>
        {WAITLIST_ACTION.label}
      </a>
    )
  }
  return (
    <AppLink href={WAITLIST_ACTION.href} className={classes}>
      {WAITLIST_ACTION.label}
    </AppLink>
  )
}
