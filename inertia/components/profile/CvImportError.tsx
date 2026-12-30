interface CvImportErrorProps {
  /** Fichier dont la lecture a échoué ; `null` : rien à signaler. */
  fileName: string | null
}

/** Échec de la lecture d'un CV : ce qui s'est passé et comment continuer (#226). */
export function CvImportError({ fileName }: CvImportErrorProps) {
  if (!fileName) return null
  return (
    <div
      role="alert"
      className="rounded-xl border border-danger/20 bg-danger-soft p-4 text-sm text-danger"
    >
      <p className="font-bold">Nous n’avons pas pu lire « {fileName} »</p>
      <p className="mt-1">
        Rien n’a été modifié. Réessayez avec un fichier PDF, JPEG ou PNG de 10 Mo maximum, ou
        saisissez vos informations à la main.
      </p>
    </div>
  )
}
