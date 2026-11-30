import { describe, expect, test, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { ProfileTabs } from '~/components/profile/ProfileTabs'
import { renderWithUser } from '../../support/render'

describe('ProfileTabs', () => {
  test('affiche les trois onglets et marque l’onglet actif', () => {
    renderWithUser(<ProfileTabs activeTab="exp" onChange={vi.fn()} />)
    const tabs = screen.getAllByRole('button').map((b) => b.textContent)
    expect(tabs).toEqual(['Infos Générales', 'Expériences & Études', 'Compétences'])
    expect(screen.getByRole('button', { name: 'Expériences & Études' })).toHaveClass('bg-slate-900')
    expect(screen.getByRole('button', { name: 'Compétences' })).not.toHaveClass('bg-slate-900')
  })

  test('remonte l’onglet choisi', async () => {
    const onChange = vi.fn()
    const { user } = renderWithUser(<ProfileTabs activeTab="info" onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Compétences' }))
    expect(onChange).toHaveBeenCalledWith('skills')
  })
})
