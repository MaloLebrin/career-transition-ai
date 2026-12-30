import { useId } from 'react'
import { router } from '@inertiajs/react'

interface AdvisorNotesFieldProps {
  employeeId: string
  defaultValue?: string | null
}

/** Notes d'accompagnement libres du conseiller, enregistrées à la perte de focus. */
export function AdvisorNotesField({ employeeId, defaultValue }: AdvisorNotesFieldProps) {
  const titleId = useId()
  return (
    <div className="bg-brand-sage/5 p-8 rounded-[40px] border border-brand-sage/10 shadow-sm">
      <h3 id={titleId} className="text-sm font-bold text-brand-sage uppercase tracking-widest mb-4">
        Notes d'accompagnement
      </h3>
      <textarea
        aria-labelledby={titleId}
        className="w-full bg-white/50 border border-brand-sage/10 rounded-3xl p-6 text-sm min-h-[120px] outline-none focus:ring-2 focus:ring-brand-sage transition-all resize-none"
        defaultValue={defaultValue || ''}
        onBlur={(e) => {
          const value = e.target.value
          router.put(`/dashboard/conseiller/employees/${employeeId}`, {
            advisorNotes: value,
          })
        }}
      />
    </div>
  )
}
