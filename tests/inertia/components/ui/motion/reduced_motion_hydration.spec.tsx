import { act } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, test, vi } from 'vitest'

/**
 * Non-régression (relevé par la suite E2E en `reducedMotion: 'reduce'`) : le
 * serveur rend la version animée, faute de connaître la préférence ; si le
 * premier rendu client se branchait sur `prefers-reduced-motion`, l'hydratation
 * échouait et React régénérait l'arbre pour tout utilisateur à mouvement réduit.
 */
let prefersReduced = false
vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>()
  return { ...actual, useReducedMotion: () => prefersReduced }
})

const { RevealGroup } = await import('~/components/ui/motion/RevealGroup')
const { RevealItem } = await import('~/components/ui/motion/RevealItem')
const { Parallax } = await import('~/components/ui/motion/Parallax')
const { useMockupStep } = await import('~/hooks/use_mockup_step')

function Mockup() {
  const { ref, step } = useMockupStep(3)
  return <div ref={ref}>Étape {step}</div>
}

function Page() {
  return (
    <Parallax className="parallax">
      <RevealGroup className="grid">
        <RevealItem className="card">Premier</RevealItem>
        <RevealItem>Second</RevealItem>
      </RevealGroup>
      <Mockup />
    </Parallax>
  )
}

describe('animations et mouvement réduit', () => {
  afterEach(() => {
    prefersReduced = false
    document.body.innerHTML = ''
  })

  test('un client à mouvement réduit hydrate le HTML du serveur sans erreur', async () => {
    const container = document.createElement('div')
    container.innerHTML = renderToString(<Page />)
    document.body.append(container)

    prefersReduced = true
    const onRecoverableError = vi.fn()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    await act(async () => {
      hydrateRoot(container, <Page />, { onRecoverableError })
    })

    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()
    consoleError.mockRestore()

    // Après l'hydratation, rendu statique : contenu visible, sans opacité nulle.
    const first = container.querySelector('.card') as HTMLElement
    expect(first.textContent).toBe('Premier')
    expect(first.style.opacity).not.toBe('0')
    // Mockup vivant : état final d'emblée en mouvement réduit, après l'hydratation.
    expect(container.textContent).toContain('Étape 3')
  })
})
