import React from 'react'

interface LifeCurveReflectionQuestionProps {
  label: string
  value: string
  onChange: (v: string) => void
}

/** Question ouverte de l'étape d'analyse de la courbe de vie. */
export const LifeCurveReflectionQuestion: React.FC<LifeCurveReflectionQuestionProps> = ({
  label,
  value,
  onChange,
}) => (
  <div className="space-y-2">
    <label className="text-sm font-black text-slate-700 px-1">{label}</label>
    <textarea
      className="w-full p-4 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none text-slate-600 bg-slate-50 h-24 resize-none transition-all focus:bg-white"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
)
