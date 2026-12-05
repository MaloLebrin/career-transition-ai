import { useInView } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useHydratedReducedMotion } from '~/hooks/use_hydrated_reduced_motion'

/**
 * Étape courante d'un mockup vivant : avance de 0 à `steps` toutes les `interval` ms tant
 * que le mockup est visible, marque une pause sur l'état final puis recommence. En mouvement
 * réduit (et en test), passe à l'état final juste après l'hydratation : le premier rendu
 * reste celui du serveur (étape 0), sinon l'hydratation échoue.
 */
export function useMockupStep<T extends Element = HTMLDivElement>(steps: number, interval = 1200) {
  const ref = useRef<T>(null)
  const reduce = useHydratedReducedMotion()
  const inView = useInView(ref, { amount: 0.3 })
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (reduce) {
      setStep(steps)
      return
    }
    if (!inView) return
    const timer = window.setInterval(() => {
      setStep((current) => (current >= steps + 2 ? 0 : current + 1))
    }, interval)
    return () => window.clearInterval(timer)
  }, [reduce, inView, steps, interval])

  return { ref, step: Math.min(step, steps), animated: !reduce }
}
