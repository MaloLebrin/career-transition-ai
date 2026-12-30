import React from 'react'
import { careerFieldKey } from '../../helpers/profile_issues'
import type { Education, Experience } from '../../types'
import Button from '../ui/Button'
import { EducationCard } from './EducationCard'
import { ExperienceCard } from './ExperienceCard'

export type CareerItemType = 'experiences' | 'educations'

export type CareerItemField = keyof Experience | keyof Education

interface ProfileCareerTabProps {
  experiences: Experience[]
  educations: Education[]
  onAdd: (type: CareerItemType) => void
  onUpdate: (
    type: CareerItemType,
    id: number,
    field: CareerItemField,
    value: string | boolean
  ) => void
  onRemove: (type: CareerItemType, id: number) => void
  /** Message à afficher sous un champ (`experiences.<id>.startDate`). */
  errorFor?: (key: string) => string | undefined
}

const AddButton: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <Button onClick={onClick} aria-label={label} variant="outline" size="sm" className="p-3">
    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
    </svg>
  </Button>
)

/** Onglet « Expériences & Études » : parcours pro puis formations. */
export const ProfileCareerTab: React.FC<ProfileCareerTabProps> = ({
  experiences,
  educations,
  onAdd,
  onUpdate,
  onRemove,
  errorFor = () => undefined,
}) => (
  <div className="space-y-12 animate-slideUp">
    <section className="space-y-6">
      <div className="flex justify-between items-center px-4">
        <h3 className="text-2xl font-bold text-brand-navy">Parcours Pro</h3>
        <AddButton label="Ajouter une expérience" onClick={() => onAdd('experiences')} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {experiences.map((exp) => (
          <ExperienceCard
            key={exp.id}
            experience={exp}
            onUpdate={(field, value) => onUpdate('experiences', exp.id, field, value)}
            onRemove={() => onRemove('experiences', exp.id)}
            errorFor={(field) => errorFor(careerFieldKey('experiences', exp.id, field))}
          />
        ))}
      </div>
    </section>

    <section className="space-y-6">
      <div className="flex justify-between items-center px-4">
        <h3 className="text-2xl font-bold text-brand-navy">Éducation</h3>
        <AddButton label="Ajouter une formation" onClick={() => onAdd('educations')} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {educations.map((edu) => (
          <EducationCard
            key={edu.id}
            education={edu}
            onUpdate={(field, value) => onUpdate('educations', edu.id, field, value)}
            onRemove={() => onRemove('educations', edu.id)}
            errorFor={(field) => errorFor(careerFieldKey('educations', edu.id, field))}
          />
        ))}
      </div>
    </section>
  </div>
)
