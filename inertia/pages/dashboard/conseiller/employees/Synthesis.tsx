import {
  SYNTHESIS_TEXT_MAX_LENGTH,
  type SynthesisTextField,
} from '#shared/constants/employee_synthesis'
import { PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import { Head, router } from '@inertiajs/react'
import { useCallback, useMemo, useState } from 'react'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import AppLink from '~/components/ui/AppLink'
import Button from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import { Textarea } from '~/components/ui/Textarea'
import { EXERCISE_COLORS, EXERCISE_LIST, EXERCISE_SLUGS } from '~/config/exercises'
import type { ExerciseType } from '~/types'
import { useLivePdfExport, type LivePdfExport } from '~/hooks/use_live_pdf_export'
import type { Employee } from '~/types/employee'

type SynthesisProps = {
  employeeId: string
  employee: Employee
  synthesis: {
    shareStatus: 'draft' | 'shared'
    sharedAt: string | null
    expertCommentsShared: string | null
    expertNotesInternal: string | null
    executiveSummaryOverride: string | null
  }
  latestCompletedByType: Record<string, number>
  latestPdfJob: LivePdfExport
}

export default function EmployeeSynthesisPage({
  employeeId,
  employee,
  synthesis,
  latestCompletedByType,
  latestPdfJob,
}: SynthesisProps) {
  const [saving, setSaving] = useState(false)
  // Erreurs de validation du dernier enregistrement (#181) : sans elles, un texte
  // refusé (trop long…) donnait l'impression d'être enregistré.
  const [errors, setErrors] = useState<Partial<Record<SynthesisTextField, string>>>({})
  const [generatingPdf, setGeneratingPdf] = useState(false)
  const livePdfJob = useLivePdfExport(employeeId, latestPdfJob)
  const [expertCommentsShared, setExpertCommentsShared] = useState(
    synthesis.expertCommentsShared ?? ''
  )
  const [expertNotesInternal, setExpertNotesInternal] = useState(
    synthesis.expertNotesInternal ?? ''
  )
  const [executiveSummaryOverride, setExecutiveSummaryOverride] = useState(
    synthesis.executiveSummaryOverride ?? ''
  )

  const isShared = synthesis.shareStatus === 'shared'
  const pdfFailed = livePdfJob?.status === PDF_EXPORT_STATUSES.FAILED
  const pdfInProgress =
    livePdfJob?.status === PDF_EXPORT_STATUSES.PENDING ||
    livePdfJob?.status === PDF_EXPORT_STATUSES.PROCESSING
  // Fichier périmé et dernière demande en échec : « Relancer le PDF » suffit.
  const canRegenerate = Boolean(livePdfJob?.downloadUrl && livePdfJob.outdated) && !pdfFailed
  const canGenerate = !pdfInProgress && (!livePdfJob?.downloadUrl || canRegenerate)

  const latestResults = useMemo(() => {
    const byType = new Map<string, (typeof employee.exercises)[0]>()
    for (const res of employee.exercises) {
      const key = (res.type as string).toLowerCase()
      const existing = byType.get(key)
      if (!existing || (res.date && (!existing.date || res.date > existing.date))) {
        byType.set(key, res)
      }
    }
    return Array.from(byType.values())
  }, [employee.exercises])

  const handleSave = useCallback(() => {
    setSaving(true)
    router.put(
      `/dashboard/conseiller/employees/${employeeId}/synthesis`,
      {
        expertCommentsShared: expertCommentsShared || null,
        expertNotesInternal: expertNotesInternal || null,
        executiveSummaryOverride: executiveSummaryOverride || null,
      },
      {
        preserveScroll: true,
        onSuccess: () => setErrors({}),
        onError: (next) => setErrors(next),
        onFinish: () => setSaving(false),
      }
    )
  }, [employeeId, expertCommentsShared, expertNotesInternal, executiveSummaryOverride])

  const handleShareToggle = useCallback(() => {
    router.post(
      `/dashboard/conseiller/employees/${employeeId}/synthesis/${isShared ? 'unshare' : 'share'}`,
      {},
      { preserveScroll: true }
    )
  }, [employeeId, isShared])

  const handleFailedPdf = useCallback(
    (action: 'retry' | 'delete') => {
      if (!livePdfJob) return
      const url = `/dashboard/conseiller/employees/${employeeId}/synthesis/pdf/${livePdfJob.id}`
      if (action === 'retry') router.post(`${url}/retry`, {}, { preserveScroll: true })
      else router.delete(url, { preserveScroll: true })
    },
    [employeeId, livePdfJob]
  )

  const handleGeneratePdf = useCallback(() => {
    if (!isShared) return
    setGeneratingPdf(true)
    router.post(
      `/dashboard/conseiller/employees/${employeeId}/synthesis/pdf`,
      {},
      {
        preserveScroll: true,
        onFinish: () => setGeneratingPdf(false),
      }
    )
  }, [employeeId, isShared])

  return (
    <DashboardLayout selectedEmployeeId={employeeId}>
      <Head title={`Synthèse - ${employee.name}`} />

      <div className="space-y-6">
        <Card className="p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-t-[3px] border-t-brand-sage">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-brand-sage">
              Synthèse
            </div>
            <div className="text-2xl font-bold text-brand-navy">{employee.name}</div>
            <div className="text-sm text-brand-navy/60">{employee.currentRole}</div>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <AppLink href={`/dashboard/conseiller/employees/${employeeId}`}>
              <Button variant="outline" size="sm">
                Retour
              </Button>
            </AppLink>
            <Button
              variant={isShared ? 'outline' : 'emphasis'}
              size="sm"
              onClick={handleShareToggle}
            >
              {isShared ? 'Désactiver le partage' : 'Partager au talent'}
            </Button>
            {pdfFailed && (
              <>
                <Button variant="outline" size="sm" onClick={() => handleFailedPdf('retry')}>
                  Relancer le PDF
                </Button>
                <Button variant="ghost" size="sm" onClick={() => handleFailedPdf('delete')}>
                  Supprimer l’export en échec
                </Button>
              </>
            )}
            {livePdfJob?.downloadUrl && (
              <a
                href={livePdfJob.downloadUrl}
                className="inline-flex items-center justify-center font-bold transition-all active:scale-95 cursor-pointer border-2 border-brand-sage/20 text-brand-sage hover:border-brand-sage px-4 py-2 text-sm rounded-xl gap-2"
                title="Télécharger le dernier PDF"
              >
                Télécharger PDF
              </a>
            )}
            {pdfInProgress && (
              <p role="status" className="text-sm text-ink-soft">
                Génération du PDF en cours…
              </p>
            )}
            {canGenerate && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleGeneratePdf}
                isLoading={generatingPdf}
                disabled={!isShared}
                title={
                  canRegenerate ? 'La synthèse a pu changer depuis le dernier PDF.' : undefined
                }
              >
                {canRegenerate ? 'Régénérer PDF' : 'Générer PDF (async)'}
              </Button>
            )}
            <Button variant="emphasis" size="sm" onClick={handleSave} isLoading={saving}>
              Enregistrer
            </Button>
          </div>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <Card className="p-6">
              <h3 className="text-sm font-bold text-brand-sage uppercase tracking-widest mb-3">
                Commentaires partageables (talent + PDF)
              </h3>
              <Textarea
                aria-label="Commentaires partageables"
                className="min-h-[140px]"
                maxLength={SYNTHESIS_TEXT_MAX_LENGTH}
                value={expertCommentsShared}
                onChange={(e) => setExpertCommentsShared(e.target.value)}
                placeholder="Message au talent, recommandations, angles de lecture…"
                error={errors.expertCommentsShared}
              />
              <div className="mt-3 text-xs text-brand-navy/50">
                Statut partage:{' '}
                <span className="font-bold">{isShared ? 'Partagé' : 'Brouillon'}</span>
              </div>
            </Card>

            <Card className="p-6">
              <h3 className="text-sm font-bold text-brand-navy/40 uppercase tracking-widest mb-3">
                Résumé exécutif (optionnel)
              </h3>
              <Textarea
                aria-label="Résumé exécutif"
                className="min-h-[120px]"
                maxLength={SYNTHESIS_TEXT_MAX_LENGTH}
                value={executiveSummaryOverride}
                onChange={(e) => setExecutiveSummaryOverride(e.target.value)}
                placeholder="Si rempli, ce texte remplacera le résumé auto."
                error={errors.executiveSummaryOverride}
              />
            </Card>

            <Card className="p-6">
              <h3 className="text-sm font-bold text-brand-navy/40 uppercase tracking-widest mb-3">
                Résultats (derniers complétés par type)
              </h3>
              {latestResults.length === 0 ? (
                <p className="text-sm text-brand-navy/60">
                  Aucun exercice complété pour l’instant.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {latestResults.map((res) => {
                    const slug =
                      EXERCISE_SLUGS[res.type as keyof typeof EXERCISE_SLUGS] ??
                      (res.type as string).toLowerCase()
                    const title =
                      EXERCISE_LIST.find((e) => e.slug === slug)?.title ?? (res.type as string)
                    const isLatestCompleted = Boolean(
                      latestCompletedByType[(res.type as string).toLowerCase()]
                    )
                    const colors = EXERCISE_COLORS[res.type as ExerciseType]
                    return (
                      <AppLink
                        key={res.id}
                        href={`/dashboard/conseiller/employees/${employeeId}/exercises/results/${slug}`}
                        className={`block p-4 rounded-2xl border hover:shadow-md transition-all ${colors ? `${colors.bg} ${colors.border}` : 'bg-brand-ivory/30 border-brand-navy/5'}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div
                              className={`font-bold ${colors ? colors.text : 'text-brand-navy'}`}
                            >
                              {title}
                            </div>
                          </div>
                          {isLatestCompleted && (
                            <span className="text-[9px] font-bold uppercase tracking-widest text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                              Dernier
                            </span>
                          )}
                        </div>
                      </AppLink>
                    )
                  })}
                </div>
              )}
            </Card>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <Card className="p-6">
              <h3 className="text-sm font-bold text-brand-terracotta uppercase tracking-widest mb-3">
                Notes internes (expert uniquement)
              </h3>
              <Textarea
                aria-label="Notes internes"
                className="min-h-[220px]"
                maxLength={SYNTHESIS_TEXT_MAX_LENGTH}
                value={expertNotesInternal}
                onChange={(e) => setExpertNotesInternal(e.target.value)}
                placeholder="Préparation d’entretien, hypothèses, zones à creuser…"
                error={errors.expertNotesInternal}
              />
              <div className="mt-3 text-xs text-brand-navy/50">
                Ces notes ne seront jamais visibles côté talent ni dans le PDF partageable.
              </div>
            </Card>
          </div>
        </div>
      </div>
    </DashboardLayout>
  )
}
