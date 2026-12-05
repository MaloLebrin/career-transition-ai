import { SKILL_LEVELS, skillLevelLabel } from '#shared/constants/skill_levels'
import React from 'react'
import type { Skill } from '../../types'
import Button from '../ui/Button'
import Card from '../ui/Card'

interface ProfileSkillsTabProps {
  skills: Skill[]
  onAddClick: () => void
  onLevelChange: (name: string, level: number) => void
  onRemove: (name: string) => void
}

/** Onglet « Compétences » : niveau de maîtrise de chaque compétence. */
export const ProfileSkillsTab: React.FC<ProfileSkillsTabProps> = ({
  skills,
  onAddClick,
  onLevelChange,
  onRemove,
}) => (
  <Card className="p-8 animate-slideUp">
    <div className="flex justify-between items-center mb-10">
      <h3 className="text-xl font-bold text-brand-navy">Compétences & Maîtrise</h3>
      <Button onClick={onAddClick} size="sm" variant="primary">
        + Ajouter une compétence
      </Button>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
      {skills.map((skill) => (
        <Card key={skill.name} className="p-6 bg-brand-ivory/50 group relative">
          <Button
            onClick={() => onRemove(skill.name)}
            aria-label={`Retirer ${skill.name}`}
            variant="ghost"
            size="sm"
            className="absolute top-4 right-4 text-brand-navy/20 hover:text-rose-500 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </Button>
          <div className="mb-4">
            <div className="text-sm font-bold text-brand-navy mb-1">{skill.name}</div>
            <div className="text-[10px] font-bold text-brand-sage uppercase tracking-widest">
              {skillLevelLabel(skill.level)}
            </div>
          </div>
          <div className="flex gap-1.5">
            {SKILL_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                aria-pressed={skill.level === lvl}
                aria-label={`${skill.name} : niveau ${lvl} — ${skillLevelLabel(lvl)}`}
                onClick={() => onLevelChange(skill.name, lvl)}
                className={`h-2 grow rounded-full transition-all cursor-pointer disabled:cursor-not-allowed ${lvl <= skill.level ? 'bg-brand-sage' : 'bg-brand-navy/10'}`}
              />
            ))}
          </div>
        </Card>
      ))}
      {skills.length === 0 && (
        <div className="col-span-full py-20 text-center text-brand-navy/20 border-2 border-dashed border-brand-navy/5 rounded-[40px]">
          Identifiez vos forces professionnelles
        </div>
      )}
    </div>
  </Card>
)
