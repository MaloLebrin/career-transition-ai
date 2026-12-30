import React from 'react'
import { careerFieldKey, profileFieldId } from '../../helpers/profile_issues'
import type { Education } from '../../types'
import Button from '../ui/Button'
import Card from '../ui/Card'
import DatePicker from '../ui/DatePicker'
import Input from '../ui/Input'

interface EducationCardProps {
  education: Education
  onUpdate: (field: keyof Education, value: string | boolean) => void
  onRemove: () => void
  /** Message à afficher sous un champ de la carte. */
  errorFor?: (field: keyof Education) => string | undefined
}

const fieldId = (id: number, field: keyof Education) =>
  profileFieldId(careerFieldKey('educations', id, field))

/** Carte éditable d'une formation. */
export const EducationCard: React.FC<EducationCardProps> = ({
  education: edu,
  onUpdate,
  onRemove,
  errorFor = () => undefined,
}) => (
  <Card className="p-6 relative group">
    <Button
      onClick={onRemove}
      aria-label={`Retirer la formation ${edu.degree}`.trim()}
      variant="ghost"
      size="sm"
      className="absolute top-4 right-4 text-muted hover:text-danger"
    >
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-4v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
        />
      </svg>
    </Button>
    <div className="space-y-4">
      <Input
        id={fieldId(edu.id, 'degree')}
        label="Diplôme"
        error={errorFor('degree')}
        value={edu.degree}
        onChange={(e) => onUpdate('degree', e.target.value)}
      />
      <Input
        id={fieldId(edu.id, 'school')}
        label="École"
        error={errorFor('school')}
        value={edu.school}
        onChange={(e) => onUpdate('school', e.target.value)}
      />

      <div className="grid grid-cols-2 gap-4">
        <DatePicker
          id={fieldId(edu.id, 'startDate')}
          label="Début"
          error={errorFor('startDate')}
          type="month"
          value={edu.startDate}
          onChange={(val) => onUpdate('startDate', val)}
        />
        {!edu.isCurrent && (
          <DatePicker
            id={fieldId(edu.id, 'endDate')}
            label="Fin"
            error={errorFor('endDate')}
            type="month"
            value={edu.endDate ?? ''}
            onChange={(val) => onUpdate('endDate', val)}
          />
        )}
      </div>

      <div className="flex items-center px-2">
        <input
          type="checkbox"
          id={`current-edu-${edu.id}`}
          checked={edu.isCurrent}
          onChange={(e) => onUpdate('isCurrent', e.target.checked)}
          className="w-4 h-4 rounded border-brand-navy/20 text-brand-sage focus:ring-brand-sage"
        />
        <label
          htmlFor={`current-edu-${edu.id}`}
          className="ml-2 text-xs font-bold text-brand-navy/60 cursor-pointer"
        >
          Formation en cours
        </label>
      </div>
    </div>
  </Card>
)
