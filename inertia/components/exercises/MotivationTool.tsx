import type {
  ExerciseToolProps,
  MotivationDraft,
  MotivationResult,
} from '#shared/types/exercise/tool'
import React, { useEffect, useMemo, useState } from 'react'
import {
  emptyMotivationMatrix,
  MOTIVATION_COUNT,
  MOTIVATION_DUEL_COUNT,
  motivationDuelNumber,
  motivationScores,
  completeMotivationMatrix,
  motivationResumeState,
} from '#shared/helpers/exercise/motivation_resume'
import { MOTIVATIONS } from '../../constants/motivations'
import { EXERCISE_DRAFT_ORIGINS } from '#shared/constants/exercises'
import { useExerciseDraft } from '../../hooks/use_exercise_draft'
import { useExerciseTimer } from '../../hooks/use_exercise_timer'
import Button from '../ui/Button'
import Card from '../ui/Card'
import { MotivationRankingReview } from './motivation/MotivationRankingReview'

type Props = ExerciseToolProps<MotivationResult, MotivationDraft>

const LABELS = MOTIVATIONS.map((m) => m.label)

const MotivationTool: React.FC<Props> = ({ onSave, onSaveDraft, initialDraftPromise }) => {
  const [isStarted, setIsStarted] = useState(false)
  const [currentI, setCurrentI] = useState(0)
  const [currentJ, setCurrentJ] = useState(1)
  const timer = useExerciseTimer({ autoStart: false })
  /** Classement déjà établi : relu tel quel, sans rejouer les duels (#217). */
  const [ranking, setRanking] = useState<{ ranked: string[]; canSubmit: boolean } | null>(null)
  const [matrix, setMatrix] = useState<(number | null)[][]>(emptyMotivationMatrix)

  const currentDuelNumber = motivationDuelNumber(currentI, currentJ)
  const progressPercent = Math.round((currentDuelNumber / MOTIVATION_DUEL_COUNT) * 100)

  const encouragementMessage = useMemo(() => {
    if (progressPercent === 0) return "C'est parti !"
    if (progressPercent < 25) return 'Excellent début, continuez !'
    if (progressPercent < 50) return 'Vous y êtes presque à la moitié !'
    if (progressPercent < 75) return "Belle persévérance, votre profil s'affine."
    if (progressPercent < 90) return 'Dernière ligne droite !'
    return 'Encore quelques duels...'
  }, [progressPercent])

  const draft = useExerciseDraft<MotivationDraft>({ matrix, currentI, currentJ }, onSaveDraft, {
    initialDraftPromise,
    // Rien n'est enregistré avant le premier duel.
    enabled: isStarted,
    navigationKeys: ['currentI', 'currentJ'],
    onHydrate: (data, origin) => {
      const completed = origin === EXERCISE_DRAFT_ORIGINS.COMPLETED
      const played = completeMotivationMatrix(data?.matrix)
      const savedRanking = (data as Partial<MotivationResult> | null)?.ranked
      if (played) {
        setMatrix(played)
        setRanking({ ranked: motivationScores(played, LABELS).ranked, canSubmit: !completed })
        return
      }
      if (completed && savedRanking?.length) {
        setRanking({ ranked: savedRanking, canSubmit: false })
        return
      }
      // Brouillon en cours : reprise au prochain duel. Données absentes ou invalides :
      // écran d'accueil, l'exercice part d'une matrice vide.
      const resume = motivationResumeState(data)
      if (!resume) return
      setMatrix(resume.matrix)
      setCurrentI(resume.currentI)
      setCurrentJ(resume.currentJ)
      setIsStarted(true)
      timer.restart()
    },
  })

  const handleStart = () => {
    setIsStarted(true)
    timer.restart()
  }

  const handleDecision = (winnerIdx: number) => {
    const newMatrix = [...matrix]
    newMatrix[currentI][currentJ] = winnerIdx
    setMatrix(newMatrix)

    if (currentJ < MOTIVATION_COUNT - 1) {
      setCurrentJ(currentJ + 1)
    } else if (currentI < MOTIVATION_COUNT - 2) {
      setCurrentI(currentI + 1)
      setCurrentJ(currentI + 2)
    } else {
      calculateAndSave(newMatrix)
    }
  }

  const calculateAndSave = (finalMatrix: (number | null)[][]) => {
    const duration = timer.elapsedSeconds()
    const { ranked, scores } = motivationScores(finalMatrix, LABELS)
    void draft.submit(() => onSave({ ranked, scores, matrix: finalMatrix }, duration))
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isStarted) return
      if (e.key === 'ArrowLeft') handleDecision(currentI)
      if (e.key === 'ArrowRight') handleDecision(currentJ)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isStarted, currentI, currentJ])

  if (ranking) {
    return (
      <MotivationRankingReview
        ranked={ranking.ranked}
        onSubmit={ranking.canSubmit ? () => calculateAndSave(matrix) : undefined}
      />
    )
  }

  if (!isStarted) {
    return (
      <Card className="max-w-2xl mx-auto text-center animate-fadeIn p-16">
        <div className="w-20 h-20 bg-brand-sage/10 rounded-[32px] flex items-center justify-center text-brand-sage mx-auto mb-8 shadow-inner">
          <svg
            className="w-10 h-10 stroke-[1.5]"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
            />
          </svg>
        </div>
        <h3 className="text-4xl font-bold text-brand-navy mb-4 tracking-tighter">
          Matrice des Motivations
        </h3>
        <p className="text-brand-navy/60 mb-10 leading-relaxed font-medium">
          Comparez les {MOTIVATION_COUNT} leviers d'engagement un par un. Cette méthode élimine les
          biais et révèle vos priorités réelles.
        </p>
        <Button onClick={handleStart} className="w-full" size="lg" variant="emphasis">
          Commencer l'analyse
        </Button>
      </Card>
    )
  }

  return (
    <div className="mx-auto animate-fadeIn grid grid-cols-1 lg:grid-cols-4 gap-8">
      <div className="lg:col-span-1 space-y-6">
        <Card className="p-8 text-center sticky top-24">
          <div className="text-4xl font-bold text-brand-sage mb-1">{progressPercent}%</div>
          <div className="text-[10px] font-bold text-brand-navy/40 uppercase tracking-widest mb-6">
            Progression
          </div>

          <div className="h-1 bg-brand-navy/5 w-full rounded-full overflow-hidden mb-6">
            <div
              className="h-full bg-brand-sage transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            ></div>
          </div>

          <p className="text-xs font-bold text-brand-navy/40 italic animate-pulse">
            "{encouragementMessage}"
          </p>
        </Card>

        <div className="hidden lg:block bg-brand-navy p-6 rounded-[32px] text-white/50 text-center">
          <div className="flex justify-center space-x-2 mb-3">
            <div className="w-8 h-8 rounded-lg border border-white/20 flex items-center justify-center text-[10px] font-bold">
              ←
            </div>
            <div className="w-8 h-8 rounded-lg border border-white/20 flex items-center justify-center text-[10px] font-bold">
              →
            </div>
          </div>
          <p className="text-[9px] font-bold uppercase tracking-widest">
            Utilisez les flèches du clavier pour aller plus vite !
          </p>
        </div>
      </div>

      <div className="lg:col-span-3">
        <Card className="p-12 text-center flex flex-col justify-center min-h-[550px] relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1.5 bg-brand-sage/10">
            <div
              className="h-full bg-brand-sage transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            ></div>
          </div>

          <h3 className="text-2xl font-bold text-brand-navy mb-16 italic tracking-tight">
            Lequel est le plus important pour vous ?
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <button
              onClick={() => handleDecision(currentI)}
              className="group p-10 bg-white border border-brand-navy/5 hover:border-brand-sage hover:bg-brand-sage/5 rounded-[40px] text-2xl font-bold text-brand-navy transition-all hover:scale-[1.02] active:scale-95 shadow-sm hover:shadow-xl cursor-pointer disabled:cursor-not-allowed"
            >
              <div className="text-[10px] font-bold text-brand-navy/20 uppercase tracking-widest mb-4 opacity-0 group-hover:opacity-100 transition-opacity">
                Option A
              </div>
              <span className="block">{MOTIVATIONS[currentI].label}</span>
              <span className="mt-3 block text-base font-normal leading-snug text-muted">
                {MOTIVATIONS[currentI].definition}
              </span>
            </button>
            <button
              onClick={() => handleDecision(currentJ)}
              className="group p-10 bg-white border border-brand-navy/5 hover:border-brand-sage hover:bg-brand-sage/5 rounded-[40px] text-2xl font-bold text-brand-navy transition-all hover:scale-[1.02] active:scale-95 shadow-sm hover:shadow-xl cursor-pointer disabled:cursor-not-allowed"
            >
              <div className="text-[10px] font-bold text-brand-navy/20 uppercase tracking-widest mb-4 opacity-0 group-hover:opacity-100 transition-opacity">
                Option B
              </div>
              <span className="block">{MOTIVATIONS[currentJ].label}</span>
              <span className="mt-3 block text-base font-normal leading-snug text-muted">
                {MOTIVATIONS[currentJ].definition}
              </span>
            </button>
          </div>

          <div className="mt-16 text-brand-navy/80 text-[10px] font-bold uppercase tracking-[0.5em]">
            <p>
              Duel {currentDuelNumber} / {MOTIVATION_DUEL_COUNT}
            </p>
          </div>
          <div className="mt-4">
            <p className="text-brand-navy text-[10px] font-bold">
              Vous pouvez utiliser les flèches du clavier pour aller plus vite !
            </p>
          </div>
        </Card>
      </div>
    </div>
  )
}

export default MotivationTool
