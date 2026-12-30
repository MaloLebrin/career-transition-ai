import { useEffect, useMemo, useRef, useState } from 'react'
import type { ProfileTab } from '../components/profile/ProfileTabs'
import {
  mergeProfileIssues,
  profileFieldId,
  profileIssues,
  type ProfileIssue,
  type ProfileValues,
  serverProfileIssues,
} from '../helpers/profile_issues'

interface ProfileReviewOptions {
  values: ProfileValues
  /** Erreurs de validation du dernier envoi, clés du serveur (`experiences.0.startDate`). */
  errors: Record<string, string>
  /** Refus sans champ du dernier envoi. */
  refusal: string | null
  /** Contrôler dès l'ouverture : profil pré-rempli par un CV, à relire. */
  checkOnOpen: boolean
}

/**
 * Relecture du profil avant et après l'envoi (#226) : liste des champs à corriger,
 * onglet affiché et focus. Un envoi refusé, par le navigateur ou par le serveur,
 * amène sur le récapitulatif (`summaryRef`) et ouvre l'onglet du premier champ fautif.
 */
export function useProfileReview({ values, errors, refusal, checkOnOpen }: ProfileReviewOptions) {
  const [activeTab, setActiveTab] = useState<ProfileTab>('info')
  const [isChecked, setIsChecked] = useState(checkOnOpen)
  const [submitted, setSubmitted] = useState<ProfileValues | null>(null)
  const [focusRequest, setFocusRequest] = useState<{ fieldId: string | null } | null>(null)
  const summaryRef = useRef<HTMLDivElement>(null)

  const issues = useMemo(
    () =>
      mergeProfileIssues(
        isChecked ? profileIssues(values) : [],
        serverProfileIssues(errors, submitted, values)
      ),
    [isChecked, values, errors, submitted]
  )
  const messages = useMemo(
    () => new Map(issues.map((issue) => [issue.key, issue.message])),
    [issues]
  )

  /** Ouvre l'onglet du premier champ fautif et place le focus sur le récapitulatif. */
  const showIssues = (found: ProfileIssue[]) => {
    const tab = found.find((issue) => issue.tab)?.tab
    if (tab) setActiveTab(tab)
    setFocusRequest({ fieldId: null })
  }

  /** Contrôle la saisie avant l'envoi ; `false` si elle est à corriger. */
  const checkBeforeSubmit = (): boolean => {
    const found = profileIssues(values)
    setIsChecked(true)
    if (found.length > 0) {
      showIssues(found)
      return false
    }
    setSubmitted(values)
    return true
  }

  const goToIssue = (issue: ProfileIssue) => {
    if (!issue.tab) return
    setActiveTab(issue.tab)
    setFocusRequest({ fieldId: profileFieldId(issue.key) })
  }

  // Réponse du serveur : une nouvelle référence d'`errors` ou un nouveau refus.
  const [answered, setAnswered] = useState({ errors, refusal })
  if (answered.errors !== errors || answered.refusal !== refusal) {
    setAnswered({ errors, refusal })
    const isRejected = answered.errors !== errors && Object.keys(errors).length > 0
    const isRefused = answered.refusal !== refusal && refusal !== null
    if (isRejected || isRefused) showIssues(issues)
  }

  // Après le rendu : l'onglet du champ visé est alors affiché.
  useEffect(() => {
    if (!focusRequest) return
    const field = focusRequest.fieldId ? document.getElementById(focusRequest.fieldId) : null
    const target = field ?? summaryRef.current
    target?.focus()
    target?.scrollIntoView?.({ block: 'center' })
  }, [focusRequest])

  return {
    activeTab,
    setActiveTab,
    issues,
    summaryRef,
    errorFor: (key: string) => messages.get(key),
    startReview: () => setIsChecked(true),
    checkBeforeSubmit,
    goToIssue,
  }
}
