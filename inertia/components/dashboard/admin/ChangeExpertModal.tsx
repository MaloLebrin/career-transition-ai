import { useForm } from '@inertiajs/react'
import { BILLING_ADMIN_PATHS } from '#shared/constants/billing'
import type { B2cCandidateRow } from '#shared/types/billing/admin'
import type { PlatformTeamMember } from '#shared/types/expert_request/admin'
import Button from '~/components/ui/Button'
import { Modal } from '~/components/ui/Modal'
import { RefusalAlert } from '~/components/ui/RefusalAlert'
import SelectField from '~/components/ui/SelectField'
import { expertOptions } from '~/helpers/expert_options'
import { useRefusal } from '~/hooks/use_refusal'

interface ChangeExpertModalProps {
  /** Particulier dont on change l'expert ; `null` = modale fermée. */
  candidate: Pick<B2cCandidateRow, 'id' | 'name' | 'expert'> | null
  /** Membres actifs de l'équipe interne ; l'expert actuel est écarté ici. */
  experts: PlatformTeamMember[]
  onClose: () => void
}

/** Confie un particulier à un autre expert (#236) : la conversation suit la fiche. */
export function ChangeExpertModal({ candidate, experts, onClose }: ChangeExpertModalProps) {
  const form = useForm({ expertUserId: '' })
  const { refusal, clearRefusal, whenAccepted } = useRefusal()
  const current = candidate?.expert ?? null
  const others = experts.filter((expert) => expert.id !== current?.id)
  const selected =
    others.find((expert) => String(expert.id) === form.data.expertUserId) ?? others[0]

  const close = () => {
    clearRefusal()
    form.reset()
    form.clearErrors()
    onClose()
  }

  return (
    <Modal
      open={candidate !== null && current !== null}
      onClose={close}
      title="Changer d’expert"
      description={
        current &&
        `${candidate?.name} est suivi par ${current.name}. Sa fiche et sa conversation passeront au nouvel expert, historique compris ; ${current.name} n’y aura plus accès. Tous trois seront prévenus.`
      }
      dismissible={!form.processing}
    >
      <form
        className="space-y-6"
        aria-label="Changer d’expert"
        onSubmit={(event) => {
          event.preventDefault()
          if (!candidate || !current || !selected) return
          form.transform(() => ({
            expertUserId: String(selected.id),
            currentExpertUserId: current.id,
          }))
          form.put(BILLING_ADMIN_PATHS.expert(candidate.id), {
            preserveScroll: true,
            ...whenAccepted(close),
          })
        }}
      >
        <RefusalAlert message={refusal} />
        {selected ? (
          <SelectField
            label="Nouvel expert"
            name="expertUserId"
            options={expertOptions(others)}
            value={String(selected.id)}
            onChange={(value) => form.setData('expertUserId', value)}
            error={form.errors.expertUserId}
            showSelectedOptionDescription
          />
        ) : (
          <p className="text-sm text-muted">
            Aucun autre membre actif : invitez un expert depuis « Équipe interne ».
          </p>
        )}
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            type="button"
            variant="secondary"
            className="sm:flex-1"
            onClick={close}
            disabled={form.processing}
          >
            Annuler
          </Button>
          <Button
            type="submit"
            className="sm:flex-1"
            disabled={!selected || form.processing}
            isLoading={form.processing}
          >
            Changer d’expert
          </Button>
        </div>
      </form>
    </Modal>
  )
}
