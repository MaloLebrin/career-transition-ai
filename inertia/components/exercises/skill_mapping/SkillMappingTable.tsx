import type { SkillMappingRow } from '#shared/types/exercise/tool'
import React from 'react'
import Card from '../../ui/Card'

interface SkillMappingTableProps {
  rows: SkillMappingRow[]
  onUpdate: (id: string, field: keyof SkillMappingRow, value: string) => void
  onRemove: (id: string) => void
}

/** Étape 2 de la cartographie : lignes mission, activité et preuve, modifiables. */
export const SkillMappingTable: React.FC<SkillMappingTableProps> = ({
  rows,
  onUpdate,
  onRemove,
}) => (
  <Card className="overflow-hidden p-0">
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-100">
            <th className="p-8 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest w-[20%]">
              Mission
            </th>
            <th className="p-8 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest w-[25%]">
              Activité associée
            </th>
            <th className="p-8 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest w-[45%]">
              Réalisations / Preuves identifiées
            </th>
            <th className="p-8 w-[10%]"></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {rows.map((row) => (
            <tr key={row.id} className="group hover:bg-slate-50/50 transition-colors">
              <td className="p-6 align-top">
                <textarea
                  className="w-full bg-transparent border-none outline-none text-sm font-black text-slate-900 resize-none h-20"
                  value={row.mission}
                  onChange={(e) => onUpdate(row.id, 'mission', e.target.value)}
                  placeholder="Mission..."
                />
              </td>
              <td className="p-6 align-top border-l border-slate-50">
                <textarea
                  className="w-full bg-transparent border-none outline-none text-sm font-bold text-slate-500 resize-none h-20"
                  value={row.activity}
                  onChange={(e) => onUpdate(row.id, 'activity', e.target.value)}
                  placeholder="Activité..."
                />
              </td>
              <td className="p-6 align-top border-l border-slate-50">
                <textarea
                  placeholder="Preuve ou résultat..."
                  className="w-full bg-white border-2 border-slate-100 rounded-3xl p-5 text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-violet-500 min-h-[100px] resize-none transition-all shadow-inner"
                  value={row.proof}
                  onChange={(e) => onUpdate(row.id, 'proof', e.target.value)}
                />
              </td>
              <td className="p-6 align-middle text-right">
                <button
                  type="button"
                  aria-label="Supprimer la ligne"
                  onClick={() => onRemove(row.id)}
                  className="p-3 text-slate-200 hover:text-rose-500 opacity-0 transition-all focus-visible:opacity-100 group-hover:opacity-100 cursor-pointer disabled:cursor-not-allowed"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-4v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </Card>
)
