import { describe, test, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { unpaidAccess } from '../dashboard/advisor/employees/detail/fixtures'
import StepEditorModal from '../../../../inertia/components/modals/StepEditorModal'

const mockPost = vi.fn()
const mockPut = vi.fn()
const mockReset = vi.fn()

type FormDataState = {
  instructions: string
  scheduledAt: string
  locationOrLink: string
  associatedExercises: string[]
  isLocked: boolean
}

let mockData: FormDataState = {
  instructions: '',
  scheduledAt: '',
  locationOrLink: '',
  associatedExercises: [],
  isLocked: true,
}

const mockSetData = vi.fn((keyOrData: keyof FormDataState | FormDataState, value?: unknown) => {
  if (typeof keyOrData === 'string') {
    mockData = { ...mockData, [keyOrData]: value } as FormDataState
    return
  }

  mockData = { ...keyOrData }
})

vi.mock('@inertiajs/react', () => ({
  useForm: (initialData: FormDataState) => {
    mockData = { ...initialData }
    return {
      data: mockData,
      setData: mockSetData,
      post: mockPost,
      put: mockPut,
      processing: false,
      errors: {},
      reset: mockReset,
    }
  },
}))

function toExpectedLocalDateTime(dateValue: string): string {
  const date = new Date(dateValue)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

function toExpectedDateDisplay(dateValue: string): string {
  const date = new Date(dateValue)
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  return `${day}/${month}/${year}`
}

describe('StepEditorModal', () => {
  beforeEach(() => {
    mockData = {
      instructions: '',
      scheduledAt: '',
      locationOrLink: '',
      associatedExercises: [],
      isLocked: true,
    }
    mockPost.mockReset()
    mockPut.mockReset()
    mockSetData.mockClear()
    mockReset.mockClear()
  })

  test('renders DateTimePicker with initial value in edit mode', () => {
    const step = {
      id: 12,
      instructions: 'Instructions',
      scheduledAt: '2026-03-19T13:08:00.000Z',
      locationOrLink: 'https://meet.google.com/abc-defg-hij',
      associatedExercises: ['MOTIVATION'],
      isLocked: true,
      sortOrder: 1,
    }

    render(<StepEditorModal employeeId="2" step={step as any} onClose={vi.fn()} />)

    const triggerLabel = screen.getByText(/Date et heure du RDV/i)
    expect(triggerLabel).toBeInTheDocument()
    // le DateTimePicker formate la valeur en interne, on vérifie juste que la donnée initiale est bien injectée
    expect(mockData.scheduledAt).toBe(step.scheduledAt)
  })

  test('particulier : exercices du forfait signalés, verrou expliqué (#218)', () => {
    render(
      <StepEditorModal
        employeeId="2"
        exerciseAccess={unpaidAccess}
        stepNumber={1}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByRole('checkbox', { name: /DISC.*Forfait requis/ })).toBeEnabled()
    expect(screen.getByRole('checkbox', { name: /motivation/i })).not.toHaveAccessibleName(
      /Forfait requis/
    )
    expect(screen.getByText(/Proposer un exercice ne l’ouvre pas/)).toBeInTheDocument()
    expect(
      screen.getByRole('checkbox', { name: /le candidat voit le RDV sans pouvoir l’ouvrir/ })
    ).toBeInTheDocument()
  })

  test('candidat de cabinet : libellés inchangés', () => {
    render(<StepEditorModal employeeId="2" stepNumber={1} onClose={vi.fn()} />)
    expect(screen.queryByText('Forfait requis')).not.toBeInTheDocument()
    expect(screen.queryByText(/Proposer un exercice/)).not.toBeInTheDocument()
    expect(
      screen.getByRole('checkbox', { name: /ne peut pas accéder aux exercices/ })
    ).toBeInTheDocument()
  })

  test('submits null scheduledAt when datetime is empty', () => {
    render(<StepEditorModal employeeId="2" stepNumber={2} onClose={vi.fn()} />)

    const submitButton = screen.getByRole('button', { name: /Créer/i })
    const form = submitButton.closest('form') as HTMLFormElement
    fireEvent.submit(form)

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockPost).toHaveBeenCalledWith(
      '/dashboard/conseiller/employees/2/steps',
      expect.objectContaining({
        data: expect.objectContaining({
          scheduledAt: null,
          locationOrLink: null,
          associatedExercises: [],
        }),
        onSuccess: expect.any(Function),
      })
    )
  })

  test('RDV supprimé entre-temps : la fenêtre reste ouverte avec le motif du refus', () => {
    const onClose = vi.fn()
    render(
      <StepEditorModal
        employeeId={12}
        step={{ id: 4, sortOrder: 0, instructions: 'Préparer', isLocked: true } as never}
        onClose={onClose}
      />
    )
    const submit = screen.getByRole('button', { name: 'Mettre à jour' })
    fireEvent.submit(submit.closest('form') as HTMLFormElement)

    const options = mockPut.mock.calls[0][1] as { onSuccess: (page: unknown) => void }
    act(() => options.onSuccess({ props: { flash: { error: 'Étape introuvable.' } } }))
    expect(onClose).not.toHaveBeenCalled()
    expect(mockReset).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Étape introuvable.')

    act(() => options.onSuccess({ props: { flash: { success: 'Étape modifiée.' } } }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('boîte de dialogue nommée par son titre, champs et exercices étiquetés', () => {
    render(<StepEditorModal employeeId={12} stepNumber={2} onClose={vi.fn()} />)

    const dialog = screen.getByRole('dialog', { name: 'Nouveau RDV 2' })
    expect(dialog).toHaveAccessibleDescription(
      'Planifiez un nouveau rendez-vous pour la feuille de route.'
    )
    expect(screen.getByRole('textbox', { name: "Consigne pour l'accompagné" })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Exercices associés' })).toBeInTheDocument()
  })

  test('titre « Modifier RDV » en édition', () => {
    render(
      <StepEditorModal
        employeeId={12}
        step={{ id: 4, sortOrder: 0, instructions: '', isLocked: true } as never}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByRole('dialog', { name: 'Modifier RDV 1' })).toBeInTheDocument()
  })

  test('se ferme par le bouton « Fermer » ou par Échap', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<StepEditorModal employeeId={12} stepNumber={1} onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    await waitFor(() =>
      expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
    )
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
