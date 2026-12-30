import type { DiscDraft, ExerciseToolProps } from '#shared/types/exercise/tool'
import React, { useCallback, useMemo, useState } from 'react'
import { useExerciseDraft } from '../../hooks/use_exercise_draft'
import { useExerciseTimer } from '../../hooks/use_exercise_timer'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import Card from '../ui/Card'
import { DISC_BLOCKS } from './disc/disc_questionnaire'
import DiscResultSummary from './disc/DiscResultSummary'
import {
  computeDiscFromSelections,
  DISC_TRAITS,
  type DiscComputation,
  type DiscScores,
  type DiscSelection,
} from './disc/disc_scoring'

type DiscToolDraft = DiscDraft<DiscSelection, DiscComputation>

type Props = ExerciseToolProps<Record<string, unknown>, DiscToolDraft>

function isAnswered(selection: DiscSelection | undefined): boolean {
  return Boolean(selection?.most && selection?.least)
}

/** Réponses des blocs du questionnaire actuel ; le reste est ignoré. */
function savedSelections(value: unknown): Record<number, DiscSelection> {
  if (!value || typeof value !== 'object') return {}
  const source = value as Record<number, DiscSelection>
  return Object.fromEntries(
    DISC_BLOCKS.flatMap((_, idx) => (source[idx] ? [[idx, source[idx]] as const] : []))
  )
}

/** Scores d'un ancien résultat, enregistré sans les réponses. */
function savedScores(data: unknown): DiscScores | null {
  const source = (data ?? {}) as Partial<DiscScores>
  return DISC_TRAITS.every((trait) => Number.isFinite(source[trait]))
    ? (Object.fromEntries(DISC_TRAITS.map((trait) => [trait, source[trait]])) as DiscScores)
    : null
}

const DISCTool: React.FC<Props> = ({ onSave, onSaveDraft, initialDraftPromise, onRestart }) => {
  const [currentIdx, setCurrentIdx] = useState(0)
  const [selections, setSelections] = useState<Record<number, DiscSelection>>({})
  const [resultPreview, setResultPreview] = useState<DiscComputation | null>(null)
  /** Ancien résultat sans réponses : relu seulement, rien à revalider (#217). */
  const [legacyScores, setLegacyScores] = useState<DiscScores | null>(null)
  const timer = useExerciseTimer()

  const blocksCount = DISC_BLOCKS.length

  const hydrate = (data: Partial<DiscToolDraft> | null) => {
    if (!data) return
    const saved = savedSelections(data.selections)
    const firstOpen = DISC_BLOCKS.findIndex((_, idx) => !isAnswered(saved[idx]))
    setSelections(saved)

    // Toutes les réponses sont là : la synthèse, jamais la question 24.
    if (firstOpen === -1) {
      setCurrentIdx(blocksCount - 1)
      setResultPreview(computeDiscFromSelections(saved, blocksCount))
      return
    }
    if (Object.keys(saved).length === 0) {
      setLegacyScores(savedScores(data))
      return
    }
    // Jamais au-delà du premier bloc sans réponse.
    const idx = data.currentIdx
    setCurrentIdx(Number.isInteger(idx) && idx! >= 0 ? Math.min(idx!, firstOpen) : firstOpen)
  }

  const draft = useExerciseDraft<DiscToolDraft>(
    { selections, currentIdx, resultPreview },
    onSaveDraft,
    {
      initialDraftPromise,
      navigationKeys: ['currentIdx', 'resultPreview'],
      onHydrate: hydrate,
    }
  )

  const handleSelect = (trait: DiscSelection['most'], type: 'most' | 'least') => {
    const currentSelection = selections[currentIdx] || { most: '', least: '' }
    if (type === 'most' && currentSelection.least === trait) return
    if (type === 'least' && currentSelection.most === trait) return
    setSelections({ ...selections, [currentIdx]: { ...currentSelection, [type]: trait } })
  }

  const isCurrentStepValid = isAnswered(selections[currentIdx])

  const next = () => {
    if (currentIdx < DISC_BLOCKS.length - 1) {
      setCurrentIdx(currentIdx + 1)
    } else {
      finalize()
    }
  }

  const finalize = useCallback(() => {
    const computed = computeDiscFromSelections(selections, blocksCount)
    setResultPreview(computed)
  }, [selections, blocksCount])

  const saveResults = useCallback(() => {
    if (!resultPreview) return
    void draft.submit(() =>
      onSave(
        {
          // Backward-compatible keys (existing radar expects D/I/S/C)
          D: resultPreview.percent.D,
          I: resultPreview.percent.I,
          S: resultPreview.percent.S,
          C: resultPreview.percent.C,
          dominant: resultPreview.dominant,
          secondary: resultPreview.secondary,
          blocksCount: resultPreview.blocksCount,
          raw: resultPreview.raw,
          mostCount: resultPreview.mostCount,
          leastCount: resultPreview.leastCount,
          selections,
          currentIdx,
          version: resultPreview.version,
        },
        timer.elapsedSeconds()
      )
    )
  }, [onSave, resultPreview, selections, currentIdx, draft, timer])

  const currentBlock = DISC_BLOCKS[currentIdx]

  const percent = useMemo(() => resultPreview?.percent ?? null, [resultPreview])

  return (
    <div className="mx-auto animate-fadeIn pb-20">
      <Card className="overflow-hidden p-0">
        <div className="h-3 bg-slate-100 w-full rounded-full">
          <div
            className="h-full bg-violet-600 transition-all duration-700 rounded-full"
            style={{
              width: legacyScores ? '100%' : `${((currentIdx + 1) / DISC_BLOCKS.length) * 100}%`,
            }}
          />
        </div>

        <div className="p-12 md:p-16">
          <div className="flex justify-between items-center mb-12">
            <h3 className="text-3xl font-black text-slate-900 tracking-tighter italic">
              Diagnostic Comportemental
            </h3>
            <Badge variant="violet">
              {resultPreview || legacyScores
                ? 'Résultats'
                : `Étape ${currentIdx + 1} / ${DISC_BLOCKS.length}`}
            </Badge>
          </div>

          {legacyScores ? (
            <DiscResultSummary percent={legacyScores} />
          ) : resultPreview ? (
            percent && (
              <DiscResultSummary
                percent={percent}
                dominant={resultPreview.dominant}
                secondary={resultPreview.secondary}
                footer={
                  <div className="flex flex-col sm:flex-row gap-4 justify-between items-stretch sm:items-center border-t border-slate-100 pt-10">
                    <Button onClick={() => setResultPreview(null)} variant="ghost" size="sm">
                      ← Revoir mes réponses
                    </Button>
                    <div className="flex gap-3">
                      {onRestart && (
                        <Button onClick={onRestart} variant="outline" size="sm">
                          Recommencer
                        </Button>
                      )}
                      <Button onClick={saveResults} size="lg">
                        Enregistrer mon profil
                      </Button>
                    </div>
                  </div>
                }
              />
            )
          ) : (
            <>
              <p className="text-slate-500 mb-10 font-medium">
                Choisissez la proposition qui vous ressemble{' '}
                <span className="text-violet-600 font-black">LE PLUS</span> et celle qui vous
                ressemble <span className="text-rose-500 font-black">LE MOINS</span>.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {currentBlock.choices.map((choice, i) => {
                  const isMost = selections[currentIdx]?.most === choice.trait
                  const isLeast = selections[currentIdx]?.least === choice.trait

                  return (
                    <div
                      key={i}
                      className={`p-8 rounded-[40px] border-2 transition-all flex flex-col justify-between min-h-56 ${isMost ? 'border-violet-600 bg-violet-50' : isLeast ? 'border-rose-500 bg-rose-50' : 'border-slate-100 bg-slate-50'}`}
                    >
                      <span className="text-lg font-black text-slate-900 leading-tight">
                        {choice.label}
                      </span>

                      <div className="flex gap-4 mt-6">
                        <Button
                          onClick={() => handleSelect(choice.trait, 'most')}
                          className="grow"
                          variant={isMost ? 'primary' : 'outline'}
                          size="md"
                        >
                          C'est moi
                        </Button>
                        <Button
                          onClick={() => handleSelect(choice.trait, 'least')}
                          className="grow"
                          variant={isLeast ? 'danger' : 'outline'}
                          size="md"
                        >
                          Pas du tout
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="mt-16 flex justify-between items-center border-t border-slate-100 pt-10">
                <Button
                  onClick={() => setCurrentIdx(Math.max(0, currentIdx - 1))}
                  variant="ghost"
                  size="sm"
                >
                  ← Précédent
                </Button>
                <Button onClick={next} disabled={!isCurrentStepValid} size="lg">
                  {currentIdx === DISC_BLOCKS.length - 1 ? 'Voir mon profil' : 'Suivant'}
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  )
}

export default DISCTool
