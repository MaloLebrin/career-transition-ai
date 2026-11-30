import { describe, test, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AddEmployeeModal } from '../../../inertia/components/modals/AddEmployeeModal'

const mockPost = vi.fn()
const mockReset = vi.fn()
const mockSetData = vi.fn()

vi.mock('@inertiajs/react', () => ({
  useForm: () => ({
    data: {
      name: '',
      email: '',
      currentRole: '',
      targetRole: '',
      summary: '',
    },
    setData: mockSetData,
    post: mockPost,
    processing: false,
    errors: {},
    reset: mockReset,
  }),
}))

describe('AddEmployeeModal', () => {
  test('boîte de dialogue nommée, décrite, fermée par le bouton « Fermer » ou Échap', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<AddEmployeeModal onClose={onClose} />)

    const dialog = screen.getByRole('dialog', { name: 'Inviter un talent' })
    expect(dialog).toHaveAccessibleDescription(
      "L'invitation sera envoyée par e-mail pour qu'il complète son profil."
    )
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Nom complet/ })).toHaveFocus())

    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  test('submits form, then reset and onClose are called on success', () => {
    const onClose = vi.fn()
    render(<AddEmployeeModal onClose={onClose} />)

    const submitButton = screen.getByRole('button', { name: /Envoyer l'invitation/i })
    const form = submitButton.closest('form') as HTMLFormElement
    expect(form).toBeTruthy()
    fireEvent.submit(form)

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockPost).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees',
      expect.objectContaining({
        onSuccess: expect.any(Function),
      })
    )

    const options = mockPost.mock.calls[0][1] as { onSuccess?: () => void }
    options.onSuccess?.()
    expect(mockReset).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledOnce()
  })
})
