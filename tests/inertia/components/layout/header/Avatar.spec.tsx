import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Avatar } from '~/components/layout/header/Avatar'

describe('Avatar', () => {
  test('affiche le nom, le rôle et les initiales', () => {
    render(<Avatar userName="Claire Moreau" userRole="advisor" />)
    expect(screen.getByText('Claire Moreau')).toBeInTheDocument()
    expect(screen.getByText('Expert Accompagnateur')).toBeInTheDocument()
    expect(screen.getByTestId('header-avatar')).toHaveTextContent('CM')
  })

  // Non-régression : l'avatar DiceBear envoyait le nom à un tiers (et la CSP le bloquait).
  test('ne charge aucune image externe', () => {
    const { container } = render(<Avatar userName="Claire Moreau" userRole="employee" />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.innerHTML).not.toContain('dicebear')
  })

  test('sans nom : libellé et pastille de repli', () => {
    render(<Avatar userRole="super_admin" />)
    expect(screen.getByText('Utilisateur')).toBeInTheDocument()
    expect(screen.getByText('Administrateur')).toBeInTheDocument()
    expect(screen.getByTestId('header-avatar')).toHaveTextContent('?')
  })
})
