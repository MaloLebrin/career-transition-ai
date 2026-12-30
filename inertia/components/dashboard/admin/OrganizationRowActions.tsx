import { router } from '@inertiajs/react'
import { NO_ACTIVE_ADMIN_LABEL, SUPER_ADMIN_PATHS } from '#shared/constants/super_admin'
import type { OrganizationListItem } from '#shared/types/super_admin/lists'
import AppLink from '~/components/ui/AppLink'
import Button from '~/components/ui/Button'

interface OrganizationRowActionsProps {
  organization: OrganizationListItem
  onDelete: () => void
}

/**
 * Actions d'une organisation cliente dans la liste du super admin. Prise d'identité et lien
 * de mot de passe visent le propriétaire ; sans administrateur actif, la ligne le dit et
 * mène aux comptes de l'organisation (#229).
 */
export function OrganizationRowActions({ organization, onDelete }: OrganizationRowActionsProps) {
  const { id, name, ownerId, usersCount } = organization
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {ownerId === null ? (
        <div className="text-right text-xs">
          <p className="font-semibold text-ink-soft">{NO_ACTIVE_ADMIN_LABEL}</p>
          {usersCount > 0 && (
            <AppLink
              href={SUPER_ADMIN_PATHS.organization(id)}
              aria-label={`Voir les comptes de ${name}`}
              className="font-medium text-accent underline underline-offset-4"
            >
              Voir les comptes
            </AppLink>
          )}
        </div>
      ) : (
        <>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() =>
              router.post(`/auth/impersonate/${ownerId}`, undefined, { preserveScroll: true })
            }
          >
            Impersonation
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() =>
              router.post(`/auth/reset-password/${ownerId}`, undefined, { preserveScroll: true })
            }
          >
            Envoyer un lien de réinitialisation
          </Button>
        </>
      )}
      <Button type="button" size="xs" variant="ghost" className="text-danger!" onClick={onDelete}>
        Supprimer
      </Button>
    </div>
  )
}
