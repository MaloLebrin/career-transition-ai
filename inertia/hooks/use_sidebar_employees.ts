import type { SidebarEmployee, SidebarEmployees } from '#shared/types/advisor_home/advisor_home'
import { usePage } from '@inertiajs/react'
import { useMemo } from 'react'

const EMPTY: SidebarEmployees = { items: [], total: 0 }

/**
 * Candidats de la barre latérale du conseiller (prop partagée bornée
 * `sidebarEmployees`, #176), filtrés par nom côté client. `truncated` : le
 * serveur n'a envoyé qu'une partie du périmètre, la liste paginée a le reste.
 */
export function useSidebarEmployees(searchTerm: string = '') {
  const { props } = usePage<{ sidebarEmployees?: SidebarEmployees }>()
  const { items, total } = props.sidebarEmployees ?? EMPTY

  const filteredEmployees = useMemo<SidebarEmployee[]>(() => {
    const term = searchTerm.trim().toLocaleLowerCase('fr')
    if (!term) return items
    return items.filter((employee) => employee.name.toLocaleLowerCase('fr').includes(term))
  }, [items, searchTerm])

  return { employees: items, filteredEmployees, total, truncated: total > items.length }
}
