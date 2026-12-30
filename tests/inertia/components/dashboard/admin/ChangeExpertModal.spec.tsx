import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { PlatformTeamMember } from '#shared/types/expert_request/admin'
import { ChangeExpertModal } from '~/components/dashboard/admin/ChangeExpertModal'
import {
  formSubmissions,
  resetInertiaMock,
  setInertiaOutcome,
  setPageProps,
} from '../../../support/inertia_mock'
import { renderWithUser } from '../../../support/render'

vi.mock('@inertiajs/react', async () => {
  const { inertiaMock } = await import('../../../support/inertia_mock')
  return inertiaMock()
})

const CANDIDATE = { id: 1, name: 'Camille Durand', expert: { id: 7, name: 'Nadia Experte' } }
const member = (id: number, name: string): PlatformTeamMember => ({
  id,
  name,
  email: `expert${id}@example.test`,
  role: 'expert',
  onboardingCompleted: true,
  disabled: false,
  assignedCandidatesCount: id,
})
const EXPERTS = [member(7, 'Nadia Experte'), member(8, 'Omar Relais'), member(9, 'Lou Appui')]

function setup(experts = EXPERTS) {
  const onClose = vi.fn()
  const { user } = renderWithUser(
    <ChangeExpertModal candidate={CANDIDATE} experts={experts} onClose={onClose} />
  )
  return { onClose, user, dialog: screen.getByRole('dialog', { name: 'Changer d’expert' }) }
}

describe('ChangeExpertModal (#236)', () => {
  beforeEach(() => resetInertiaMock())

  test('propose les autres membres, jamais l’expert actuel', () => {
    const { dialog } = setup()
    expect(
      within(dialog)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual([expect.stringContaining('Omar Relais'), expect.stringContaining('Lou Appui')])
    expect(dialog).toHaveTextContent('8 candidat(s) suivi(s)')
  })

  test('envoie le nouvel expert et celui affiché, puis se ferme', async () => {
    setInertiaOutcome('success')
    const { onClose, user } = setup()
    await user.selectOptions(screen.getByLabelText('Nouvel expert'), '9')
    await user.click(screen.getByRole('button', { name: 'Changer d’expert' }))
    expect(formSubmissions.at(-1)).toMatchObject({
      method: 'put',
      url: '/dashboard/super-admin/b2c/1/expert',
      data: { expertUserId: '9', currentExpertUserId: 7 },
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  test('refusé par le serveur : reste ouverte avec le motif', async () => {
    setPageProps({ flash: { error: 'Cet expert n’est plus disponible.' } })
    setInertiaOutcome('success')
    const { onClose, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Changer d’expert' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Cet expert n’est plus disponible.')
  })

  test('aucun autre membre : rien à envoyer', () => {
    setup([EXPERTS[0]])
    expect(screen.getByText(/Aucun autre membre actif/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Changer d’expert' })).toBeDisabled()
  })
})
