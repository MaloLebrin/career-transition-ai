import React from 'react'
import { formatSessionDate } from '#shared/helpers/date'
import { ExerciseResult, SupportPlanStep } from '../../types'
import NotesSection from '../dashboard/NotesSection'
import ExerciseResultVisualization from '../exercises/ExerciseResultVisualization'
import Badge from '../ui/Badge'
import { Modal } from '../ui/Modal'

interface Props {
  step: SupportPlanStep
  result?: ExerciseResult
  employeeId?: number
  onClose: () => void
  userRole: 'advisor' | 'employee'
}

const StepDetailModal: React.FC<Props> = ({ step, result, employeeId, onClose, userRole }) => {
  const renderResult = () => {
    if (!result) {
      return (
        <div className="py-20 text-center text-muted">
          <p className="font-medium italic">Aucun résultat disponible pour cette étape.</p>
        </div>
      )
    }
    return <ExerciseResultVisualization result={result} />
  }

  return (
    <Modal open onClose={onClose} title={step.title} description={step.description} size="2xl">
      <div className="flex items-center space-x-3 mb-8">
        <Badge variant={step.completed ? 'lime' : 'slate'}>
          {step.completed ? 'Étape Validée' : 'En attente'}
        </Badge>
        <span className="text-xs font-semibold text-muted">
          Dossier #{String(step.id).slice(0, 8)}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-8 space-y-12">
          <section className="space-y-6">
            <h3 className="text-[11px] font-black text-muted uppercase tracking-[0.4em] px-2">
              Visualisation du Résultat
            </h3>
            {renderResult()}
          </section>

          {result?.qualitativeAnalysis && (
            <section className="space-y-4 pb-10">
              <h3 className="text-[11px] font-black text-violet-600 uppercase tracking-[0.4em] px-2">
                Analyse Synthétique Gemini
              </h3>
              <div className="bg-violet-50/50 p-10 rounded-[48px] border border-violet-100 relative overflow-hidden group">
                <div className="absolute top-0 left-0 w-2 h-full bg-violet-600"></div>
                <p className="italic text-violet-900 leading-relaxed text-base font-medium relative z-10">
                  "{result.qualitativeAnalysis}"
                </p>
              </div>
            </section>
          )}
        </div>

        <div className="lg:col-span-4 space-y-8">
          <div className="bg-slate-50 p-8 rounded-[48px] border border-slate-100 shadow-sm">
            <h3 className="text-[11px] font-black text-muted uppercase tracking-[0.3em] mb-8">
              Informations Session
            </h3>
            <div className="space-y-6">
              <div>
                <div className="text-[9px] font-black text-muted uppercase tracking-widest mb-1">
                  Échéance prévue
                </div>
                <div className="text-base font-black text-slate-900">
                  {formatSessionDate(step.dueDate)}
                </div>
              </div>
              {result && (
                <div>
                  <div className="text-[9px] font-black text-muted uppercase tracking-widest mb-1">
                    Passage le
                  </div>
                  <div className="text-base font-black text-slate-900">
                    {formatSessionDate(result.date)}
                  </div>
                </div>
              )}
              {result && (
                <div>
                  <div className="text-[9px] font-black text-muted uppercase tracking-widest mb-1">
                    Durée totale
                  </div>
                  <div className="text-base font-black text-slate-900">
                    {Math.floor(result.duration / 60)} min {result.duration % 60} s
                  </div>
                </div>
              )}
            </div>
          </div>

          {employeeId && result && (
            <NotesSection
              employeeId={employeeId}
              context="exercise"
              exerciseResultId={result.id}
              isAdvisor={userRole === 'advisor'}
              useModal={false}
            />
          )}
        </div>
      </div>
    </Modal>
  )
}

export default StepDetailModal
