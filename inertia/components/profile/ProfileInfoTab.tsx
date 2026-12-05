import React from 'react'
import Card from '../ui/Card'
import Input from '../ui/Input'

export interface ProfileInfoFields {
  name: string
  currentRole: string
  targetRole?: string
  summary?: string
}

interface ProfileInfoTabProps {
  values: ProfileInfoFields
  onChange: (patch: Partial<ProfileInfoFields>) => void
}

/** Onglet « Infos générales » : identité, postes et présentation. */
export const ProfileInfoTab: React.FC<ProfileInfoTabProps> = ({ values, onChange }) => (
  <div className="grid grid-cols-1 gap-8 animate-slideUp">
    <div className="space-y-6">
      <Card className="p-8">
        <div className="w-20 h-20 bg-brand-sage/10 rounded-3xl flex items-center justify-center text-brand-sage font-bold text-2xl mx-auto mb-6">
          {values.name[0]}
        </div>
        <div className="space-y-4">
          <Input
            label="Nom complet"
            value={values.name}
            onChange={(e) => onChange({ name: e.target.value })}
          />
          <Input
            label="Poste actuel"
            value={values.currentRole}
            onChange={(e) => onChange({ currentRole: e.target.value })}
          />
          <Input
            label="Cible professionnelle"
            value={values.targetRole}
            onChange={(e) => onChange({ targetRole: e.target.value })}
          />
        </div>
      </Card>
    </div>
    <div className="space-y-6">
      <Card className="p-8">
        <label htmlFor="profile-summary" className="block text-sm font-bold text-muted mb-4">
          À propos de moi
        </label>
        <textarea
          id="profile-summary"
          className="w-full p-6 bg-brand-ivory/50 border border-brand-navy/5 rounded-3xl outline-none focus:ring-2 focus:ring-brand-sage focus:border-brand-sage font-medium text-brand-navy/70 text-sm h-64 resize-none transition-all focus:bg-white"
          value={values.summary}
          onChange={(e) => onChange({ summary: e.target.value })}
          placeholder="Décrivez votre parcours, vos aspirations et ce qui vous anime..."
        />
      </Card>
    </div>
  </div>
)
