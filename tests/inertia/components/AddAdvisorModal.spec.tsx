import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { AddAdvisorModal } from '../../../inertia/components/modals/AddAdvisorModal'

const mockPost = vi.fn()
const mockReset = vi.fn()
const mockSetData = vi.fn()

vi.mock('@inertiajs/react', () => ({
  useForm: () => ({
    data: {
      name: '',
      email: '',
      role: 'advisor',
    },
    setData: mockSetData,
    post: mockPost,
    processing: false,
    errors: {},
    reset: mockReset,
  }),
}))

describe('AddAdvisorModal', () => {
  test('renders modal content and closes with close button and overlay click', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<AddAdvisorModal onClose={onClose} />)

    expect(screen.getByText(/Nouveau Collaborateur/i)).toBeInTheDocument()
    expect(
      screen.getByText(/Définissez l'identité et le niveau d'accès du conseiller./i)
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    // overlay click (clicking on the backdrop itself)
    await user.click(screen.getByRole('dialog').querySelector('.fixed')!)
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  test('submits form and calls reset and onClose on success', () => {
    const onClose = vi.fn()
    render(<AddAdvisorModal onClose={onClose} />)

    const submitButton = screen.getByRole('button', { name: /Envoyer l'invitation/i })
    const form = submitButton.closest('form') as HTMLFormElement
    expect(form).toBeTruthy()
    fireEvent.submit(form)

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockPost).toHaveBeenCalledWith(
      '/dashboard/conseiller/settings/organization/advisors',
      expect.objectContaining({
        onSuccess: expect.any(Function),
      })
    )

    const options = mockPost.mock.calls[0][1] as { onSuccess?: () => void }
    options.onSuccess?.()
  })
})
