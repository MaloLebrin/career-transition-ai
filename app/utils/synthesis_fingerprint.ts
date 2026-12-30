import { mapEmployeeForCandidate } from '#mappers/employee_mapper'
import type Employee from '#models/employee'
import type { SynthesisExpertTexts } from '#shared/types/employee_synthesis/candidate_view'
import { createHash } from 'node:crypto'

const byId = (a: { id: number }, b: { id: number }) => a.id - b.id

/**
 * Empreinte de ce que le PDF de synthèse affiche (#222) : profil, résultats
 * retenus et leur analyse, textes de l'expert visibles par le candidat. Deux
 * empreintes différentes = un PDF à régénérer.
 *
 * Les notes internes et les dates de partage n'en font pas partie : les changer
 * ne rend pas un PDF périmé. Les listes sont triées, l'ordre des lignes rendu
 * par PostgreSQL n'étant pas garanti. Relations `skills`, `experiences`,
 * `educations` et `exerciseResults` préchargées.
 */
export function synthesisContentFingerprint(
  employee: Employee,
  texts: SynthesisExpertTexts,
  shownResultIds: number[]
): string {
  const profile = mapEmployeeForCandidate(employee)
  const shown = new Set(shownResultIds)
  const content = {
    name: profile.name,
    email: profile.email,
    currentRole: profile.currentRole,
    targetRole: profile.targetRole ?? null,
    summary: profile.summary ?? null,
    experiences: profile.experiences.toSorted(byId),
    educations: profile.educations.toSorted(byId),
    skills: profile.skills.map(({ name, level }) => `${name}\n${level}`).toSorted(),
    // Lu sur le modèle : le DTO remplace une date absente par l'heure courante.
    results: employee.exerciseResults
      .filter(({ id }) => shown.has(id))
      .toSorted(byId)
      .map(({ id, type, date, duration, data, qualitativeAnalysis }) => ({
        id,
        type,
        date: date?.toISODate() ?? null,
        duration: duration ?? null,
        data,
        qualitativeAnalysis: qualitativeAnalysis ?? null,
      })),
    expertComments: texts.expertCommentsShared?.trim() || null,
    executiveSummary: texts.executiveSummaryOverride?.trim() || null,
  }
  return createHash('sha256').update(JSON.stringify(content)).digest('hex')
}
