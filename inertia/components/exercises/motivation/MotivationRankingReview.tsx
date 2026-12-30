import React from 'react'
import { motivationDefinition } from '../../../constants/motivations'
import Button from '../../ui/Button'
import Card from '../../ui/Card'
import { DefinitionTooltip } from '../../ui/DefinitionTooltip'

interface MotivationRankingReviewProps {
  ranked: string[]
  /** Duels tous joués mais pas encore validés ; absente pour un résultat terminé. */
  onSubmit?: () => void
}

/** Classement déjà établi, affiché à la réouverture de l'exercice (#217). */
export const MotivationRankingReview: React.FC<MotivationRankingReviewProps> = ({
  ranked,
  onSubmit,
}) => (
  <Card className="mx-auto max-w-4xl animate-fadeIn space-y-6">
    <h3 className="text-title-md text-ink">Votre classement</h3>
    <ol className="grid grid-cols-1 gap-x-8 gap-y-2 md:grid-cols-2">
      {ranked.map((label, idx) => (
        <li key={label} className="flex items-start gap-3">
          <span className="mt-0.5 w-6 shrink-0 text-sm font-semibold tabular-nums text-muted">
            {idx + 1}
          </span>
          <span className="text-sm leading-snug text-ink">
            <DefinitionTooltip label={label} definition={motivationDefinition(label)} />
          </span>
        </li>
      ))}
    </ol>
    {onSubmit && (
      <Button onClick={onSubmit} size="lg" className="w-full">
        Valider mon classement
      </Button>
    )}
  </Card>
)
