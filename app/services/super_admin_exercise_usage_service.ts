import ExerciseResult from '#models/exercise_result'
import Organization from '#models/organization'
import { exerciceResultStatusValues } from '#shared/constants/exercises'
import type {
  ExerciseUsageParams,
  ExerciseUsageRow,
  OrganizationExerciseUsage,
} from '#shared/types/super_admin/exercise_usage'
import type { OrganizationOption } from '#shared/types/super_admin/lists'

/**
 * Usage des exercices par organisation pour le super admin (page et export CSV,
 * #181 : requêtes sorties de `SuperAdminController`). Seuls les exercices
 * terminés de la période comptent ; agrégats calculés en base.
 */
export class SuperAdminExerciseUsageService {
  /** Une ligne par (organisation, type d'exercice). */
  public async rows(params: ExerciseUsageParams): Promise<ExerciseUsageRow[]> {
    const query = ExerciseResult.query()
      .join('employees', 'employees.id', 'exercise_results.employee_id')
      .join('organizations', 'organizations.id', 'employees.organization_id')
      .where('exercise_results.status', exerciceResultStatusValues.COMPLETED)
      .where('exercise_results.date', '>=', params.from)
      .where('exercise_results.date', '<=', params.to)
      .select(
        'organizations.id as organizationId',
        'organizations.name as organizationName',
        'exercise_results.type as type'
      )
      .count('* as total')
      .groupBy('organizations.id', 'organizations.name', 'exercise_results.type')

    if (params.organizationId) query.where('organizations.id', params.organizationId)

    const rows = await query
    return rows.map((row) => ({
      organizationId: Number(row.$extras.organizationId),
      organizationName: String(row.$extras.organizationName ?? 'Inconnu'),
      type: String(row.type ?? row.$extras.type),
      total: Number(row.$extras.total ?? 0),
    }))
  }

  /** Totaux par organisation (par type et au global), triés par nom. */
  public async byOrganization(params: ExerciseUsageParams): Promise<OrganizationExerciseUsage[]> {
    const rows = await this.rows(params)
    const grouped = Map.groupBy(rows, (row) => row.organizationId)
    return [...grouped.values()]
      .map((orgRows) => ({
        id: orgRows[0].organizationId,
        name: orgRows[0].organizationName,
        totalsByType: orgRows.reduce<Record<string, number>>((totals, row) => {
          totals[row.type] = (totals[row.type] ?? 0) + row.total
          return totals
        }, {}),
        totalExercises: orgRows.reduce((sum, row) => sum + row.total, 0),
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Toutes les organisations, pour le filtre de la page. */
  public async organizationOptions(): Promise<OrganizationOption[]> {
    const organizations = await Organization.query().select('id', 'name').orderBy('name', 'asc')
    return organizations.map((org) => ({ id: org.id, name: org.name }))
  }

  /** Export CSV : `organization_id,organization_name,type,count`, noms échappés. */
  public toCsv(rows: ExerciseUsageRow[]): string {
    const header = ['organization_id', 'organization_name', 'type', 'count'].join(',')
    const lines = rows.map((row) => {
      const escapedName = `"${row.organizationName.replace(/"/g, '""')}"`
      return [row.organizationId, escapedName, row.type, row.total].join(',')
    })
    return [header, ...lines].join('\n')
  }
}
