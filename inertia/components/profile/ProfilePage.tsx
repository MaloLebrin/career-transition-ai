import React, { useState } from 'react'
import { useCvExtraction } from '../../hooks/use_cv_extraction'
import { useProfileForm } from '../../hooks/use_profile_form'
import { useProfileReview } from '../../hooks/use_profile_review'
import { Skill } from '../../types'
import type { Employee } from '../../types/employee'
import { AddSkillModal } from './AddSkillModal'
import { CvImportError } from './CvImportError'
import { ProfileCareerTab } from './ProfileCareerTab'
import { ProfileHeader } from './ProfileHeader'
import { ProfileInfoTab } from './ProfileInfoTab'
import { ProfileIssuesSummary } from './ProfileIssuesSummary'
import { ProfileSkillsTab } from './ProfileSkillsTab'
import { ProfileTabs } from './ProfileTabs'

interface Props {
  employee: Employee
  onSave: (updatedEmployee: Employee) => void
  /** Retour à l'étape précédente, avec la saisie en cours à conserver. */
  onBack: (draft: Employee) => void
  /** Erreurs de validation du dernier envoi (clés du serveur). */
  errors?: Record<string, string>
  /** Refus sans champ du dernier envoi. */
  refusal?: string | null
  isSaving?: boolean
  /** Profil pré-rempli par un CV : signale tout de suite ce qui est à compléter. */
  isImported?: boolean
}

const NO_ERRORS: Record<string, string> = {}

const ProfilePage: React.FC<Props> = ({
  employee,
  onSave,
  onBack,
  errors = NO_ERRORS,
  refusal = null,
  isSaving = false,
  isImported = false,
}) => {
  const [isSkillModalOpen, setIsSkillModalOpen] = useState(false)
  const [newSkill, setNewSkill] = useState<Skill>({ name: '', level: 3 })
  const [skillError, setSkillError] = useState<string | null>(null)
  const form = useProfileForm(employee)
  const formData = form.values
  const review = useProfileReview({ values: formData, errors, refusal, checkOnOpen: isImported })
  const { isExtracting, failedFileName, handleFileChange } = useCvExtraction((extracted) => {
    form.applyExtractedCv(extracted)
    review.startReview()
  })

  const handleSave = () => {
    if (review.checkBeforeSubmit()) onSave({ ...employee, ...formData })
  }

  const handleAddSkillSubmit = () => {
    const outcome = form.addSkill(newSkill)
    if (outcome === 'duplicate') setSkillError('Cette compétence existe déjà.')
    if (outcome !== 'added') return
    closeSkillModal()
  }

  const closeSkillModal = () => {
    setSkillError(null)
    setNewSkill({ name: '', level: 3 })
    setIsSkillModalOpen(false)
  }

  const handleSkillChange = (skill: Skill) => {
    setSkillError(null)
    setNewSkill(skill)
  }

  return (
    <div className="min-h-screen bg-brand-ivory pb-24 animate-fadeIn">
      <ProfileHeader
        isExtracting={isExtracting}
        isSaving={isSaving}
        onBack={() => onBack({ ...employee, ...formData })}
        onFileChange={handleFileChange}
        onSave={handleSave}
      />

      <div className="container mx-auto px-4 mt-8 max-w-6xl">
        <div className="mb-6 space-y-4">
          <CvImportError fileName={failedFileName} />
          <ProfileIssuesSummary
            ref={review.summaryRef}
            issues={review.issues}
            refusal={refusal}
            onSelect={review.goToIssue}
          />
        </div>
        <ProfileTabs activeTab={review.activeTab} onChange={review.setActiveTab} />

        <div className="grid grid-cols-1 gap-8">
          {review.activeTab === 'info' && (
            <ProfileInfoTab
              values={formData}
              onChange={form.patchInfo}
              errorFor={review.errorFor}
            />
          )}

          {review.activeTab === 'exp' && (
            <ProfileCareerTab
              experiences={formData.experiences}
              educations={formData.educations}
              onAdd={form.addItem}
              onUpdate={form.updateItem}
              onRemove={form.removeItem}
              errorFor={review.errorFor}
            />
          )}

          {review.activeTab === 'skills' && (
            <ProfileSkillsTab
              skills={formData.skills}
              onAddClick={() => setIsSkillModalOpen(true)}
              onLevelChange={form.updateSkillLevel}
              onRemove={form.removeSkill}
            />
          )}
        </div>
      </div>

      {isSkillModalOpen && (
        <AddSkillModal
          skill={newSkill}
          onChange={handleSkillChange}
          onSubmit={handleAddSkillSubmit}
          onClose={closeSkillModal}
          error={skillError}
        />
      )}
    </div>
  )
}

export default ProfilePage
