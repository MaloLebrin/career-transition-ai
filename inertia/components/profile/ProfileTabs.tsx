import React from 'react'

export type ProfileTab = 'info' | 'exp' | 'skills'

const TABS: { id: ProfileTab; label: string }[] = [
  { id: 'info', label: 'Infos Générales' },
  { id: 'exp', label: 'Expériences & Études' },
  { id: 'skills', label: 'Compétences' },
]

interface ProfileTabsProps {
  activeTab: ProfileTab
  onChange: (tab: ProfileTab) => void
}

/** Barre d'onglets du profil carrière. */
export const ProfileTabs: React.FC<ProfileTabsProps> = ({ activeTab, onChange }) => (
  <div className="flex bg-white p-1.5 rounded-2xl border border-brand-navy/5 mb-8 overflow-x-auto no-scrollbar">
    {TABS.map((tab) => (
      <button
        key={tab.id}
        onClick={() => onChange(tab.id)}
        className={`flex-shrink-0 px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer disabled:cursor-not-allowed ${activeTab === tab.id ? 'bg-slate-900 text-white shadow-lg' : 'text-slate-400 hover:text-slate-600'}`}
      >
        {tab.label}
      </button>
    ))}
  </div>
)
