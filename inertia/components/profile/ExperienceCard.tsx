import { EXPERIENCES_TYPES } from '#shared/constants/experience'
import React from 'react'
import { careerFieldKey, profileFieldId } from '../../helpers/profile_issues'
import type { Experience } from '../../types'
import Button from '../ui/Button'
import Card from '../ui/Card'
import DatePicker from '../ui/DatePicker'
import Input from '../ui/Input'

interface ExperienceCardProps {
  experience: Experience
  onUpdate: (field: keyof Experience, value: string | boolean) => void
  onRemove: () => void
  /** Message à afficher sous un champ de la carte. */
  errorFor?: (field: keyof Experience) => string | undefined
}

const fieldId = (id: number, field: keyof Experience) =>
  profileFieldId(careerFieldKey('experiences', id, field))

const JOB_TYPES: string[] = ['CDI', 'CDD', 'Alternance', 'Freelance', 'Stage']

/** Types enregistrés en base sans équivalent dans la liste proposée. */
const STORED_TYPE_LABELS: Record<string, string> = {
  [EXPERIENCES_TYPES.INTERIM]: 'Intérim',
  [EXPERIENCES_TYPES.INDEPENDENT]: 'Indépendant',
  [EXPERIENCES_TYPES.OTHER]: 'Autre',
}

/** Valeur du sélecteur : la base enregistre « cdi » là où la liste propose « CDI ». */
function jobTypeValue(current?: string): string {
  if (!current) return 'CDI'
  return JOB_TYPES.find((type) => type.toLowerCase() === current.toLowerCase()) ?? current
}

/** Types proposés, plus celui de la ligne s'il n'y est pas (CV, fiche enregistrée) : ne pas le masquer. */
function jobTypeOptions(value: string): string[] {
  return JOB_TYPES.includes(value) ? JOB_TYPES : [...JOB_TYPES, value]
}

/** Carte éditable d'une expérience professionnelle. */
export const ExperienceCard: React.FC<ExperienceCardProps> = ({
  experience: exp,
  onUpdate,
  onRemove,
  errorFor = () => undefined,
}) => (
  <Card className="p-6 relative group">
    <Button
      onClick={onRemove}
      aria-label={`Retirer l’expérience ${exp.title}`.trim()}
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
        id={fieldId(exp.id, 'title')}
        label="Intitulé"
        error={errorFor('title')}
        value={exp.title}
        onChange={(e) => onUpdate('title', e.target.value)}
      />
      <div className="grid grid-cols-2 gap-4">
        <Input
          id={fieldId(exp.id, 'company')}
          label="Entreprise"
          error={errorFor('company')}
          value={exp.company}
          onChange={(e) => onUpdate('company', e.target.value)}
        />
        <div className="space-y-1">
          <label htmlFor={fieldId(exp.id, 'type')} className="text-sm font-bold text-muted px-2">
            Type de poste
          </label>
          <select
            id={fieldId(exp.id, 'type')}
            aria-invalid={errorFor('type') ? true : undefined}
            aria-describedby={errorFor('type') ? `${fieldId(exp.id, 'type')}-error` : undefined}
            className="w-full p-4 bg-white border border-brand-navy/10 rounded-2xl outline-none focus:ring-2 focus:ring-brand-sage focus:border-brand-sage font-bold transition-all text-sm h-[54px]"
            value={jobTypeValue(exp.type)}
            onChange={(e) => onUpdate('type', e.target.value)}
          >
            {jobTypeOptions(jobTypeValue(exp.type)).map((type) => (
              <option key={type} value={type}>
                {STORED_TYPE_LABELS[type] ?? type}
              </option>
            ))}
          </select>
          {errorFor('type') && (
            <p id={`${fieldId(exp.id, 'type')}-error`} className="px-2 text-sm text-danger">
              {errorFor('type')}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <DatePicker
          id={fieldId(exp.id, 'startDate')}
          label="Début"
          error={errorFor('startDate')}
          type="month"
          value={exp.startDate}
          onChange={(val) => onUpdate('startDate', val)}
        />
        {!exp.isCurrent && (
          <DatePicker
            id={fieldId(exp.id, 'endDate')}
            label="Fin"
            error={errorFor('endDate')}
            type="month"
            value={exp.endDate ?? ''}
            onChange={(val) => onUpdate('endDate', val)}
          />
        )}
      </div>

      <div className="flex items-center px-2">
        <input
          type="checkbox"
          id={`current-${exp.id}`}
          checked={exp.isCurrent}
          onChange={(e) => onUpdate('isCurrent', e.target.checked)}
          className="w-4 h-4 rounded border-brand-navy/20 text-brand-sage focus:ring-brand-sage"
        />
        <label
          htmlFor={`current-${exp.id}`}
          className="ml-2 text-xs font-bold text-brand-navy/60 cursor-pointer"
        >
          Poste actuel
        </label>
      </div>

      <textarea
        id={fieldId(exp.id, 'description')}
        aria-label="Description des missions"
        maxLength={5000}
        aria-invalid={errorFor('description') ? true : undefined}
        aria-describedby={
          errorFor('description') ? `${fieldId(exp.id, 'description')}-error` : undefined
        }
        className="w-full p-4 bg-brand-ivory/50 border border-brand-navy/5 rounded-2xl text-xs text-brand-navy/60 h-24 resize-none"
        placeholder="Description des missions..."
        value={exp.description}
        onChange={(e) => onUpdate('description', e.target.value)}
      />
      {errorFor('description') && (
        <p id={`${fieldId(exp.id, 'description')}-error`} className="px-2 text-sm text-danger">
          {errorFor('description')}
        </p>
      )}
    </div>
  </Card>
)
