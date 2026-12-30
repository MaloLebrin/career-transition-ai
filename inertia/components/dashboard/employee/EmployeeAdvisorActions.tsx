import type { AccountType } from '#shared/constants/b2c'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { archiveClosesAccess } from '#shared/helpers/employee/archive'
import { router } from '@inertiajs/react'
import { useState } from 'react'
import Button from '~/components/ui/Button'
import ConfirmModal from '~/components/ui/ConfirmModal'

type Props = {
  employeeId: string | number
  status: string
  onboarded: boolean
  accountType: AccountType
}

const ARCHIVE_DESCRIPTIONS = {
  closesAccess:
    'Le candidat ne pourra plus se connecter et ne recevra plus ni notification ni e-mail. Sa fiche quitte votre accueil et la barre latérale, mais aucune donnée n’est supprimée. Vous pourrez la restaurer à tout moment, s’il reste une licence libre : le candidat retrouvera alors son accès.',
  keepsAccess:
    'La fiche quitte votre accueil et la barre latérale, mais aucune donnée n’est supprimée. Ce particulier garde son accès à son espace et ses notifications. Vous pourrez restaurer la fiche à tout moment.',
}

/**
 * Actions du conseiller sur une fiche candidat : renvoyer l'invitation tant
 * que le compte n'est pas activé, archiver (réversible) ou restaurer (#72).
 * Fiche archivée : aucune invitation, le lien serait refusé (#213).
 */
export function EmployeeAdvisorActions({ employeeId, status, onboarded, accountType }: Props) {
  const [confirmingArchive, setConfirmingArchive] = useState(false)
  const base = `/dashboard/conseiller/employees/${employeeId}`
  const archived = status === EMPLOYEES_STATUS.ARCHIVED

  return (
    <>
      {!onboarded && !archived && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.post(`${base}/onboarding/resend`, {}, { preserveScroll: true })}
        >
          Renvoyer l’invitation
        </Button>
      )}
      {archived ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.post(`${base}/restore`, {}, { preserveScroll: true })}
        >
          Restaurer
        </Button>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setConfirmingArchive(true)}>
          Archiver
        </Button>
      )}
      <ConfirmModal
        isOpen={confirmingArchive}
        title="Archiver ce candidat"
        description={
          archiveClosesAccess(accountType)
            ? ARCHIVE_DESCRIPTIONS.closesAccess
            : ARCHIVE_DESCRIPTIONS.keepsAccess
        }
        confirmLabel="Archiver"
        variant="warning"
        onCancel={() => setConfirmingArchive(false)}
        onConfirm={() => {
          router.post(
            `${base}/archive`,
            {},
            { preserveScroll: true, onFinish: () => setConfirmingArchive(false) }
          )
        }}
      />
    </>
  )
}
