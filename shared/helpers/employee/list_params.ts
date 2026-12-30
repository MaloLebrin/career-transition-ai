import {
  employeeAdvisorFilterValues,
  employeeStatusFilterValues,
  type EmployeeAdvisorFilter,
  type EmployeeStatusFilter,
} from '#shared/constants/employee'
import { parseListParams } from '#shared/helpers/pagination'
import type { EmployeeListParams } from '#shared/types/employee/list'

/** `?page=&search=&status=&advisor=` de la liste des candidats ; valeur inconnue ignorée. */
export function parseEmployeeListParams(qs: Record<string, unknown>): EmployeeListParams {
  const status = employeeStatusFilterValues.includes(qs.status as EmployeeStatusFilter)
    ? (qs.status as EmployeeStatusFilter)
    : null
  const advisor = employeeAdvisorFilterValues.includes(qs.advisor as EmployeeAdvisorFilter)
    ? (qs.advisor as EmployeeAdvisorFilter)
    : null
  return { ...parseListParams(qs), status, advisor }
}
