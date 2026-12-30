import type { EmployeeAdvisorFilter, EmployeeStatusFilter } from '#shared/constants/employee'
import type { ListParams, Paginated } from '#shared/types/pagination'

/** Paramètres de la liste des candidats d'un conseiller (`?page=&search=&status=&advisor=`). */
export interface EmployeeListParams extends ListParams {
  /** Statut ou groupe de statuts filtré ; `null` = tous. */
  status: EmployeeStatusFilter | null
  /** Conseiller de la fiche ; `null` = tous. Lu pour l'admin d'un cabinet seulement. */
  advisor: EmployeeAdvisorFilter | null
}

export interface EmployeeListPage<T> extends Paginated<T> {
  /** L'admin d'un cabinet voit le conseiller de chaque fiche et peut filtrer dessus (#230). */
  showsAdvisor: boolean
}
