import type { ExtractedCvData } from '#shared/helpers/ai/use_cases/extract_cv_from_markdown'
import type React from 'react'
import { useState } from 'react'
import { extractCVData } from '../helpers/ai'

/**
 * Import d'un CV par l'IA (`POST /dashboard/ai/*`) : lit le fichier choisi,
 * passe le résultat à `onExtracted` et expose l'état de chargement.
 * Extraction vide (IA indisponible) : rien n'est appliqué.
 */
export function useCvExtraction(onExtracted: (data: ExtractedCvData) => void) {
  const [isExtracting, setIsExtracting] = useState(false)

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setIsExtracting(true)
    const extracted = await extractCVData(file)
    if (extracted) onExtracted(extracted)
    setIsExtracting(false)
  }

  return { isExtracting, handleFileChange }
}
