import type { LifeCurvePoint } from '#shared/types/exercise/tool'
import React from 'react'
import Button from '../../ui/Button'

interface LifeCurvePointFormProps {
  newPoint: LifeCurvePoint
  onChange: (point: LifeCurvePoint) => void
  onAdd: () => void
  points: LifeCurvePoint[]
  onRemove: (index: number) => void
}

/** Panneau de saisie des points clés de la courbe de vie, avec leur liste. */
export const LifeCurvePointForm: React.FC<LifeCurvePointFormProps> = ({
  newPoint,
  onChange,
  onAdd,
  points,
  onRemove,
}) => (
  <div className="lg:col-span-1 space-y-6 bg-slate-50 p-6 rounded-[32px] border border-slate-100 h-fit">
    <h4 className="text-[10px] font-black text-muted uppercase tracking-widest px-2 mb-4">
      Ajouter un point clé
    </h4>

    <div className="space-y-4">
      <div>
        <label
          htmlFor="life-curve-year"
          className="block text-[10px] font-black text-slate-500 uppercase mb-1 px-1"
        >
          Année
        </label>
        <input
          id="life-curve-year"
          type="number"
          className="w-full p-3 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
          value={newPoint.year}
          onChange={(e) => onChange({ ...newPoint, year: parseInt(e.target.value) })}
        />
      </div>
      <div>
        <label
          htmlFor="life-curve-label"
          className="block text-[10px] font-black text-slate-500 uppercase mb-1 px-1"
        >
          Événement / Période
        </label>
        <input
          id="life-curve-label"
          placeholder="Ex: Premier poste chez..."
          className="w-full p-3 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
          value={newPoint.label}
          onChange={(e) => onChange({ ...newPoint, label: e.target.value })}
        />
      </div>
      <div>
        <div className="flex justify-between items-center mb-1 px-1">
          <label
            htmlFor="life-curve-satisfaction"
            className="text-[10px] font-black text-slate-500 uppercase"
          >
            Satisfaction
          </label>
          <span className="text-xs font-black text-indigo-600">{newPoint.satisfaction}/10</span>
        </div>
        <input
          id="life-curve-satisfaction"
          type="range"
          min="0"
          max="10"
          className="w-full h-2 bg-white rounded-lg appearance-none cursor-pointer accent-indigo-600"
          value={newPoint.satisfaction}
          onChange={(e) => onChange({ ...newPoint, satisfaction: parseInt(e.target.value) })}
        />
      </div>
      <Button onClick={onAdd} className="w-full" variant="emphasis" size="sm">
        Ajouter au graphique
      </Button>
    </div>

    {points.length > 0 && (
      <div className="pt-6 border-t border-slate-200 space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
        {points.map((p, i) => (
          <div
            key={i}
            className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200 text-xs animate-slideUp"
          >
            <div className="truncate grow mr-2">
              <span className="font-black text-indigo-600 mr-2">{p.year}</span>
              <span className="font-bold text-slate-700">{p.label}</span>
            </div>
            <button
              type="button"
              aria-label={`Supprimer le point ${p.year} : ${p.label}`}
              onClick={() => onRemove(i)}
              className="text-muted-soft hover:text-danger cursor-pointer disabled:cursor-not-allowed"
            >
              <svg
                aria-hidden="true"
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        ))}
      </div>
    )}
  </div>
)
