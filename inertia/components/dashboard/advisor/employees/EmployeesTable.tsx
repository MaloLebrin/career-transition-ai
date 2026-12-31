import { getProgress } from '#shared/helpers/employee/progress'
import { router } from '@inertiajs/react'
import { AccompanimentStatusBadge } from '~/components/dashboard/advisor/home/accompaniment/AccompanimentStatusBadge'
import AppLink from '~/components/ui/AppLink'
import Badge from '~/components/ui/Badge'
import type { Employee } from '~/types/employee'

interface EmployeesTableProps {
  employees: Employee[]
  /** Une recherche ou un filtre est actif : l'absence de résultat vient de lui, pas d'une liste vide. */
  hasFilters?: boolean
  /** Colonne « Conseiller », pour l'admin du cabinet qui voit toutes les fiches (#230). */
  showsAdvisor?: boolean
}

export function EmployeesTable({
  employees,
  hasFilters = false,
  showsAdvisor = false,
}: EmployeesTableProps) {
  return (
    <div className="bg-white rounded-3xl border border-brand-navy/5 overflow-x-auto shadow-sm">
      <table className="min-w-full divide-y divide-brand-navy/5 text-sm">
        <thead className="bg-brand-sage/5 border-b border-brand-sage/10">
          <tr>
            <th className="px-6 py-3 text-left text-[10px] font-bold text-muted uppercase tracking-widest">
              Candidat
            </th>
            {showsAdvisor && (
              <th className="px-6 py-3 text-left text-xs font-semibold text-muted">Conseiller</th>
            )}
            <th className="px-6 py-3 text-left text-[10px] font-bold text-muted uppercase tracking-widest">
              Rôle actuel
            </th>
            <th className="px-6 py-3 text-left text-[10px] font-bold text-muted uppercase tracking-widest">
              Objectif
            </th>
            <th className="px-6 py-3 text-left text-[10px] font-bold text-muted uppercase tracking-widest">
              Statut
            </th>
            <th className="px-6 py-3 text-left text-[10px] font-bold text-muted uppercase tracking-widest">
              Progression
            </th>
            <th className="px-6 py-3 text-left text-[10px] font-bold text-muted uppercase tracking-widest">
              Accompagné
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-navy/5">
          {employees.map((employee) => {
            const { completed, total, percent } = getProgress(employee.plan)
            const href = `/dashboard/conseiller/employees/${employee.id}`
            return (
              <tr
                key={employee.id}
                className="hover:bg-brand-ivory/60 transition-colors cursor-pointer"
                // Confort de la souris ; au clavier et au lecteur d'écran, le lien du nom suffit.
                onClick={() => router.visit(href)}
              >
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-brand-navy/10 text-brand-navy flex items-center justify-center font-bold text-xs shrink-0">
                      {employee.name[0]?.toUpperCase()}
                    </div>
                    <div>
                      <AppLink
                        href={href}
                        // La ligne ouvre déjà la fiche : une seule visite, et Ctrl+clic reste au lien.
                        onClick={(event) => event.stopPropagation()}
                        className="rounded-sm font-bold text-ink leading-tight hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        {employee.name}
                      </AppLink>
                      <p className="text-[10px] text-muted mt-0.5">{employee.email}</p>
                    </div>
                  </div>
                </td>
                {showsAdvisor && (
                  <td className="px-6 py-4 text-xs text-ink">
                    {employee.advisor?.active ? (
                      employee.advisor.name
                    ) : (
                      <Badge variant="warning">
                        {employee.advisor
                          ? `${employee.advisor.name} (inactif)`
                          : 'Sans conseiller'}
                      </Badge>
                    )}
                  </td>
                )}
                <td className="px-6 py-4 text-xs text-brand-navy/70">{employee.currentRole}</td>
                <td className="px-6 py-4 text-xs text-brand-navy/70">
                  {employee.targetRole ?? <span className="text-muted">—</span>}
                </td>
                <td className="px-6 py-4">
                  <AccompanimentStatusBadge status={employee.status} />
                </td>
                <td className="px-6 py-4 min-w-[140px]">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-brand-navy/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand-sage transition-all"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-muted font-medium whitespace-nowrap">
                      {completed}/{total}
                    </span>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <span
                    className={`inline-flex text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-lg ${
                      employee.onboarded
                        ? 'bg-brand-sage/15 text-brand-sage'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {employee.onboarded ? 'Oui' : 'En attente'}
                  </span>
                </td>
              </tr>
            )
          })}
          {employees.length === 0 && (
            <tr>
              <td
                className="px-6 py-10 text-center text-xs font-medium text-muted"
                colSpan={showsAdvisor ? 7 : 6}
              >
                {hasFilters
                  ? 'Aucun candidat ne correspond à vos critères de recherche.'
                  : 'Aucun candidat pour le moment. Créez votre premier candidat !'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
