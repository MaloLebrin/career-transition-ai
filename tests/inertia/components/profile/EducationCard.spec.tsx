import { describe, expect, test, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { EducationCard } from '~/components/profile/EducationCard'
import type { Education } from '~/types'
import { renderWithUser } from '../../support/render'

const EDUCATION: Education = {
  id: 21,
  degree: 'DCG',
  school: 'INTEC',
  startDate: '2014-09-01',
  endDate: '2017-06-01',
  isCurrent: false,
  description: '',
}

function renderCard(education = EDUCATION) {
  const props = { onUpdate: vi.fn(), onRemove: vi.fn() }
  const utils = renderWithUser(<EducationCard education={education} {...props} />)
  return { ...utils, ...props }
}

describe('EducationCard', () => {
  test('affiche les champs de la formation', () => {
    renderCard()
    expect(screen.getByRole('textbox', { name: 'Diplôme' })).toHaveValue('DCG')
    expect(screen.getByRole('textbox', { name: 'École' })).toHaveValue('INTEC')
    expect(screen.getByLabelText('Formation en cours')).not.toBeChecked()
    expect(screen.getByText('Fin')).toBeInTheDocument()
  })

  test('masque la date de fin d’une formation en cours', () => {
    renderCard({ ...EDUCATION, isCurrent: true })
    expect(screen.queryByText('Fin')).not.toBeInTheDocument()
  })

  test('remonte chaque champ modifié', async () => {
    const { user, onUpdate } = renderCard()
    fireEvent.change(screen.getByRole('textbox', { name: 'École' }), {
      target: { value: 'INTEC Paris' },
    })
    expect(onUpdate).toHaveBeenLastCalledWith('school', 'INTEC Paris')
    await user.click(screen.getByLabelText('Formation en cours'))
    expect(onUpdate).toHaveBeenLastCalledWith('isCurrent', true)
  })

  test('supprime la formation', async () => {
    const { user, onRemove } = renderCard()
    await user.click(screen.getAllByRole('button')[0])
    expect(onRemove).toHaveBeenCalledOnce()
  })
})
