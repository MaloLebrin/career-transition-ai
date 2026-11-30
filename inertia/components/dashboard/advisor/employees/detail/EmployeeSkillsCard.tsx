import Card from '~/components/ui/Card'
import type { Skill } from '~/types'

interface EmployeeSkillsCardProps {
  skills: Skill[]
}

/** Compétences du candidat avec leur niveau (sur 5). */
export function EmployeeSkillsCard({ skills }: EmployeeSkillsCardProps) {
  return (
    <Card className="p-8">
      <h3 className="text-sm font-bold text-brand-navy/40 uppercase tracking-widest mb-6">
        Expertises détectées
      </h3>
      <div className="space-y-5">
        {skills.map((s, i) => (
          <div key={i} className="space-y-1.5">
            <div className="flex justify-between items-baseline">
              <span className="text-[10px] font-bold text-brand-navy uppercase">{s.name}</span>
              <span className="text-[9px] font-bold text-brand-sage">{s.level}/5</span>
            </div>
            <div className="h-1 bg-brand-navy/5 rounded-full w-full">
              <div
                className="h-full bg-emerald-500 rounded-full"
                style={{ width: `${(s.level / 5) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}
