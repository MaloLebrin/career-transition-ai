import { formatDateTimeFR } from '#shared/helpers/date'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { B2cSupportPlan } from '~/components/dashboard/b2c/B2cSupportPlan'
import type { EmployeeData } from '~/types/employee'
import { planStep, unpaidAccess } from '../advisor/employees/detail/fixtures'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../support/inertia_mock')
  return inertiaMock()
})

const step = (overrides: Parameters<typeof planStep>[0]) =>
  planStep(overrides) as unknown as EmployeeData['plan'][number]

const props = { exerciseAccess: unpaidAccess, completedSlugs: ['motivation'] }

describe('B2cSupportPlan (#218)', () => {
  test('sans étape : rien', () => {
    const { container } = render(<B2cSupportPlan plan={[]} {...props} />)
    expect(container).toBeEmptyDOMElement()
  })

  test('étape ouverte : page de l’étape, exercice gratuit ouvert, exercice du forfait fermé', () => {
    render(
      <B2cSupportPlan
        plan={[step({ id: 4, associatedExercises: ['MOTIVATION', 'DISC'] as never })]}
        {...props}
      />
    )
    expect(screen.getByRole('link', { name: 'Voir le RDV 1' })).toHaveAttribute(
      'href',
      '/dashboard/candidat/steps/4'
    )
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(hrefs).toContain('/dashboard/candidat/exercises/motivation')
    expect(hrefs).toContain('/dashboard/candidat/exercises/motivation/result')
    expect(hrefs).not.toContain('/dashboard/candidat/exercises/disc')
    expect(screen.getByText('Terminé')).toBeInTheDocument()
    expect(screen.getByText('Inclus dans le forfait')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voir le forfait' })).toHaveAttribute(
      'href',
      '/dashboard/candidat/offre'
    )
  })

  test('paiement fermé : pas de lien vers le forfait ; forfait réglé : exercice ouvert', () => {
    const plan = [step({ associatedExercises: ['DISC'] as never })]
    const { rerender } = render(
      <B2cSupportPlan
        plan={plan}
        {...props}
        exerciseAccess={{ ...unpaidAccess, paymentsEnabled: false }}
      />
    )
    expect(screen.queryByRole('link', { name: 'Voir le forfait' })).not.toBeInTheDocument()

    rerender(
      <B2cSupportPlan
        plan={plan}
        {...props}
        exerciseAccess={{ ...unpaidAccess, hasPaidAccess: true }}
      />
    )
    expect(screen.getByRole('link', { name: 'Diagnostic DISC' })).toBeInTheDocument()
    expect(screen.queryByText('Inclus dans le forfait')).not.toBeInTheDocument()
  })

  test('étape verrouillée : date, lieu et consignes visibles, exercice gratuit ouvert, page fermée', () => {
    const scheduledAt = '2030-01-29T13:30:00.000Z'
    render(
      <B2cSupportPlan
        plan={[
          step({
            isLocked: true,
            sortOrder: 1,
            scheduledAt,
            locationOrLink: 'Visio',
            instructions: 'Relisez vos valeurs',
            associatedExercises: ['VALUES'] as never,
          }),
        ]}
        {...props}
      />
    )
    const item = within(screen.getByRole('list', { name: 'Étapes de votre feuille de route' }))
    expect(item.getByRole('heading', { name: 'RDV 2' })).toBeInTheDocument()
    expect(item.getByText('Pas encore ouverte')).toBeInTheDocument()
    expect(item.getByText(formatDateTimeFR(scheduledAt))).toBeInTheDocument()
    expect(item.getByText('Visio')).toBeInTheDocument()
    expect(item.getByText('Relisez vos valeurs')).toBeInTheDocument()
    expect(item.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/dashboard/candidat/exercises/values',
    ])
  })
})
