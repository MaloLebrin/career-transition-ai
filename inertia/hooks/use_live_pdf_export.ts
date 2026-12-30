import { PDF_EXPORT_STATUSES, type PdfExportStatus } from '#shared/constants/pdf_export'
import type { LatestPdfJob } from '#shared/types/pdf_export/latest_job'
import { Transmit } from '@adonisjs/transmit-client'
import { useEffect, useState } from 'react'
import { useAuth } from './use_auth'

export type LivePdfExport = LatestPdfJob | null

/**
 * Dernier export PDF de synthèse d'un candidat, mis à jour en temps réel par
 * le canal Transmit `users/:id/pdf-exports` (job `GenerateEmployeeSynthesisPdf`).
 * Partagé par les pages synthèse conseiller et candidat (#70). Le fichier
 * précédent reste proposé tant que le nouveau n'est pas prêt (#222).
 *
 * Pas de `router.reload` à la réception d'un événement : la requête consommerait
 * le message flash de l'action en cours (« Génération PDF relancée. ») avant son
 * affichage. `outdated` est recalculé par le serveur à la visite suivante.
 */
export function useLivePdfExport(
  employeeId: string | number,
  initial: LivePdfExport
): LivePdfExport {
  const { user } = useAuth()
  const [live, setLive] = useState<LivePdfExport>(initial)

  useEffect(() => {
    setLive(initial)
  }, [initial])

  useEffect(() => {
    if (!user || typeof window === 'undefined') return

    const transmit = new Transmit({ baseUrl: window.location.origin })
    const subscription = transmit.subscription(`users/${user.id}/pdf-exports`)
    let unsubscribe: (() => void) | null = null

    subscription
      .create()
      .then(() => {
        unsubscribe = subscription.onMessage((data: any) => {
          const exportId = Number(data?.id)
          const status = data?.status as PdfExportStatus | undefined
          if (!exportId || !status) return
          if (Number(data?.employeeId) !== Number(employeeId)) return

          const completed = status === PDF_EXPORT_STATUSES.COMPLETED
          setLive((previous) => ({
            id: exportId,
            status,
            downloadUrl: completed
              ? `/dashboard/pdf-exports/${exportId}/download`
              : (previous?.downloadUrl ?? null),
            outdated: completed ? false : (previous?.outdated ?? false),
          }))
        })
      })
      .catch(() => {})

    return () => {
      if (unsubscribe) unsubscribe()
      subscription.delete().catch(() => {})
    }
  }, [employeeId, user?.id])

  return live
}
