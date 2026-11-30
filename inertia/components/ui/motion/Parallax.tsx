import { motion, useScroll, useTransform } from 'motion/react'
import { useHydratedReducedMotion } from '~/hooks/use_hydrated_reduced_motion'
import React, { useRef } from 'react'

export interface ParallaxProps {
  children: React.ReactNode
  className?: string
  /** Amplitude du décalage vertical, en pixels (de +offset à −offset pendant la traversée). */
  offset?: number
}

/** Léger décalage vertical lié au scroll (mockups, illustrations). Statique en mouvement réduit. */
export const Parallax: React.FC<ParallaxProps> = ({ children, className, offset = 40 }) => {
  const ref = useRef<HTMLDivElement>(null)
  const reduce = useHydratedReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  // Même attribut `style` qu'au rendu serveur (hydratation sans écart), mais
  // décalage nul en mouvement réduit : la transformation est recalculée à
  // chaque rendu, donc dès la bascule qui suit l'hydratation.
  const y = useTransform(scrollYProgress, (progress) =>
    reduce ? 0 : offset - progress * 2 * offset
  )

  return (
    <motion.div ref={ref} className={className} style={{ y }}>
      {children}
    </motion.div>
  )
}
