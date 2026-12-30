import { ACCOUNT_TYPES, type ExerciseLockReason } from '#shared/constants/b2c'
import { EXPERT_REQUEST_PATHS } from '#shared/constants/expert_request'
import { PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import type { CandidateSynthesisEmployee } from '#shared/types/employee_synthesis/candidate_view'
import { Head, router } from '@inertiajs/react'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import { ResultsLockedCard } from '~/components/dashboard/b2c/ResultsLockedCard'
import { CandidateSynthesisProfile } from '~/components/dashboard/synthesis/CandidateSynthesisProfile'
import { CandidateSynthesisResults } from '~/components/dashboard/synthesis/CandidateSynthesisResults'
import Card from '~/components/ui/Card'
import { Companion } from '~/components/ui/Companion'
import Button from '~/components/ui/Button'
import { useAuth } from '~/hooks/use_auth'
import { useLivePdfExport, type LivePdfExport } from '~/hooks/use_live_pdf_export'
import AppLink from '~/components/ui/AppLink'

type CandidateSynthesisProps =
  | {
      shared: false
      /** `payment` (#101) : particulier dont le forfait n'est pas réglé ; `null` : pas encore partagée. */
      lockedReason?: ExerciseLockReason | null
      employeeId: string
      employee: null
      synthesis: null
      latestPdfJob: null
    }
  | {
      shared: true
      lockedReason?: null
      employeeId: string
      employee: CandidateSynthesisEmployee
      synthesis: {
        shareStatus: 'draft' | 'shared'
        sharedAt: string | null
        expertCommentsShared: string | null
        executiveSummaryOverride: string | null
      }
      latestPdfJob: LivePdfExport
    }

export default function CandidateSynthesisPage(props: CandidateSynthesisProps) {
  if (!props.shared) {
    if (props.lockedReason === 'payment') {
      return (
        <DashboardLayout>
          <Head title="Synthèse" />
          <ResultsLockedCard
            title="Votre synthèse est réservée au forfait"
            description="La synthèse rassemble vos résultats, vos analyses IA et les commentaires de votre expert. Elle se débloque avec le forfait."
          />
        </DashboardLayout>
      )
    }
    return (
      <DashboardLayout>
        <Head title="Synthèse" />
        <Card className="p-8">
          <div className="text-sm font-bold text-brand-navy/40 uppercase tracking-widest">
            Synthèse
          </div>
          <div className="mt-2 text-brand-navy">
            Votre synthèse n’est pas encore partagée par votre expert. Vous recevrez une
            notification dès qu’elle sera disponible.
          </div>
        </Card>
      </DashboardLayout>
    )
  }

  return <SharedSynthesis {...props} />
}

function SharedSynthesis({
  employeeId,
  employee,
  synthesis,
  latestPdfJob,
}: Extract<CandidateSynthesisProps, { shared: true }>) {
  // Statut du PDF poussé par Transmit : pas besoin de recharger la page (#70).
  const pdfJob = useLivePdfExport(employeeId, latestPdfJob)
  // #103 : un particulier (forfait réglé, puisqu'il voit sa synthèse) peut demander un expert.
  const { user } = useAuth()
  const isB2c = user?.accountType === ACCOUNT_TYPES.B2C
  const pdfInProgress =
    pdfJob?.status === PDF_EXPORT_STATUSES.PENDING ||
    pdfJob?.status === PDF_EXPORT_STATUSES.PROCESSING
  const pdfFailed = pdfJob?.status === PDF_EXPORT_STATUSES.FAILED
  const canGenerate = !pdfInProgress && (!pdfJob?.downloadUrl || pdfJob.outdated || pdfFailed)

  return (
    <DashboardLayout>
      <Head title="Synthèse" />
      <div className="space-y-6">
        <Card className="p-8 border-t-[3px] border-t-brand-sage">
          <div className="text-sm font-bold text-brand-sage uppercase tracking-widest">
            {synthesis.shareStatus === 'shared' ? 'Synthèse partagée' : 'Votre synthèse'}
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy">{employee.name}</div>
          <div className="text-sm text-brand-navy/60">{employee.roleText}</div>
          <div className="mt-4 space-y-3">
            {pdfJob?.downloadUrl && (
              <a
                href={pdfJob.downloadUrl}
                className="inline-flex items-center justify-center rounded-xl bg-brand-sage px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity"
              >
                Télécharger le PDF
              </a>
            )}
            {pdfInProgress && (
              <p role="status" className="text-sm text-ink-soft">
                {pdfJob?.downloadUrl
                  ? 'Génération d’un nouveau PDF en cours… En attendant, le PDF précédent reste disponible.'
                  : 'Génération du PDF en cours… Le lien apparaîtra ici dès qu’il sera prêt.'}
              </p>
            )}
            {pdfFailed && (
              <p role="alert" className="text-sm text-danger font-medium">
                La génération du PDF a échoué. Vous pouvez réessayer.
              </p>
            )}
            {!pdfInProgress && pdfJob?.outdated && (
              <p className="text-sm text-ink-soft">
                Votre synthèse a pu changer depuis ce PDF. Régénérez-le pour l’avoir à jour.
              </p>
            )}
            {canGenerate && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  router.post('/dashboard/candidat/synthesis/pdf', {}, { preserveScroll: true })
                }
              >
                {pdfJob?.downloadUrl ? 'Régénérer le PDF' : 'Générer le PDF'}
              </Button>
            )}
          </div>
        </Card>

        {synthesis.executiveSummaryOverride && (
          <Card className="p-8">
            <div className="text-sm font-bold text-brand-navy/40 uppercase tracking-widest mb-3">
              Résumé
            </div>
            <div className="text-sm text-brand-navy whitespace-pre-wrap">
              {synthesis.executiveSummaryOverride}
            </div>
          </Card>
        )}

        <Card variant="sage" className="p-8">
          <div className="text-sm font-bold text-brand-sage uppercase tracking-widest mb-3">
            Commentaires de votre expert
          </div>
          {synthesis.expertCommentsShared ? (
            <div className="text-sm text-brand-navy whitespace-pre-wrap">
              {synthesis.expertCommentsShared}
            </div>
          ) : (
            <div className="flex items-center gap-3 text-sm text-ink-soft">
              <Companion pose="rest" size="sm" />
              <p>Aucun commentaire partagé pour le moment.</p>
            </div>
          )}
          {isB2c && (
            <p className="mt-4 text-sm text-ink-soft">
              Envie d’aller plus loin ?{' '}
              <AppLink
                href={EXPERT_REQUEST_PATHS.page}
                className="font-medium text-accent hover:underline"
              >
                Être accompagné par un expert
              </AppLink>
            </p>
          )}
        </Card>

        <CandidateSynthesisProfile employee={employee} />
        <CandidateSynthesisResults results={employee.results} />
      </div>
    </DashboardLayout>
  )
}
