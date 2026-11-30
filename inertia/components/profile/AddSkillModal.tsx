import { SKILL_LEVELS, skillLevelLabel } from '#shared/constants/skill_levels'
import React from 'react'
import type { Skill } from '../../types'
import Button from '../ui/Button'
import Card from '../ui/Card'
import Input from '../ui/Input'

interface AddSkillModalProps {
  skill: Skill
  onChange: (skill: Skill) => void
  onSubmit: () => void
  onClose: () => void
}

/** Modale d'ajout d'une compétence (nom + niveau de maîtrise). */
export const AddSkillModal: React.FC<AddSkillModalProps> = ({
  skill,
  onChange,
  onSubmit,
  onClose,
}) => (
  <div className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-brand-navy/60 backdrop-blur-sm animate-fadeIn">
    <Card className="w-full max-w-lg p-10 animate-slideUp relative">
      <Button
        onClick={onClose}
        variant="ghost"
        size="sm"
        className="absolute top-8 right-8 text-brand-navy/20 hover:text-brand-navy/60"
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M6 18L18 6M6 6l12 12"
          />
        </svg>
      </Button>

      <h2 className="text-2xl font-bold text-brand-navy mb-8 tracking-tight">
        Ajouter une Compétence
      </h2>

      <div className="space-y-8">
        <Input
          autoFocus
          label="Nom de la compétence"
          placeholder="Ex: Analyse Financière, Design UI, Python..."
          value={skill.name}
          onChange={(e) => onChange({ ...skill, name: e.target.value })}
        />

        <div className="space-y-4">
          <label className="text-[10px] font-bold text-brand-navy/40 uppercase tracking-widest px-2">
            Niveau de maîtrise
          </label>
          <div className="grid grid-cols-5 gap-2">
            {SKILL_LEVELS.map((lvl) => (
              <button
                key={lvl}
                onClick={() => onChange({ ...skill, level: lvl })}
                className={`h-12 rounded-xl flex items-center justify-center font-bold text-sm transition-all cursor-pointer disabled:cursor-not-allowed ${skill.level === lvl ? 'bg-brand-sage text-white shadow-lg shadow-brand-sage/20' : 'bg-brand-ivory text-brand-navy/40 hover:bg-brand-sage/10'}`}
              >
                {lvl}
              </button>
            ))}
          </div>
          <div className="text-center">
            <span className="text-[10px] font-bold text-brand-sage uppercase tracking-[0.2em]">
              {skillLevelLabel(skill.level) && `Niveau ${skillLevelLabel(skill.level)}`}
            </span>
          </div>
        </div>

        <Button
          onClick={onSubmit}
          disabled={!skill.name.trim()}
          className="w-full"
          size="lg"
          variant="emphasis"
        >
          Ajouter au profil
        </Button>
      </div>
    </Card>
  </div>
)
