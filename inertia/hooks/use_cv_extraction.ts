import type { ExtractedCvData } from '#shared/helpers/ai/use_cases/extract_cv_from_markdown'
import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { extractCVData } from '../helpers/ai'
import { isEmptyExtraction } from '../helpers/extracted_cv'

/**
 * Import d'un CV par l'IA (`POST /dashboard/ai/*`) : lit le fichier choisi,
 * passe le résultat à `onExtracted` et expose l'état de chargement.
 * Lecture impossible ou vide : rien n'est appliqué et `failedFileName` porte le
 * nom du fichier, à expliquer avec `CvImportError` (#226).
 */
export function useCvExtraction(onExtracted: (data: ExtractedCvData) => void) {
  const [isExtracting, setIsExtracting] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)
  const [failedFileName, setFailedFileName] = useState<string | null>(null)
  const isMounted = useRef(true)

  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
    }
  }, [])

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    // Vidé pour que choisir de nouveau le même fichier relance la lecture.
    e.target.value = ''

    setFileName(file.name)
    setFailedFileName(null)
    setIsExtracting(true)
    const extracted = await extractCVData(file)
    // Écran quitté entre-temps (saisie à la main choisie) : la lecture tardive est ignorée.
    if (!isMounted.current) return
    setIsExtracting(false)
    if (extracted && !isEmptyExtraction(extracted)) onExtracted(extracted)
    else setFailedFileName(file.name)
  }

  return { isExtracting, fileName, failedFileName, handleFileChange }
}
