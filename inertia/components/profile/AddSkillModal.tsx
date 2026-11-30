import { SKILL_LEVELS, skillLevelLabel } from '#shared/constants/skill_levels'
import React, { useId } from 'react'
import type { Skill } from '../../types'
import Button from '../ui/Button'
import Input from '../ui/Input'
import { Modal } from '../ui/Modal'

interface AddSkillModalProps {
  skill: Skill
  onChange: (skill: Skill) => void
  onSubmit: () => void
  onClose: () => void
  /** Message d'erreur affiché en ligne (ex. compétence déjà présente). */
  error?: string | null
}

/** Modale d'ajout d'une compétence (nom + niveau de maîtrise). */
export const AddSkillModal: React.FC<AddSkillModalProps> = ({
  skill,
  onChange,
  onSubmit,
  onClose,
  error,
}) => {
  const levelLabelId = useId()
  const currentLabel = skillLevelLabel(skill.level)

  return (
    <Modal open onClose={onClose} title="Ajouter une compétence">
      <div className="space-y-8">
        <Input
          data-autofocus
          label="Nom de la compétence"
          placeholder="Ex: Analyse Financière, Design UI, Python..."
          value={skill.name}
          onChange={(e) => onChange({ ...skill, name: e.target.value })}
        />

        <div className="space-y-4">
          <p id={levelLabelId} className="text-sm font-bold text-muted">
            Niveau de maîtrise
          </p>
          <div role="group" aria-labelledby={levelLabelId} className="grid grid-cols-5 gap-2">
            {SKILL_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                aria-pressed={skill.level === lvl}
                aria-label={`${lvl} — ${skillLevelLabel(lvl)}`}
                onClick={() => onChange({ ...skill, level: lvl })}
                className={`h-12 rounded-xl flex items-center justify-center font-bold text-sm transition-all cursor-pointer ${skill.level === lvl ? 'bg-primary text-on-ink shadow-card' : 'bg-surface-soft text-muted hover:bg-accent-soft'}`}
              >
                {lvl}
              </button>
            ))}
          </div>
          {currentLabel && (
            <p className="text-center text-sm font-bold text-accent">Niveau {currentLabel}</p>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-bold text-danger">
            {error}
          </p>
        )}

        <Button onClick={onSubmit} disabled={!skill.name.trim()} className="w-full" size="lg">
          Ajouter au profil
        </Button>
      </div>
    </Modal>
  )
}
