import React, { useRef } from 'react'
import Button from '../ui/Button'

interface ProfileHeaderProps {
  isExtracting: boolean
  isSaving: boolean
  onBack: () => void
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  onSave: () => void
}

/** En-tête collant du profil : retour, mise à jour par CV, sauvegarde. */
export const ProfileHeader: React.FC<ProfileHeaderProps> = ({
  isExtracting,
  isSaving,
  onBack,
  onFileChange,
  onSave,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null)

  return (
    <div className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-b border-brand-navy/5 px-4 py-4 md:py-6">
      <div className="container mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
        <div className="flex items-center space-x-4">
          <Button
            onClick={onBack}
            disabled={isSaving}
            aria-label="Revenir à l’import du CV"
            variant="ghost"
            size="sm"
            className="rounded-full p-2"
          >
            <svg
              className="w-6 h-6 text-brand-navy/60"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M10 19l-7-7m0 0l7-7m-7 7h18"
              />
            </svg>
          </Button>
          <h1 className="text-xl md:text-2xl font-bold text-brand-navy tracking-tight">
            Mon Profil Carrière
          </h1>
        </div>
        <div className="flex space-x-3 w-full md:w-auto">
          <Button
            onClick={() => fileInputRef.current?.click()}
            size="sm"
            variant="emphasis"
            className="grow md:flex-none"
            isLoading={isExtracting}
            disabled={isSaving}
            icon={
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
                />
              </svg>
            }
          >
            <span>{isExtracting ? 'Analyse...' : 'Mettre à jour par CV'}</span>
          </Button>
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            aria-label="Choisir un CV"
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={onFileChange}
          />
          <Button
            onClick={onSave}
            isLoading={isSaving}
            disabled={isExtracting}
            size="sm"
            variant="primary"
            className="grow md:flex-none px-8"
          >
            Sauvegarder
          </Button>
        </div>
      </div>
    </div>
  )
}
