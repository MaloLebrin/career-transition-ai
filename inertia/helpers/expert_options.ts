import { ROLE_LABELS } from '#shared/helpers/roles'
import type { PlatformTeamMember } from '#shared/types/expert_request/admin'
import type { SelectFieldOption } from '~/components/ui/SelectField'

/** Options d'un choix d'expert interne : rôle, puis charge et état du compte. */
export function expertOptions(experts: PlatformTeamMember[]): SelectFieldOption<string>[] {
  return experts.map((expert) => ({
    value: String(expert.id),
    label: `${expert.name} — ${ROLE_LABELS[expert.role]}`,
    description: `${expert.assignedCandidatesCount} candidat(s) suivi(s)${
      expert.onboardingCompleted ? '' : ' · compte non activé'
    }`,
  }))
}
