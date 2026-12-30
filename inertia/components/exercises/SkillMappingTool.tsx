import type {
  ExerciseToolProps,
  SkillMappingDraft,
  SkillMappingResult,
  SkillMappingRow,
} from '#shared/types/exercise/tool'
import React, { useState } from 'react'
import { useExerciseDraft } from '../../hooks/use_exercise_draft'
import { useExerciseTimer } from '../../hooks/use_exercise_timer'
import { extractSkillMappingFromText } from '../../helpers/ai'
import type { Experience } from '../../types'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import { SkillMappingNarrativeStep } from './skill_mapping/SkillMappingNarrativeStep'
import { SkillMappingTable } from './skill_mapping/SkillMappingTable'
import { restoreEmptyTexts } from '#shared/helpers/exercise/saved_texts'

type SkillRow = SkillMappingRow

type Props = ExerciseToolProps<SkillMappingResult, SkillMappingDraft> & {
  experiences: Experience[]
}

const newRowId = () => Math.random().toString(36).slice(2, 11)

const isFilled = (row: SkillRow) =>
  [row.mission, row.activity, row.proof].some((text) => Boolean(text?.trim()))

const SkillMappingTool: React.FC<Props> = ({
  onSave,
  onSaveDraft,
  initialDraftPromise,
  experiences,
}) => {
  const [step, setStep] = useState<1 | 2>(1)
  const [selectedExpId, setSelectedExpId] = useState<string>('')
  const [rows, setRows] = useState<SkillRow[]>([])
  const [narrative, setNarrative] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [aiNotice, setAiNotice] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const timer = useExerciseTimer()
  const draft = useExerciseDraft<SkillMappingDraft>(
    { rows, selectedExpId, step, narrative },
    onSaveDraft,
    {
      initialDraftPromise,
      navigationKeys: ['step'],
      // Brouillon (`rows`) ou résultat terminé (`mapping`, #217).
      onHydrate: (data) => {
        if (!data) return
        const saved = data as Partial<SkillMappingDraft & SkillMappingResult>
        const savedRows = saved.rows?.length ? saved.rows : saved.mapping
        setRows(
          Array.isArray(savedRows)
            ? savedRows.map((row) => ({ ...restoreEmptyTexts(row), id: row.id || newRowId() }))
            : []
        )
        setSelectedExpId(saved.selectedExpId || saved.experienceId || '')
        setStep(data.step || 1)
        setNarrative(data.narrative || '')
      },
    }
  )

  const selectedExp = experiences.find((e) => e.id === selectedExpId)

  const handleProcessNarrative = async () => {
    if (!narrative.trim()) return
    setIsProcessing(true)
    setAiNotice(null)
    try {
      const result = await extractSkillMappingFromText(narrative)
      // Rien d'extrait : les lignes déjà saisies restent.
      if (result.mapping.length > 0) {
        setRows(result.mapping.map((row) => ({ ...row, id: newRowId() })))
      } else {
        setAiNotice(
          'L’IA n’a rien pu extraire de ce récit. Précisez-le, ou remplissez le tableau vous-même.'
        )
      }
      setStep(2)
    } catch {
      setAiNotice(
        'L’assistance IA ne répond pas pour le moment. Votre récit est conservé : réessayez plus tard, ou remplissez le tableau vous-même.'
      )
    } finally {
      setIsProcessing(false)
    }
  }

  const openTable = () => {
    setAiNotice(null)
    setStep(2)
  }

  const addRow = () => {
    setRows([...rows, { id: newRowId(), mission: '', activity: '', proof: '' }])
  }

  const removeRow = (id: string) => {
    setRows(rows.filter((r) => r.id !== id))
  }

  const updateRow = (id: string, field: keyof SkillRow, value: string) => {
    setSaveError(null)
    setRows(rows.map((r) => (r.id === id ? { ...r, [field]: value } : r)))
  }

  const handleSave = () => {
    const filledRows = rows.filter(isFilled)
    if (filledRows.length === 0) {
      setSaveError('Ajoutez au moins une ligne (mission, activité ou preuve) avant de valider.')
      return
    }
    setSaveError(null)
    void draft.submit(() =>
      onSave(
        {
          mapping: filledRows,
          experienceId: selectedExpId,
          jobTitle: selectedExp?.title || 'Analyse de récit',
        },
        timer.elapsedSeconds()
      )
    )
  }

  if (step === 1) {
    return (
      <SkillMappingNarrativeStep
        experiences={experiences}
        selectedExpId={selectedExpId}
        onSelectExperience={setSelectedExpId}
        narrative={narrative}
        onNarrativeChange={setNarrative}
        isProcessing={isProcessing}
        onProcess={() => void handleProcessNarrative()}
        error={aiNotice}
        onOpenTable={rows.length > 0 || aiNotice ? openTable : undefined}
        tableLabel={rows.length > 0 ? 'Revenir au tableau' : 'Remplir le tableau moi-même'}
      />
    )
  }

  return (
    <div className="max-w-7xl mx-auto space-y-10 animate-fadeIn pb-20">
      <div className="flex flex-col md:flex-row justify-between items-end gap-6">
        <div>
          <Badge variant="lime">Validation des Acquis</Badge>
          <h2 className="text-4xl font-black text-slate-900 mt-2 tracking-tight italic">
            {selectedExp ? `${selectedExp.title}` : 'Analyse de votre récit'}
          </h2>
          <p className="text-slate-400 font-bold uppercase text-[10px] tracking-widest mt-1">
            Vérifiez et ajustez la structure extraite de vos propos.
          </p>
        </div>
        <div className="flex gap-4">
          <Button
            onClick={addRow}
            variant="outline"
            size="sm"
            icon={
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 4v16m8-8H4"
                />
              </svg>
            }
          >
            Ajouter une ligne
          </Button>
        </div>
      </div>

      {aiNotice && (
        <p role="alert" className="rounded-xl bg-danger-soft p-4 text-sm font-bold text-danger">
          {aiNotice}
        </p>
      )}

      <SkillMappingTable rows={rows} onUpdate={updateRow} onRemove={removeRow} />

      {saveError && (
        <p role="alert" className="rounded-xl bg-danger-soft p-4 text-sm font-bold text-danger">
          {saveError}
        </p>
      )}

      <div className="mt-12 flex flex-col md:flex-row justify-between items-center gap-6 border-t border-slate-100 pt-10">
        <Button
          onClick={() => {
            setAiNotice(null)
            setStep(1)
          }}
          variant="ghost"
          size="sm"
          icon={
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M10 19l-7-7m0 0l7-7m-7 7h18"
              />
            </svg>
          }
        >
          Modifier mon récit
        </Button>
        <div className="flex gap-4 w-full md:w-auto">
          <Button
            onClick={handleSave}
            size="lg"
            className="px-16 w-full md:w-auto shadow-2xl shadow-indigo-100"
          >
            Valider & Transmettre
          </Button>
        </div>
      </div>
    </div>
  )
}

export default SkillMappingTool
