import React, { useState } from 'react'
import { extractCVData } from '../../helpers/ai'
import { JobType, Skill } from '../../types'
import type { Employee } from '../../types/employee'
import { AddSkillModal } from './AddSkillModal'
import { type CareerItemField, type CareerItemType, ProfileCareerTab } from './ProfileCareerTab'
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
  const [isExtracting, setIsExtracting] = useState(false)
  const [activeTab, setActiveTab] = useState<ProfileTab>('info')
  const [isSkillModalOpen, setIsSkillModalOpen] = useState(false)
  const [newSkill, setNewSkill] = useState<Skill>({ name: '', level: 3 })

  // Added missing organizationId to satisfy Omit<Employee, ...> type requirements
  const [formData, setFormData] = useState<
    Omit<Employee, 'id' | 'status' | 'onboarded' | 'exercises' | 'plan'>
  >({
    organizationId: employee.organizationId,
    name: employee.name,
    email: employee.email,
    currentRole: employee.currentRole || '',
    targetRole: employee.targetRole || '',
    skills: employee.skills || [],
    summary: employee.summary || '',
    experiences: employee.experiences || [],
    educations: employee.educations || [],
  })

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setIsExtracting(true)
    const extracted = await extractCVData(file)
    if (extracted) {
      setFormData((prev) => ({
        ...prev,
        name: extracted.name || prev.name,
        currentRole: extracted.currentRole || prev.currentRole,
        targetRole: extracted.suggestedTargetRole || prev.targetRole,
        skills: extracted.skills || prev.skills,
        summary: extracted.summary || prev.summary,
        experiences: extracted.experiences || prev.experiences,
        educations: extracted.educations || prev.educations,
      }))
    }
    setIsExtracting(false)
  }

  const updateSkillLevel = (name: string, level: number) => {
    setFormData({
      ...formData,
      skills: formData.skills.map((s) => (s.name === name ? { ...s, level } : s)),
    })
  }

  const handleAddSkillSubmit = () => {
    if (newSkill.name.trim() === '') return
    if (formData.skills.find((s) => s.name.toLowerCase() === newSkill.name.toLowerCase())) {
      alert('Cette compétence existe déjà.')
      return
    }
    setFormData({ ...formData, skills: [...formData.skills, newSkill] })
    setNewSkill({ name: '', level: 3 })
    setIsSkillModalOpen(false)
  }

  const removeSkill = (name: string) => {
    setFormData({ ...formData, skills: formData.skills.filter((s) => s.name !== name) })
  }

  const addItem = (type: CareerItemType) => {
    const newItem =
      type === 'experiences'
        ? {
            id: Date.now() + Math.floor(Math.random() * 1000),
            title: '',
            company: '',
            type: 'CDI' as JobType,
            startDate: '',
            endDate: '',
            isCurrent: false,
            description: '',
          }
        : {
            id: Date.now() + Math.floor(Math.random() * 1000),
            degree: '',
            school: '',
            startDate: '',
            endDate: '',
            isCurrent: false,
            description: '',
          }
    setFormData({ ...formData, [type]: [newItem, ...formData[type]] })
  }

  const updateItem = (
    type: CareerItemType,
    id: number,
    field: CareerItemField,
    value: string | boolean
  ) => {
    const updated = (formData[type] as Array<{ id: number }>).map((item) =>
      item.id === id ? { ...item, [field]: value } : item
    )
    setFormData({ ...formData, [type]: updated })
  }

  const removeItem = (type: CareerItemType, id: number) => {
    setFormData({
      ...formData,
      [type]: (formData[type] as Array<{ id: number }>).filter((item) => item.id !== id),
    })
  }

  return (
    <div className="min-h-screen bg-brand-ivory pb-24 animate-fadeIn">
      <ProfileHeader
        isExtracting={isExtracting}
        onBack={onBack}
        onFileChange={handleFileUpload}
        onSave={() => onSave({ ...employee, ...formData })}
      />

      <div className="container mx-auto px-4 mt-8 max-w-6xl">
        <ProfileTabs activeTab={activeTab} onChange={setActiveTab} />

        <div className="grid grid-cols-1 gap-8">
          {activeTab === 'info' && (
            <ProfileInfoTab
              values={formData}
              onChange={(patch) => setFormData({ ...formData, ...patch })}
            />
          )}

          {activeTab === 'exp' && (
            <ProfileCareerTab
              experiences={formData.experiences}
              educations={formData.educations}
              onAdd={addItem}
              onUpdate={updateItem}
              onRemove={removeItem}
            />
          )}

          {activeTab === 'skills' && (
            <ProfileSkillsTab
              skills={formData.skills}
              onAddClick={() => setIsSkillModalOpen(true)}
              onLevelChange={updateSkillLevel}
              onRemove={removeSkill}
            />
          )}
        </div>
      </div>

      {isSkillModalOpen && (
        <AddSkillModal
          skill={newSkill}
          onChange={setNewSkill}
          onSubmit={handleAddSkillSubmit}
          onClose={() => setIsSkillModalOpen(false)}
        />
      )}
    </div>
  )
}

export default ProfilePage
