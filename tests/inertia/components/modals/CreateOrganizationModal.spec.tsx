import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { CreateOrganizationModal } from '../../../../inertia/components/modals/CreateOrganizationModal'

const mockPost = vi.fn()
const mockReset = vi.fn()
const emptyData = { name: '', slug: '', ownerName: '', ownerEmail: '' }
let mockData = emptyData
let mockProcessing = false
let mockErrors: Partial<typeof emptyData> = {}

vi.mock('@inertiajs/react', () => ({
  useForm: () => ({
    data: mockData,
    setData: vi.fn(),
    post: mockPost,
    processing: mockProcessing,
    errors: mockErrors,
    reset: mockReset,
    transform: vi.fn(),
  }),
}))

describe('CreateOrganizationModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockData = emptyData
    mockErrors = {}
    mockProcessing = false
  })

  test('fermée : rien n’est affiché', () => {
    render(<CreateOrganizationModal isOpen={false} onClose={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('se ferme par le bouton nommé « Fermer », « Annuler » et Échap (#272)', () => {
    const onClose = vi.fn()
    render(<CreateOrganizationModal isOpen onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'Nouvelle organisation' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  test('ne se ferme pas pendant l’envoi (#272)', () => {
    mockProcessing = true
    const onClose = vi.fn()
    render(<CreateOrganizationModal isOpen onClose={onClose} />)

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeDisabled()
    expect(onClose).not.toHaveBeenCalled()
  })

  const submit = () => {
    fireEvent.submit(screen.getByRole('dialog').querySelector('form') as HTMLFormElement)
    const [url, options] = mockPost.mock.calls[0]
    expect(url).toBe('/dashboard/super-admin/organizations')
    return options as { onSuccess: (page: unknown) => void }
  }

  test('acceptée : la saisie est vidée et la fenêtre fermée', () => {
    const onClose = vi.fn()
    render(<CreateOrganizationModal isOpen onClose={onClose} />)

    act(() => submit().onSuccess({ props: { flash: {} } }))

    expect(mockReset).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  test('refus sans champ : motif affiché, fenêtre ouverte et saisie gardée (#272)', () => {
    const onClose = vi.fn()
    render(<CreateOrganizationModal isOpen onClose={onClose} />)

    act(() => submit().onSuccess({ props: { flash: { error: 'Création refusée.' } } }))

    expect(screen.getByText('Création refusée.')).toBeInTheDocument()
    expect(mockReset).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  test('nom ou slug déjà pris : erreur sous le champ, saisie conservée, modale ouverte (#223)', () => {
    mockData = { ...emptyData, name: 'Cabinet Pris', slug: 'slug-pris' }
    mockErrors = { name: 'Nom déjà utilisé.', slug: 'Slug déjà utilisé.' }
    render(<CreateOrganizationModal isOpen onClose={vi.fn()} />)

    expect(screen.getByText('Nom déjà utilisé.')).toBeInTheDocument()
    expect(screen.getByText('Slug déjà utilisé.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Nom du cabinet/ })).toHaveValue('Cabinet Pris')
    expect(screen.getByRole('textbox', { name: /Slug/ })).toHaveValue('slug-pris')
  })
})
