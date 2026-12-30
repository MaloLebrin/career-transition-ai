import { router } from '@inertiajs/react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { OrganizationEditForm } from '../../../../../inertia/components/dashboard/admin/OrganizationEditForm'
import { SUPER_ADMIN_PATHS } from '#shared/constants/super_admin'

const organization = { id: 7, name: 'Cabinet Horizon', slug: 'cabinet-horizon' }

describe('OrganizationEditForm (#223)', () => {
  afterEach(() => vi.restoreAllMocks())

  test('refus du serveur : chaque erreur sous son champ, saisie conservée', () => {
    const put = vi.spyOn(router, 'put').mockImplementation(() => undefined)
    render(<OrganizationEditForm organization={organization} />)

    fireEvent.change(screen.getByRole('textbox', { name: /Nom du cabinet/ }), {
      target: { value: 'Pris' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: /Slug/ }), {
      target: { value: 'slug-pris' },
    })
    fireEvent.submit(screen.getByRole('form'))
    const [url, data, options] = put.mock.calls[0]
    expect(url).toBe(SUPER_ADMIN_PATHS.organization(7))
    expect(data).toEqual({ name: 'Pris', slug: 'slug-pris' })
    act(() => void options!.onError?.({ slug: 'Slug déjà utilisé.', name: 'Nom déjà utilisé.' }))

    expect(screen.getByText('Slug déjà utilisé.')).toBeInTheDocument()
    expect(screen.getByText('Nom déjà utilisé.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Nom du cabinet/ })).toHaveValue('Pris')
    expect(screen.getByRole('textbox', { name: /Slug/ })).toHaveValue('slug-pris')
  })

  test('enregistré : le formulaire affiche les valeurs du serveur, slug vidé compris (#272)', async () => {
    const put = vi.spyOn(router, 'put').mockImplementation(() => undefined)
    render(<OrganizationEditForm organization={organization} />)

    fireEvent.change(screen.getByRole('textbox', { name: /Nom du cabinet/ }), {
      target: { value: ' Cabinet Atlas ' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: /Slug/ }), { target: { value: '' } })
    fireEvent.submit(screen.getByRole('form'))
    const saved = { ...organization, name: 'Cabinet Atlas' }
    await act(async () => {
      await put.mock.calls[0][2]!.onSuccess?.({ props: { organization: saved } } as never)
    })

    expect(screen.getByRole('textbox', { name: /Nom du cabinet/ })).toHaveValue('Cabinet Atlas')
    expect(screen.getByRole('textbox', { name: /Slug/ })).toHaveValue('cabinet-horizon')
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
  })
})
