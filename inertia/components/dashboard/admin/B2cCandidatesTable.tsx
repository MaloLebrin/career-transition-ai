import { router } from '@inertiajs/react'
import { useState } from 'react'
import { BILLING_ADMIN_PATHS } from '#shared/constants/billing'
import { formatDateTimeFR } from '#shared/helpers/date'
import type { B2cCandidateRow } from '#shared/types/billing/admin'
import type { PlatformTeamMember } from '#shared/types/expert_request/admin'
import { ChangeExpertModal } from '~/components/dashboard/admin/ChangeExpertModal'
import { RemoveExpertModal } from '~/components/dashboard/admin/RemoveExpertModal'
import Badge from '~/components/ui/Badge'
import Button from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import ConfirmModal from '~/components/ui/ConfirmModal'

interface B2cCandidatesTableProps {
  candidates: B2cCandidateRow[]
  /** Membres proposés pour remplacer l'expert d'un particulier (#236). */
  experts: PlatformTeamMember[]
}

/**
 * Particuliers inscrits : droit, demande en attente, octroi manuel d'un accès (#107) ;
 * expert, à remplacer ou à retirer (#236).
 */
export function B2cCandidatesTable({ candidates, experts }: B2cCandidatesTableProps) {
  const [expertAction, setExpertAction] = useState<{
    kind: 'change' | 'remove'
    candidateId: number
  } | null>(null)
  // Relu dans les props : après un refus, la modale repart de l'expert à jour.
  const target = candidates.find(({ id }) => id === expertAction?.candidateId) ?? null
  const closeExpertAction = () => setExpertAction(null)

  const [pending, setPending] = useState<B2cCandidateRow | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const confirmGrant = () => {
    if (!pending || submitting) return
    setSubmitting(true)
    router.post(
      BILLING_ADMIN_PATHS.grant(pending.id),
      {},
      {
        preserveScroll: true,
        onFinish: () => {
          setSubmitting(false)
          setPending(null)
        },
      }
    )
  }

  if (candidates.length === 0) {
    return (
      <Card variant="flat" role="status">
        <p className="text-sm text-muted">Aucun particulier inscrit pour le moment.</p>
      </Card>
    )
  }

  return (
    <>
      <Card padding="none" className="relative overflow-x-auto">
        <table className="w-full text-sm" aria-label="Particuliers inscrits">
          <thead>
            <tr className="border-b border-hairline text-left text-muted">
              <th scope="col" className="px-5 py-3 font-medium">
                Particulier
              </th>
              <th scope="col" className="px-5 py-3 font-medium">
                Inscription
              </th>
              <th scope="col" className="px-5 py-3 font-medium">
                Forfait
              </th>
              <th scope="col" className="px-5 py-3 font-medium">
                Expert
              </th>
              <th scope="col" className="px-5 py-3 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((candidate) => (
              <tr key={candidate.id} className="border-b border-hairline last:border-b-0">
                <td className="px-5 py-3">
                  <div className="font-medium text-ink">{candidate.name}</div>
                  <div className="text-muted">
                    {candidate.email}
                    {!candidate.emailVerified && ' · e-mail non vérifié'}
                  </div>
                </td>
                <td className="px-5 py-3 text-ink-soft">
                  {candidate.createdAt ? formatDateTimeFR(candidate.createdAt) : '—'}
                </td>
                <td className="px-5 py-3">
                  <Badge variant={candidate.hasPaidAccess ? 'success' : 'neutral'} dot>
                    {candidate.hasPaidAccess ? 'Réglé' : 'Gratuit'}
                  </Badge>
                </td>
                <td className="px-5 py-3 text-ink-soft">
                  {candidate.expert?.name ??
                    (candidate.pendingExpertRequest ? 'Demande en attente' : '—')}
                </td>
                <td className="space-y-2 px-5 py-3 text-right">
                  {candidate.expert && (
                    <div className="flex flex-col items-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Changer l’expert de ${candidate.name}`}
                        onClick={() =>
                          setExpertAction({ kind: 'change', candidateId: candidate.id })
                        }
                      >
                        Changer d’expert
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Retirer l’expert de ${candidate.name}`}
                        onClick={() =>
                          setExpertAction({ kind: 'remove', candidateId: candidate.id })
                        }
                      >
                        Retirer l’expert
                      </Button>
                    </div>
                  )}
                  {!candidate.hasPaidAccess && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPending(candidate)}
                    >
                      Ouvrir l’accès
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <ChangeExpertModal
        candidate={expertAction?.kind === 'change' ? target : null}
        experts={experts}
        onClose={closeExpertAction}
      />
      <RemoveExpertModal
        candidate={expertAction?.kind === 'remove' ? target : null}
        onClose={closeExpertAction}
      />

      <ConfirmModal
        isOpen={pending !== null}
        title="Ouvrir l’accès au forfait"
        description={
          pending
            ? `Un paiement manuel à 0 € sera enregistré pour ${pending.name} : résultats débloqués, analyses IA lancées, particulier prévenu.`
            : undefined
        }
        variant="success"
        state={submitting ? 'loading' : 'idle'}
        confirmLabel="Ouvrir l’accès"
        cancelLabel="Annuler"
        onCancel={() => !submitting && setPending(null)}
        onConfirm={confirmGrant}
      />
    </>
  )
}
