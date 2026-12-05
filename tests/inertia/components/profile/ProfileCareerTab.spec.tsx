import { describe, expect, test, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import { ProfileCareerTab } from '~/components/profile/ProfileCareerTab'
import type { Education, Experience } from '~/types'
import { renderWithUser } from '../../support/render'

const EXPERIENCES: Experience[] = [
  {
    id: 11,
    title: 'Comptable',
    company: 'Fiducial',
    type: 'CDI',
    startDate: '',
    isCurrent: true,
    description: '',
  },
]
const EDUCATIONS: Education[] = [
  { id: 21, degree: 'DCG', school: 'INTEC', startDate: '', isCurrent: false, description: '' },
]

function renderTab() {
  const props = { onAdd: vi.fn(), onUpdate: vi.fn(), onRemove: vi.fn() }
  const utils = renderWithUser(
    <ProfileCareerTab experiences={EXPERIENCES} educations={EDUCATIONS} {...props} />
  )
  const section = (name: string) =>
    screen.getByRole('heading', { name }).closest('section') as HTMLElement
  return { ...utils, ...props, section }
}

describe('ProfileCareerTab', () => {
  test('affiche les expériences puis les formations', () => {
    const { section } = renderTab()
    expect(within(section('Parcours Pro')).getByDisplayValue('Comptable')).toBeInTheDocument()
    expect(within(section('Éducation')).getByDisplayValue('DCG')).toBeInTheDocument()
  })

  test('ajoute un élément dans la bonne section', async () => {
    const { user, onAdd, section } = renderTab()
    await user.click(within(section('Parcours Pro')).getAllByRole('button')[0])
    expect(onAdd).toHaveBeenLastCalledWith('experiences')
    await user.click(within(section('Éducation')).getAllByRole('button')[0])
    expect(onAdd).toHaveBeenLastCalledWith('educations')
  })

  test('remonte les modifications et suppressions avec le type et l’id', async () => {
    const { user, onUpdate, onRemove, section } = renderTab()
    fireEvent.change(screen.getByRole('textbox', { name: 'Diplôme' }), {
      target: { value: 'DSCG' },
    })
    expect(onUpdate).toHaveBeenCalledWith('educations', 21, 'degree', 'DSCG')
    // Bouton 0 : ajout ; bouton 1 : suppression de la carte.
    await user.click(within(section('Parcours Pro')).getAllByRole('button')[1])
    expect(onRemove).toHaveBeenCalledWith('experiences', 11)
  })
})
