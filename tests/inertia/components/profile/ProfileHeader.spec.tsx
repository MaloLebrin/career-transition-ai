import { describe, expect, test, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { ProfileHeader } from '~/components/profile/ProfileHeader'
import { renderWithUser } from '../../support/render'

function renderHeader(isExtracting = false) {
  const props = { onBack: vi.fn(), onFileChange: vi.fn(), onSave: vi.fn() }
  const utils = renderWithUser(<ProfileHeader isExtracting={isExtracting} {...props} />)
  return { ...utils, ...props }
}

describe('ProfileHeader', () => {
  test('affiche le titre et les actions', () => {
    renderHeader()
    expect(screen.getByRole('heading', { name: 'Mon Profil Carrière' })).toBeInTheDocument()
    expect(screen.getByText('Mettre à jour par CV')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sauvegarder' })).toBeInTheDocument()
  })

  test('indique l’analyse du CV en cours', () => {
    renderHeader(true)
    expect(screen.getByText('Analyse...')).toBeInTheDocument()
  })

  test('sauvegarde et revient en arrière', async () => {
    const { user, onSave, onBack } = renderHeader()
    await user.click(screen.getByRole('button', { name: 'Sauvegarder' }))
    expect(onSave).toHaveBeenCalledOnce()
    await user.click(screen.getAllByRole('button')[0])
    expect(onBack).toHaveBeenCalledOnce()
  })

  test('transmet le fichier de CV choisi', async () => {
    const { user, container, onFileChange } = renderHeader()
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(input).toHaveAttribute('accept', '.pdf,.jpg,.jpeg,.png')
    await user.upload(input, new File(['cv'], 'cv.pdf', { type: 'application/pdf' }))
    expect(onFileChange).toHaveBeenCalledOnce()
  })

  test('envoi en cours : retour et sauvegarde désactivés (#226)', () => {
    renderWithUser(
      <ProfileHeader
        isExtracting={false}
        isSaving
        onBack={vi.fn()}
        onFileChange={vi.fn()}
        onSave={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Revenir à l’import du CV' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Sauvegarder/ })).toBeDisabled()
  })
})
