import { FOREIGN_KEY_INDEXES } from '#database/migrations/1791000001760_add_foreign_key_indexes'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

/**
 * Index des clés étrangères (#176) : la migration les a bien posés, avec les
 * colonnes attendues (le schéma de test est migré par `tests/bootstrap.ts`).
 */
test.group('Migration — index des clés étrangères (#176)', () => {
  test('chaque index existe sur la bonne table, dans l’ordre des colonnes', async ({ assert }) => {
    const result = await db.rawQuery(
      `SELECT tablename, indexname, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = ANY(?)`,
      [FOREIGN_KEY_INDEXES.map(({ name }) => name)]
    )
    const byName = new Map<string, { tablename: string; indexdef: string }>(
      result.rows.map((row: { indexname: string; tablename: string; indexdef: string }) => [
        row.indexname,
        row,
      ])
    )

    for (const { table, columns, name } of FOREIGN_KEY_INDEXES) {
      const row = byName.get(name)
      assert.exists(row, `index ${name} absent`)
      assert.equal(row!.tablename, table)
      assert.include(row!.indexdef, `(${columns.join(', ')})`)
    }
  })

  test('les lectures de fiche par organisation et par conseiller utilisent un index', async ({
    assert,
  }) => {
    // Petites tables de test : sans `enable_seqscan = off`, le planificateur
    // préfère toujours le parcours séquentiel.
    await db.transaction(async (trx) => {
      await trx.rawQuery('SET LOCAL enable_seqscan = off')
      const plan = async (sql: string) => {
        const result = await trx.rawQuery(`EXPLAIN ${sql}`)
        return result.rows.map((row: { 'QUERY PLAN': string }) => row['QUERY PLAN']).join('\n')
      }

      assert.include(
        await plan('SELECT id FROM employees WHERE organization_id = 1'),
        'employees_organization_account_type_created_at_index'
      )
      assert.include(
        await plan('SELECT id FROM employees WHERE advisor_id = 1'),
        'employees_advisor_id_index'
      )
      assert.include(
        await plan('SELECT id FROM exercise_results WHERE employee_id = 1'),
        'exercise_results_employee_id_type_index'
      )
    })
  })
})
