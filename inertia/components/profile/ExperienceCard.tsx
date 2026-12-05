import React from 'react'
import type { Experience } from '../../types'
import Button from '../ui/Button'
import Card from '../ui/Card'
import DatePicker from '../ui/DatePicker'
import Input from '../ui/Input'

interface ExperienceCardProps {
  experience: Experience
  onUpdate: (field: keyof Experience, value: string | boolean) => void
  onRemove: () => void
}

/** Carte éditable d'une expérience professionnelle. */
export const ExperienceCard: React.FC<ExperienceCardProps> = ({
  experience: exp,
  onUpdate,
  onRemove,
}) => (
  <Card className="p-6 relative group">
    <Button
      onClick={onRemove}
      variant="ghost"
      size="sm"
      className="absolute top-4 right-4 text-brand-navy/20 hover:text-rose-500"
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
        label="Intitulé"
        value={exp.title}
        onChange={(e) => onUpdate('title', e.target.value)}
      />
      <div className="grid grid-cols-2 gap-4">
        <Input
          label="Entreprise"
          value={exp.company}
          onChange={(e) => onUpdate('company', e.target.value)}
        />
        <div className="space-y-1">
          <label htmlFor={`type-${exp.id}`} className="text-sm font-bold text-muted px-2">
            Type de poste
          </label>
          <select
            id={`type-${exp.id}`}
            className="w-full p-4 bg-white border border-brand-navy/10 rounded-2xl outline-none focus:ring-2 focus:ring-brand-sage focus:border-brand-sage font-bold transition-all text-sm h-[54px]"
            value={exp.type || 'CDI'}
            onChange={(e) => onUpdate('type', e.target.value)}
          >
            <option value="CDI">CDI</option>
            <option value="CDD">CDD</option>
            <option value="Alternance">Alternance</option>
            <option value="Freelance">Freelance</option>
            <option value="Stage">Stage</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <DatePicker
          label="Début"
          type="month"
          value={exp.startDate}
          onChange={(val) => onUpdate('startDate', val)}
        />
        {!exp.isCurrent && (
          <DatePicker
            label="Fin"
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
        className="w-full p-4 bg-brand-ivory/50 border border-brand-navy/5 rounded-2xl text-xs text-brand-navy/60 h-24 resize-none"
        placeholder="Description des missions..."
        value={exp.description}
        onChange={(e) => onUpdate('description', e.target.value)}
      />
    </div>
  </Card>
)
