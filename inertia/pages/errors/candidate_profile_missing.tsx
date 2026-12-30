import { router } from '@inertiajs/react'
import { useState } from 'react'
import { ErrorPage } from '~/components/errors/ErrorPage'
import Button from '~/components/ui/Button'

/** Compte candidat sans fiche (#226) : aucune page de l'espace candidat n'est accessible. */
export default function CandidateProfileMissing() {
  const [isLeaving, setIsLeaving] = useState(false)

  return (
    <ErrorPage
      code={404}
      title="Votre fiche candidat est introuvable"
      message="Votre compte n’est relié à aucune fiche candidat : votre espace ne peut pas s’ouvrir. Contactez votre conseiller ou notre équipe pour rétablir l’accès."
      homeVariant="secondary"
    >
      <Button
        type="button"
        isLoading={isLeaving}
        onClick={() =>
          router.post(
            '/auth/logout',
            {},
            { onStart: () => setIsLeaving(true), onFinish: () => setIsLeaving(false) }
          )
        }
      >
        Se déconnecter
      </Button>
    </ErrorPage>
  )
}
