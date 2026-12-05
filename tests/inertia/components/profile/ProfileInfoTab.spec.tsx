import { describe, expect, test, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { ProfileInfoTab } from '~/components/profile/ProfileInfoTab'
import { renderWithUser } from '../../support/render'

const VALUES = {
  name: 'Camille Martin',
  currentRole: 'Comptable',
  targetRole: 'Data analyst',
  summary: 'Passionnée de chiffres',
}

describe('ProfileInfoTab', () => {
  test('affiche l’initiale et les valeurs du profil', () => {
    renderWithUser(<ProfileInfoTab values={VALUES} onChange={vi.fn()} />)
    expect(screen.getByText('C')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nom complet' })).toHaveValue('Camille Martin')
    expect(screen.getByRole('textbox', { name: 'Poste actuel' })).toHaveValue('Comptable')
    expect(screen.getByRole('textbox', { name: 'Cible professionnelle' })).toHaveValue(
      'Data analyst'
    )
    expect(screen.getByPlaceholderText(/Décrivez votre parcours/)).toHaveValue(
      'Passionnée de chiffres'
    )
  })

  test('remonte uniquement le champ modifié', () => {
    const onChange = vi.fn()
    renderWithUser(<ProfileInfoTab values={VALUES} onChange={onChange} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Cible professionnelle' }), {
      target: { value: 'BI analyst' },
    })
    expect(onChange).toHaveBeenLastCalledWith({ targetRole: 'BI analyst' })
    fireEvent.change(screen.getByPlaceholderText(/Décrivez votre parcours/), {
      target: { value: 'Curieuse' },
    })
    expect(onChange).toHaveBeenLastCalledWith({ summary: 'Curieuse' })
  })
})
