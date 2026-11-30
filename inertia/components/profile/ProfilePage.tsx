import React, { useState } from 'react'
import { useCvExtraction } from '../../hooks/use_cv_extraction'
import { useProfileForm } from '../../hooks/use_profile_form'
import { Skill } from '../../types'
import type { Employee } from '../../types/employee'
import { AddSkillModal } from './AddSkillModal'
import { ProfileCareerTab } from './ProfileCareerTab'
import { ProfileHeader } from './ProfileHeader'
import { ProfileInfoTab } from './ProfileInfoTab'
import { ProfileSkillsTab } from './ProfileSkillsTab'
import { type ProfileTab, ProfileTabs } from './ProfileTabs'

interface Props {
  employee: Employee
  onSave: (updatedEmployee: Employee) => void
  onBack: () => void
}

const ProfilePage: React.FC<Props> = ({ employee, onSave, onBack }) => {
  const [activeTab, setActiveTab] = useState<ProfileTab>('info')
  const [isSkillModalOpen, setIsSkillModalOpen] = useState(false)
  const [newSkill, setNewSkill] = useState<Skill>({ name: '', level: 3 })
  const [skillError, setSkillError] = useState<string | null>(null)
  const form = useProfileForm(employee)
  const formData = form.values
  const { isExtracting, handleFileChange } = useCvExtraction(form.applyExtractedCv)

  const handleAddSkillSubmit = () => {
    const outcome = form.addSkill(newSkill)
    if (outcome === 'duplicate') setSkillError('Cette compétence existe déjà.')
    if (outcome !== 'added') return
    setNewSkill({ name: '', level: 3 })
    closeSkillModal()
  }

  const closeSkillModal = () => {
    setSkillError(null)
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
        onBack={onBack}
        onFileChange={handleFileChange}
        onSave={() => onSave({ ...employee, ...formData })}
      />

      <div className="container mx-auto px-4 mt-8 max-w-6xl">
        <ProfileTabs activeTab={activeTab} onChange={setActiveTab} />

        <div className="grid grid-cols-1 gap-8">
          {activeTab === 'info' && <ProfileInfoTab values={formData} onChange={form.patchInfo} />}

          {activeTab === 'exp' && (
            <ProfileCareerTab
              experiences={formData.experiences}
              educations={formData.educations}
              onAdd={form.addItem}
              onUpdate={form.updateItem}
              onRemove={form.removeItem}
            />
          )}

          {activeTab === 'skills' && (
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
