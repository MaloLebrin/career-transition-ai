import type { ExtractedCvData } from '#shared/helpers/ai/use_cases/extract_cv_from_markdown'
import { useState } from 'react'
import type { CareerItemField, CareerItemType } from '../components/profile/ProfileCareerTab'
import type { ProfileInfoFields } from '../components/profile/ProfileInfoTab'
import type { JobType, Skill } from '../types'
import type { Employee } from '../types/employee'

type ProfileFormValues = Omit<Employee, 'id' | 'status' | 'onboarded' | 'exercises' | 'plan'>

/** Résultat d'un ajout de compétence : refusé si le nom est vide ou déjà présent (casse ignorée). */
type AddSkillOutcome = 'added' | 'empty' | 'duplicate'

function initialValues(employee: Employee): ProfileFormValues {
  return {
    organizationId: employee.organizationId,
    name: employee.name,
    email: employee.email,
    currentRole: employee.currentRole || '',
    targetRole: employee.targetRole || '',
    skills: employee.skills || [],
    summary: employee.summary || '',
    experiences: employee.experiences || [],
    educations: employee.educations || [],
  }
}

function newCareerItem(type: CareerItemType) {
  const id = Date.now() + Math.floor(Math.random() * 1000)
  return type === 'experiences'
    ? {
        id,
        title: '',
        company: '',
        type: 'CDI' as JobType,
        startDate: '',
        endDate: '',
        isCurrent: false,
        description: '',
      }
    : { id, degree: '', school: '', startDate: '', endDate: '', isCurrent: false, description: '' }
}

/**
 * État local du profil carrière (`ProfilePage`, onboarding) : infos, parcours
 * et compétences. Rien n'est persisté ici ; la page appelle `onSave`.
 */
export function useProfileForm(employee: Employee) {
  const [values, setValues] = useState<ProfileFormValues>(() => initialValues(employee))

  const patchInfo = (patch: Partial<ProfileInfoFields>) =>
    setValues((prev) => ({ ...prev, ...patch }))

  const applyExtractedCv = (extracted: ExtractedCvData) =>
    setValues((prev) => ({
      ...prev,
      name: extracted.name || prev.name,
      currentRole: extracted.currentRole || prev.currentRole,
      targetRole: extracted.suggestedTargetRole || prev.targetRole,
      skills: extracted.skills || prev.skills,
      summary: extracted.summary || prev.summary,
      experiences: extracted.experiences || prev.experiences,
      educations: extracted.educations || prev.educations,
    }))

  const addSkill = (skill: Skill): AddSkillOutcome => {
    if (skill.name.trim() === '') return 'empty'
    const lower = skill.name.toLowerCase()
    if (values.skills.some((s) => s.name.toLowerCase() === lower)) return 'duplicate'
    setValues((prev) => ({ ...prev, skills: [...prev.skills, skill] }))
    return 'added'
  }

  const updateSkillLevel = (name: string, level: number) =>
    setValues((prev) => ({
      ...prev,
      skills: prev.skills.map((s) => (s.name === name ? { ...s, level } : s)),
    }))

  const removeSkill = (name: string) =>
    setValues((prev) => ({ ...prev, skills: prev.skills.filter((s) => s.name !== name) }))

  const addItem = (type: CareerItemType) =>
    setValues((prev) => ({ ...prev, [type]: [newCareerItem(type), ...prev[type]] }))

  const updateItem = (
    type: CareerItemType,
    id: number,
    field: CareerItemField,
    value: string | boolean
  ) =>
    setValues((prev) => ({
      ...prev,
      [type]: (prev[type] as Array<{ id: number }>).map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      ),
    }))

  const removeItem = (type: CareerItemType, id: number) =>
    setValues((prev) => ({
      ...prev,
      [type]: (prev[type] as Array<{ id: number }>).filter((item) => item.id !== id),
    }))

  return {
    values,
    patchInfo,
    applyExtractedCv,
    addSkill,
    updateSkillLevel,
    removeSkill,
    addItem,
    updateItem,
    removeItem,
  }
}
