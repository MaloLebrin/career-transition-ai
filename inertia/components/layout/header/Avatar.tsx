import { initialsOf } from '#shared/helpers/user/initials'
import { USERS_ROLES, type UserRole } from '#shared/types/advisor/roles'
import { useMemo } from 'react'

interface AvatarProps {
  userName?: string
  userRole: UserRole
}

/**
 * Nom, rôle et pastille d'initiales de l'en-tête. Les initiales sont rendues
 * localement : aucune image tierce (l'ancien avatar DiceBear envoyait le nom de
 * l'utilisateur à un service externe et la CSP le bloquait).
 */
export const Avatar = ({ userName, userRole }: AvatarProps) => {
  const roleToDisplay = useMemo(() => {
    if (userRole === USERS_ROLES.ADVISOR) return 'Expert Accompagnateur'
    if (userRole === USERS_ROLES.ADMIN || userRole === USERS_ROLES.SUPER_ADMIN)
      return 'Administrateur'
    if (userRole === USERS_ROLES.EMPLOYEE) return 'Candidat Transition'
    return 'Utilisateur'
  }, [userRole])

  return (
    <div className="hidden sm:flex items-center space-x-4 mr-2">
      <div className="text-right">
        <div className="text-xs font-bold text-ink leading-none">{userName || 'Utilisateur'}</div>
        <div className="text-[9px] font-bold text-accent uppercase tracking-widest mt-1">
          {roleToDisplay}
        </div>
      </div>
      {/* Décoratif : le nom est déjà affiché juste à côté. */}
      <div
        aria-hidden="true"
        data-testid="header-avatar"
        className="h-10 w-10 rounded-2xl bg-tint-sun text-tint-sun-ink border-2 border-surface shadow-card flex items-center justify-center text-sm font-bold"
      >
        {initialsOf(userName)}
      </div>
    </div>
  )
}
