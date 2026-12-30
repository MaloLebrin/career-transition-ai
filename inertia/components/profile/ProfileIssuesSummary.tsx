import type { Ref } from 'react'
import type { ProfileIssue } from '../../helpers/profile_issues'
import { RefusalAlert } from '../ui/RefusalAlert'

interface ProfileIssuesSummaryProps {
  issues: ProfileIssue[]
  /** Refus du serveur sans champ (plafond du cabinet, compte sans fiche…). */
  refusal: string | null
  onSelect: (issue: ProfileIssue) => void
  ref?: Ref<HTMLDivElement>
}

function issueText({ context, message }: ProfileIssue): string {
  return context ? `${context} : ${message}` : message
}

/**
 * Récapitulatif des champs à corriger avant d'enregistrer le profil (#226),
 * tous onglets confondus. Reçoit le focus après un envoi refusé ; chaque ligne
 * mène à son champ.
 */
export function ProfileIssuesSummary({
  issues,
  refusal,
  onSelect,
  ref,
}: ProfileIssuesSummaryProps) {
  const title =
    issues.length === 1
      ? 'Un champ est à corriger avant d’enregistrer'
      : `${issues.length} champs sont à corriger avant d’enregistrer`

  return (
    <div ref={ref} tabIndex={-1} className="scroll-mt-32 space-y-4 outline-none">
      <RefusalAlert message={refusal} />
      {issues.length > 0 && (
        <section
          role="alert"
          aria-labelledby="profile-issues-title"
          className="rounded-xl border border-danger/20 bg-danger-soft p-4 text-sm text-danger"
        >
          <h2 id="profile-issues-title" className="font-bold">
            {title}
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {issues.map((issue) => (
              <li key={issue.key}>
                {issue.tab ? (
                  <button
                    type="button"
                    onClick={() => onSelect(issue)}
                    className="cursor-pointer text-left align-top underline underline-offset-2"
                  >
                    {issueText(issue)}
                  </button>
                ) : (
                  issueText(issue)
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
