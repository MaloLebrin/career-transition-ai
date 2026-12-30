import { Upload } from 'lucide-react'
import { useRef } from 'react'
import { CvImportError } from '~/components/profile/CvImportError'
import Button from '~/components/ui/Button'
import { mergeExtractedCv } from '~/helpers/extracted_cv'
import { useCvExtraction } from '~/hooks/use_cv_extraction'

interface OnBoardingStep2Props {
  /** `imported` : profil pré-rempli par un CV, à relire à l'étape suivante. */
  onNext: (imported: boolean) => void
  setFormData: (data: any) => void
}

/** Étape 2 : import d'un CV, ou saisie à la main (toujours possible, même après un échec). */
export const OnBoardingStep2 = ({ onNext, setFormData }: OnBoardingStep2Props) => {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { isExtracting, fileName, failedFileName, handleFileChange } = useCvExtraction(
    (extracted) => {
      setFormData((prev: any) => mergeExtractedCv(prev, extracted))
      onNext(true)
    }
  )

  return (
    <div className="space-y-10 animate-slideUp">
      <div className="text-center">
        <h3 className="text-3xl font-bold text-brand-navy">Importez votre CV</h3>
        <p className="text-brand-navy/60 mt-2">
          Notre IA va extraire vos expériences et formations automatiquement.
        </p>
        <p className="text-brand-navy/40 text-xs mt-2">
          Votre CV est ensuite conservé dans vos documents, visibles par vous et, si vous êtes
          accompagné, par votre conseiller.
        </p>
      </div>

      <CvImportError fileName={failedFileName} />

      <input
        type="file"
        ref={fileInputRef}
        disabled={isExtracting}
        className="hidden"
        aria-label="Choisir un CV"
        accept=".pdf,.jpg,.jpeg,.png"
        onChange={handleFileChange}
      />
      <button
        type="button"
        disabled={isExtracting}
        aria-busy={isExtracting}
        onClick={() => fileInputRef.current?.click()}
        className={`block w-full border-4 border-dashed rounded-2xl p-10 md:p-16 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${isExtracting ? 'cursor-progress border-hairline-strong bg-surface-soft' : 'cursor-pointer border-hairline hover:border-hairline-strong hover:bg-surface-soft'}`}
      >
        <span className="flex flex-col items-center gap-4">
          {isExtracting ? (
            <>
              <span className="size-16 animate-spin rounded-full border-4 border-ink border-t-transparent" />
              <span className="text-sm font-bold text-ink">Lecture du CV en cours…</span>
              {fileName && <span className="text-sm text-muted">Fichier : {fileName}</span>}
            </>
          ) : (
            <>
              <span className="flex size-20 items-center justify-center rounded-2xl bg-surface text-ink shadow-card">
                <Upload size={36} strokeWidth={1.5} aria-hidden />
              </span>
              <span className="text-lg font-bold text-ink">Choisir mon CV</span>
              <span className="text-sm text-muted">PDF, JPEG ou PNG (10 Mo maximum)</span>
            </>
          )}
        </span>
      </button>

      <Button onClick={() => onNext(false)} variant="ghost" size="sm" className="w-full">
        Saisir manuellement (Plus long)
      </Button>
    </div>
  )
}
