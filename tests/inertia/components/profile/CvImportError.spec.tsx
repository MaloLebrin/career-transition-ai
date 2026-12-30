import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { CvImportError } from '~/components/profile/CvImportError'

describe('CvImportError', () => {
  test('nomme le fichier et propose la saisie à la main', () => {
    render(<CvImportError fileName="cv.pdf" />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Nous n’avons pas pu lire « cv.pdf »')
    expect(alert).toHaveTextContent('saisissez vos informations à la main')
  })

  test('sans échec, rien', () => {
    render(<CvImportError fileName={null} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
