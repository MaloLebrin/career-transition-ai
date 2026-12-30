import type { Page } from '@inertiajs/core'
import { useCallback, useState } from 'react'
import { flashedError } from '~/helpers/flash_outcome'

/**
 * Refus sans champ d'une mutation Inertia. `whenAccepted(suite)` donne les options de
 * visite qui n'exécutent `suite` (fermer, vider la saisie…) que si le serveur a accepté ;
 * sinon `refusal` porte le motif, à afficher avec `RefusalAlert`. Il s'efface à l'envoi
 * suivant, ou par `clearRefusal`.
 */
export function useRefusal() {
  const [refusal, setRefusal] = useState<string | null>(null)
  const clearRefusal = useCallback(() => setRefusal(null), [])

  const whenAccepted = useCallback(
    (accepted: (page: Page) => void) => ({
      onStart: clearRefusal,
      onSuccess: (page: Page) => {
        const error = flashedError(page)
        setRefusal(error)
        if (!error) accepted(page)
      },
    }),
    [clearRefusal]
  )

  return { refusal, clearRefusal, whenAccepted }
}
