import { CHAT_PATHS } from '#shared/constants/chat'
import type { ChatManagementView } from '#shared/types/chat/views'
import { router } from '@inertiajs/react'
import { useState } from 'react'
import Button from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import ConfirmModal from '~/components/ui/ConfirmModal'
import { RefusalAlert } from '~/components/ui/RefusalAlert'
import SelectField from '~/components/ui/SelectField'
import { useRefusal } from '~/hooks/use_refusal'

interface ChatManagementProps {
  conversationId: number
  candidateLabel: string
  management: ChatManagementView
}

type PendingAction = 'release' | 'transfer'

/** Admin de la plateforme : expert responsable, remise dans la file et transfert (#216). */
export function ChatManagement({
  conversationId,
  candidateLabel,
  management,
}: ChatManagementProps) {
  const { expertName, canRelease, movesRecord, targets } = management
  const [targetId, setTargetId] = useState('')
  const [confirming, setConfirming] = useState<PendingAction | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { refusal, whenAccepted } = useRefusal()
  const target = targets.find((expert) => String(expert.id) === targetId)
  const releasing = confirming === 'release'

  const submit = () => {
    const [path, data] = releasing
      ? [CHAT_PATHS.expertRelease(conversationId), {}]
      : [CHAT_PATHS.expertTransfer(conversationId), { expertUserId: Number(targetId) }]
    setSubmitting(true)
    router.post(path, data, {
      preserveScroll: true,
      ...whenAccepted(() => setTargetId('')),
      onFinish: () => {
        setSubmitting(false)
        setConfirming(null)
      },
    })
  }

  return (
    <Card
      variant="flat"
      padding="md"
      role="region"
      aria-label="Gestion de la conversation"
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">
          {expertName ? (
            <>
              Suivie par <span className="font-semibold text-ink">{expertName}</span>
            </>
          ) : (
            'Dans la file d’attente'
          )}
        </p>
        {canRelease && (
          <Button variant="outline" size="sm" onClick={() => setConfirming('release')}>
            Libérer
          </Button>
        )}
      </div>

      {targets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            aria-label="Transférer la conversation à"
            className="min-w-0 flex-1"
            options={[
              { value: '', label: 'Transférer à…' },
              ...targets.map((expert) => ({ value: String(expert.id), label: expert.name })),
            ]}
            value={targetId}
            onChange={setTargetId}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={!target}
            onClick={() => setConfirming('transfer')}
          >
            Transférer
          </Button>
        </div>
      )}

      <RefusalAlert message={refusal} />

      <ConfirmModal
        isOpen={confirming !== null}
        variant="warning"
        state={submitting ? 'loading' : 'idle'}
        title={releasing ? 'Libérer la conversation ?' : 'Transférer la conversation ?'}
        description={
          releasing
            ? 'Elle revient dans la file commune : n’importe quel expert pourra la prendre.'
            : `${target?.name ?? ''} répondra désormais à ${candidateLabel}.${
                movesRecord ? ' La fiche du candidat lui est aussi confiée.' : ''
              }`
        }
        confirmLabel={releasing ? 'Libérer' : 'Transférer'}
        onCancel={() => setConfirming(null)}
        onConfirm={submit}
      />
    </Card>
  )
}
