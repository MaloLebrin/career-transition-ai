import {
  EMPLOYEE_ADVISOR_FILTERS,
  EMPLOYEE_STATUS_TRANSLATIONS,
  EMPLOYEE_STATUS_FILTERS,
  EMPLOYEES_STATUS,
  type EmployeeAdvisorFilter,
  type EmployeeStatusFilter,
} from '#shared/constants/employee'
import type { PaginationMeta } from '#shared/types/pagination'
import { Head } from '@inertiajs/react'
import { useState } from 'react'
import { EmployeesTable } from '~/components/dashboard/advisor/employees/EmployeesTable'
import DashboardLayout from '~/components/dashboard/DashboardLayout'
import { AddEmployeeModal } from '~/components/modals/AddEmployeeModal'
import Button from '~/components/ui/Button'
import Input from '~/components/ui/Input'
import { Pagination } from '~/components/ui/Pagination'
import SelectField, { type SelectFieldOption } from '~/components/ui/SelectField'
import { useServerList } from '~/hooks/use_server_list'
import type { Employee } from '~/types/employee'

interface DashboardEmployeesProps {
  employees: Employee[]
  pagination: PaginationMeta
  filters: {
    search: string
    status: EmployeeStatusFilter | 'all'
    /** `null` : pas de filtre par conseiller, réservé à l'admin du cabinet (#230). */
    advisor: EmployeeAdvisorFilter | 'all' | null
  }
}

const LIST_PATH = '/dashboard/conseiller/employees'
const LIST_ONLY = ['employees']

const STATUS_OPTIONS: SelectFieldOption<EmployeeStatusFilter | 'all'>[] = [
  { value: 'all', label: 'Tous les statuts' },
  { value: EMPLOYEE_STATUS_FILTERS.UNARCHIVED, label: 'Hors archivés' },
  { value: EMPLOYEES_STATUS.ACTIVE, label: EMPLOYEE_STATUS_TRANSLATIONS[EMPLOYEES_STATUS.ACTIVE] },
  {
    value: EMPLOYEES_STATUS.ONBOARDING,
    label: EMPLOYEE_STATUS_TRANSLATIONS[EMPLOYEES_STATUS.ONBOARDING],
  },
  {
    value: EMPLOYEES_STATUS.ON_HOLD,
    label: EMPLOYEE_STATUS_TRANSLATIONS[EMPLOYEES_STATUS.ON_HOLD],
  },
  {
    value: EMPLOYEES_STATUS.COMPLETED,
    label: EMPLOYEE_STATUS_TRANSLATIONS[EMPLOYEES_STATUS.COMPLETED],
  },
  {
    value: EMPLOYEES_STATUS.ARCHIVED,
    label: EMPLOYEE_STATUS_TRANSLATIONS[EMPLOYEES_STATUS.ARCHIVED],
  },
]

const ADVISOR_OPTIONS: SelectFieldOption<EmployeeAdvisorFilter | 'all'>[] = [
  { value: 'all', label: 'Tous les candidats' },
  { value: EMPLOYEE_ADVISOR_FILTERS.MINE, label: 'Mes candidats' },
  { value: EMPLOYEE_ADVISOR_FILTERS.UNASSIGNED, label: 'Sans conseiller actif' },
]

export default function DashboardEmployees({
  employees,
  pagination,
  filters,
}: DashboardEmployeesProps) {
  const { values, setSearch, setFilter, goToPage } = useServerList(
    LIST_PATH,
    { search: filters.search, status: filters.status, advisor: filters.advisor ?? 'all' },
    LIST_ONLY
  )
  const [addOpen, setAddOpen] = useState(false)
  const showsAdvisor = filters.advisor !== null
  const hasFilters =
    filters.search !== '' ||
    filters.status !== 'all' ||
    (filters.advisor !== null && filters.advisor !== 'all')

  return (
    <>
      <Head title="Candidats" />
      <DashboardLayout>
        <div className="space-y-8 animate-fadeIn">
          {addOpen && <AddEmployeeModal onClose={() => setAddOpen(false)} />}

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-[10px] font-bold text-brand-navy/40 uppercase tracking-[0.25em]">
                Dashboard conseiller
              </p>
              <h1 className="text-3xl font-bold text-brand-navy tracking-tight">
                Candidats{' '}
                <span className="text-brand-navy/30 font-medium text-2xl">
                  ({pagination.total})
                </span>
              </h1>
              <p className="text-brand-navy/60 text-sm font-medium">
                Cliquez sur une ligne pour accéder à la fiche du candidat.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto sm:items-center">
              <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
                + Nouveau candidat
              </Button>
              <Input
                value={values.search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par nom ou email…"
                type="search"
              />
              {showsAdvisor && (
                <SelectField<EmployeeAdvisorFilter | 'all'>
                  aria-label="Filtrer par conseiller"
                  options={ADVISOR_OPTIONS}
                  value={values.advisor as EmployeeAdvisorFilter | 'all'}
                  onChange={(v) => setFilter('advisor', v)}
                  className="w-full sm:w-[200px] sm:shrink-0"
                />
              )}
              <SelectField<EmployeeStatusFilter | 'all'>
                aria-label="Filtrer par statut"
                options={STATUS_OPTIONS}
                value={values.status as EmployeeStatusFilter | 'all'}
                onChange={(v) => setFilter('status', v)}
                className="w-full sm:w-[200px] sm:shrink-0"
              />
            </div>
          </div>

          <EmployeesTable
            employees={employees}
            hasFilters={hasFilters}
            showsAdvisor={showsAdvisor}
          />
          <Pagination
            page={pagination.page}
            lastPage={pagination.lastPage}
            onPageChange={goToPage}
          />
        </div>
      </DashboardLayout>
    </>
  )
}
