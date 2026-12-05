import { useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'

/**
 * `prefers-reduced-motion`, mais seulement une fois l'hydratation faite.
 *
 * Le rendu serveur ne connaît pas la préférence (il rend la version animée) :
 * brancher le premier rendu client dessus produit une erreur d'hydratation pour
 * tout utilisateur à mouvement réduit, et React régénère l'arbre. On rend donc
 * d'abord comme le serveur, puis on bascule après le montage.
 */
export function useHydratedReducedMotion(): boolean {
  const reduce = useReducedMotion()
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => setHydrated(true), [])
  return hydrated && Boolean(reduce)
}
