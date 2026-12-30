import {
  TARGET_TYPES,
  type ExerciseToolProps,
  type TargetingResult,
  type TargetItem,
  type TargetType,
} from '#shared/types/exercise/tool'
import React, { useState } from 'react'
import { useExerciseDraft } from '../../hooks/use_exercise_draft'
import { useExerciseTimer } from '../../hooks/use_exercise_timer'
import { suggestTargets } from '../../helpers/ai'
import Button from '../ui/Button'
import Card from '../ui/Card'
import { restoreEmptyTexts } from '#shared/helpers/exercise/saved_texts'

type Props = ExerciseToolProps<TargetingResult> & {
  employeeProfile?: { skills: string[]; targetRole: string }
}

const newTargetId = () => Math.random().toString(36).slice(2, 11)

const TargetingTool: React.FC<Props> = ({
  onSave,
  onSaveDraft,
  initialDraftPromise,
  employeeProfile,
}) => {
  const [targets, setTargets] = useState<TargetItem[]>([])
  const [suggestions, setSuggestions] = useState<{ companies: string[]; sectors: string[] } | null>(
    null
  )
  const [isSuggesting, setIsSuggesting] = useState(false)
  const [aiNotice, setAiNotice] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const timer = useExerciseTimer()
  const draft = useExerciseDraft<TargetingResult>({ targets }, onSaveDraft, {
    initialDraftPromise,
    onHydrate: (data) => {
      if (!Array.isArray(data?.targets)) return
      setTargets(
        data.targets.map((target) => ({
          ...restoreEmptyTexts(target),
          id: target.id || newTargetId(),
        }))
      )
    },
  })

  const handleAISuggest = async () => {
    if (!employeeProfile) return
    setIsSuggesting(true)
    setAiNotice(null)
    try {
      const res = await suggestTargets(employeeProfile)
      if (res.companies.length === 0 && res.sectors.length === 0) {
        setAiNotice(
          'L’IA n’a aucune suggestion pour votre profil. Ajoutez vos cibles à la main ci-dessous.'
        )
        return
      }
      setSuggestions(res)
    } catch {
      setAiNotice(
        'L’assistance IA ne répond pas pour le moment. Réessayez plus tard, ou ajoutez vos cibles à la main ci-dessous.'
      )
    } finally {
      setIsSuggesting(false)
    }
  }

  const addTarget = (name: string = '', type: TargetType = TARGET_TYPES.COMPANY) => {
    const newItem: TargetItem = {
      id: newTargetId(),
      name,
      type,
      comment: '',
    }
    setTargets([newItem, ...targets])
  }

  /** Suggestion de l'IA (entreprise ou secteur, #236) : jamais deux fois la même cible. */
  const addSuggestion = (name: string, type: TargetType) => {
    const alreadyListed = targets.some(
      (target) =>
        target.type === type && target.name.trim().toLowerCase() === name.trim().toLowerCase()
    )
    if (!alreadyListed) addTarget(name, type)
  }

  const updateTarget = (id: string, field: keyof TargetItem, value: string) => {
    if (field === 'name') setSaveError(null)
    setTargets(targets.map((t) => (t.id === id ? { ...t, [field]: value } : t)))
  }

  const removeTarget = (id: string) => {
    setTargets(targets.filter((t) => t.id !== id))
  }

  const handleSave = () => {
    const validTargets = targets.filter((t) => t.name.trim() !== '')
    if (validTargets.length === 0) {
      setSaveError('Veuillez ajouter au moins une cible avec un nom.')
      return
    }
    setSaveError(null)
    void draft.submit(() => onSave({ targets: validTargets }, timer.elapsedSeconds()))
  }

  return (
    <Card className="p-10 max-w-5xl mx-auto animate-fadeIn">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <h3 className="text-3xl font-black text-slate-900 mb-4 tracking-tight">
          Ciblage & Plan d'Action
        </h3>
        <p className="text-slate-500 leading-relaxed">
          Identifiez les structures qui correspondent à votre projet professionnel. Une fois votre
          ciblage validé, vous planifierez vos actions pour chaque cible.
        </p>

        {employeeProfile && (
          <div className="mt-6 flex justify-center">
            <Button
              variant="outline"
              size="sm"
              onClick={handleAISuggest}
              isLoading={isSuggesting}
              icon={
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M13 10V3L4 14h7v7l9-11h-7z"
                  />
                </svg>
              }
            >
              Faire brainstormer l'IA
            </Button>
          </div>
        )}
      </div>

      {aiNotice && (
        <p
          role="alert"
          className="mb-12 rounded-xl bg-danger-soft p-4 text-sm font-bold text-danger"
        >
          {aiNotice}
        </p>
      )}

      {suggestions && (
        <div className="mb-12 p-8 bg-violet-50 rounded-[32px] border border-violet-100 animate-slideUp">
          <h4 className="text-[10px] font-black text-violet-600 uppercase tracking-widest mb-4">
            Suggestions de l'IA
          </h4>
          <div className="flex flex-wrap gap-2">
            {suggestions.companies.map((c, i) => (
              <Button
                key={i}
                onClick={() => addSuggestion(c, TARGET_TYPES.COMPANY)}
                variant="outline"
                size="sm"
                className="bg-white"
              >
                + {c}
              </Button>
            ))}
            {suggestions.sectors.map((s, i) => (
              <Button
                key={i}
                onClick={() => addSuggestion(s, TARGET_TYPES.SECTOR)}
                variant="outline"
                size="sm"
                wrapOnMobile
                className="bg-white"
              >
                + Secteur : {s}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-6">
        <div className="flex flex-wrap justify-between gap-3 items-center px-4">
          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
            Ma liste de cibles ({targets.length})
          </h4>
          <Button
            onClick={() => addTarget()}
            size="sm"
            variant="primary"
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
            Ajouter manuellement
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-6">
          {targets.map((target) => (
            <div
              key={target.id}
              className="bg-slate-50 p-8 rounded-[40px] border border-slate-100 relative group animate-slideUp"
            >
              <button
                type="button"
                aria-label={
                  target.name ? `Supprimer la cible ${target.name}` : 'Supprimer la cible'
                }
                onClick={() => removeTarget(target.id)}
                className="absolute top-8 right-8 text-muted hover:text-danger transition-colors cursor-pointer"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-4v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                  />
                </svg>
              </button>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <div className="space-y-1">
                  <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest px-2">
                    Nom de l'entité
                  </label>
                  <input
                    placeholder="Ex: AFPA, L'Oréal, Startup X..."
                    className="w-full p-4 bg-white border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold transition-all"
                    value={target.name}
                    onChange={(e) => updateTarget(target.id, 'name', e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest px-2">
                    Type de structure
                  </label>
                  <select
                    className="w-full p-4 bg-white border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold transition-all h-[54px]"
                    value={target.type}
                    onChange={(e) => updateTarget(target.id, 'type', e.target.value as any)}
                  >
                    {Object.values(TARGET_TYPES).map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest px-2">
                  Commentaires / Motivations
                </label>
                <textarea
                  placeholder="Pourquoi ciblez-vous cette structure ?"
                  className="w-full p-4 bg-white border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm text-slate-600 h-28 resize-none transition-all"
                  value={target.comment}
                  onChange={(e) => updateTarget(target.id, 'comment', e.target.value)}
                />
              </div>
            </div>
          ))}

          {targets.length === 0 && (
            <div className="py-20 text-center border-2 border-dashed border-slate-100 rounded-[48px] bg-slate-50/50">
              <p className="text-slate-400 font-bold italic">
                Utilisez le bouton IA ou ajoutez manuellement vos premières cibles.
              </p>
            </div>
          )}
        </div>
      </div>

      {saveError && (
        <p
          role="alert"
          className="mt-12 rounded-xl bg-danger-soft p-4 text-sm font-bold text-danger"
        >
          {saveError}
        </p>
      )}
      <div className="mt-12 flex flex-col md:flex-row gap-4 border-t border-slate-50 pt-10">
        <Button onClick={handleSave} className="grow" size="lg" variant="emphasis">
          Valider mon ciblage expert
        </Button>
      </div>
    </Card>
  )
}

export default TargetingTool
