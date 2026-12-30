import { describe, expect, test, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { ExperienceCard } from '~/components/profile/ExperienceCard'
import type { Experience } from '~/types'
import { renderWithUser } from '../../support/render'

const EXPERIENCE: Experience = {
  id: 11,
  title: 'Comptable',
  company: 'Fiducial',
  type: 'CDI',
  startDate: '2018-01-01',
  endDate: '2023-01-01',
  isCurrent: false,
  description: 'Clôtures mensuelles',
}

function renderCard(experience = EXPERIENCE) {
  const props = { onUpdate: vi.fn(), onRemove: vi.fn() }
  const utils = renderWithUser(<ExperienceCard experience={experience} {...props} />)
  return { ...utils, ...props }
}

describe('ExperienceCard', () => {
  test('affiche les champs de l’expérience', () => {
    renderCard()
    expect(screen.getByRole('textbox', { name: 'Intitulé' })).toHaveValue('Comptable')
    expect(screen.getByRole('textbox', { name: 'Entreprise' })).toHaveValue('Fiducial')
    expect(screen.getByRole('combobox', { name: 'Type de poste' })).toHaveValue('CDI')
    expect(screen.getByLabelText('Poste actuel')).not.toBeChecked()
    expect(screen.getByText('Fin')).toBeInTheDocument()
  })

  test('masque la date de fin d’un poste actuel', () => {
    renderCard({ ...EXPERIENCE, isCurrent: true })
    expect(screen.queryByText('Fin')).not.toBeInTheDocument()
  })

  test('remonte chaque champ modifié', async () => {
    const { user, onUpdate } = renderCard()
    fireEvent.change(screen.getByRole('textbox', { name: 'Intitulé' }), {
      target: { value: 'Chef comptable' },
    })
    expect(onUpdate).toHaveBeenLastCalledWith('title', 'Chef comptable')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type de poste' }), 'Freelance')
    expect(onUpdate).toHaveBeenLastCalledWith('type', 'Freelance')
    await user.click(screen.getByLabelText('Poste actuel'))
    expect(onUpdate).toHaveBeenLastCalledWith('isCurrent', true)
    fireEvent.change(screen.getByPlaceholderText('Description des missions...'), {
      target: { value: 'Audit' },
    })
    expect(onUpdate).toHaveBeenLastCalledWith('description', 'Audit')
  })

  test('supprime l’expérience', async () => {
    const { user, onRemove } = renderCard()
    await user.click(screen.getAllByRole('button')[0])
    expect(onRemove).toHaveBeenCalledOnce()
  })

  test('affiche l’erreur sous son champ (#226)', () => {
    const errorFor = (key: string) =>
      key === 'startDate' ? 'Indiquez la date de début.' : undefined
    renderWithUser(
      <ExperienceCard
        experience={{ ...EXPERIENCE, startDate: '' }}
        onUpdate={vi.fn()}
        onRemove={vi.fn()}
        errorFor={errorFor}
      />
    )
    expect(screen.getByRole('textbox', { name: 'Début' })).toHaveAccessibleDescription(
      'Indiquez la date de début.'
    )
    expect(screen.getByRole('textbox', { name: 'Intitulé' })).not.toHaveAttribute(
      'aria-invalid',
      'true'
    )
  })

  // Après un refus d'activation (#214), les lignes reviennent telles qu'en base.
  test.each([
    ['cdd', 'CDD', 5],
    ['interim', 'Intérim', 6],
  ])('type relu en base « %s » : affiché « %s », sans doublon (#226)', (type, label, count) => {
    renderCard({ ...EXPERIENCE, type: type as never })
    expect(screen.getByRole('combobox', { name: 'Type de poste' })).toHaveDisplayValue(label)
    expect(screen.getAllByRole('option')).toHaveLength(count)
  })

  test('type de contrat lu sur le CV hors liste : conservé et affiché (#226)', () => {
    renderCard({ ...EXPERIENCE, type: 'Vacation' })
    expect(screen.getByRole('combobox', { name: 'Type de poste' })).toHaveValue('Vacation')
  })
})
