import { employeeStatusFilterValues, type EmployeeStatusFilter } from '#shared/constants/employee'
import { parseListParams } from '#shared/helpers/pagination'
import type { EmployeeListParams } from '#shared/types/employee/list'

/** `?page=&search=&status=` de la liste des candidats ; statut inconnu ignoré. */
export function parseEmployeeListParams(qs: Record<string, unknown>): EmployeeListParams {
  const status = employeeStatusFilterValues.includes(qs.status as EmployeeStatusFilter)
    ? (qs.status as EmployeeStatusFilter)
    : null
  return { ...parseListParams(qs), status }
}
