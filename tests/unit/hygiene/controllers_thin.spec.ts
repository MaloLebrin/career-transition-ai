import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'
import { readdir, readFile } from 'node:fs/promises'

/**
 * Garde « contrôleurs fins » (CLAUDE.md, `.claude/rules/thin-controllers-domain-errors.mdc`).
 *
 * Les accès Lucid vont dans `app/services/`. Un cliquet plutôt qu'une
 * interdiction : chaque contrôleur existant garde au plus son nombre actuel
 * d'accès, un nouveau contrôleur n'en a aucun. Quand un refactor fait baisser
 * un compte, baisser la ligne de base ici (ou retirer l'entrée) — ne jamais la
 * relever.
 *
 * Deux compteurs, deux lignes de base (#181) :
 * - `QUERY_BASELINE` : les `.query(` (constructeur de requête) ;
 * - `LUCID_BASELINE` : les autres accès Lucid — méthodes statiques d'un modèle
 *   (`Model.find*`, `Model.create*`, `firstOrCreate`, `updateOrCreate`…),
 *   écritures d'instance (`.save()`, `.delete()`, `.refresh()`) et chargements
 *   de relations (`load*`, `preload`, `related`).
 */
const QUERY_BASELINE: Record<string, number> = {
  'dashboard_controller.ts': 1,
  'employees_controller.ts': 14,
  'exercise_results_controller.ts': 4,
}

const LUCID_BASELINE: Record<string, number> = {
  'dashboard_controller.ts': 6,
  'employee_skills_controller.ts': 1,
  'employees_controller.ts': 28,
  'exercise_results_controller.ts': 8,
}

const QUERY_PATTERN = /\.query\(/g

/**
 * Un identifiant en PascalCase (un modèle importé) suivi d'une méthode statique
 * Lucid, ou une écriture/un chargement sur une instance. `Promise.all(`, les
 * constantes (`EXERCISE_LIST.find(`) et les services injectés
 * (`this.xService.create(`, en camelCase) ne comptent pas.
 */
const LUCID_PATTERN = new RegExp(
  [
    String.raw`\b(?!Promise\b)[A-Z][a-z]\w*\.(?:find\w*|create\w*|firstOr\w+|updateOr\w+|fetchOr\w+|truncate)\(`,
    String.raw`\.(?:save|delete|refresh)\(\)`,
    String.raw`\.(?:load\w*|preload|related)\(`,
  ].join('|'),
  'g'
)

function countMatches(source: string, pattern: RegExp): number {
  return source.match(pattern)?.length ?? 0
}

async function controllerSources(): Promise<Array<[string, string]>> {
  const dir = app.makePath('app/controllers')
  const entries = await readdir(dir, { recursive: true })
  return Promise.all(
    entries
      .filter((name) => name.endsWith('.ts'))
      .map(async (entry) => [entry, await readFile(`${dir}/${entry}`, 'utf8')] as [string, string])
  )
}

async function counts(pattern: RegExp): Promise<Record<string, number>> {
  const sources = await controllerSources()
  return Object.fromEntries(sources.map(([file, source]) => [file, countMatches(source, pattern)]))
}

function overBaseline(found: Record<string, number>, baseline: Record<string, number>) {
  return Object.entries(found)
    .filter(([file, count]) => count > (baseline[file] ?? 0))
    .map(([file, count]) => `${file} : ${count} > ${baseline[file] ?? 0}`)
}

function staleBaseline(found: Record<string, number>, baseline: Record<string, number>) {
  return Object.entries(baseline)
    .filter(([file, allowed]) => (found[file] ?? 0) < allowed)
    .map(([file, allowed]) => `${file} : ${found[file] ?? 0} < ${allowed}`)
}

const GUARDS = [
  { label: '`.query(`', pattern: QUERY_PATTERN, baseline: QUERY_BASELINE },
  { label: 'accès Lucid hors `.query(`', pattern: LUCID_PATTERN, baseline: LUCID_BASELINE },
]

test.group('Hygiène — contrôleurs fins', () => {
  for (const { label, pattern, baseline } of GUARDS) {
    test(`aucun contrôleur ne dépasse sa ligne de base (${label})`, async ({ assert }) => {
      assert.deepEqual(
        overBaseline(await counts(pattern), baseline),
        [],
        'Accès Lucid ajoutés dans un contrôleur : les déplacer dans un service (app/services/)'
      )
    })

    test(`la ligne de base ne garde pas de marge inutilisée (${label})`, async ({ assert }) => {
      assert.deepEqual(
        staleBaseline(await counts(pattern), baseline),
        [],
        'Baisser la ligne de base de ces contrôleurs dans ce spec'
      )
    })
  }
})

test.group('Hygiène — contrôleurs fins : détection', () => {
  test('un nouveau contrôleur qui appelle `Model.create` fait échouer la garde', ({ assert }) => {
    const source = `
      export default class WidgetsController {
        async store({ request }) {
          const widget = await Widget.create(request.all())
          await widget.load('owner')
          return widget
        }
      }`
    const found = { 'widgets_controller.ts': countMatches(source, LUCID_PATTERN) }

    assert.deepEqual(overBaseline(found, LUCID_BASELINE), ['widgets_controller.ts : 2 > 0'])
  })

  test('reconnaît les accès Lucid usuels', ({ assert }) => {
    const calls = [
      'User.find(1)',
      'User.findOrFail(1)',
      'User.findBy("email", e)',
      'Skill.firstOrCreate({}, {})',
      'Skill.updateOrCreate({}, {})',
      'Step.createMany([])',
      'await step.save()',
      'await step.delete()',
      'await step.refresh()',
      'organization.loadCount("users")',
      'employee.load("skills")',
      'query.preload("skills")',
      'employee.related("notes")',
    ]
    assert.deepEqual(
      calls.filter((call) => countMatches(call, LUCID_PATTERN) !== 1),
      []
    )
  })

  test('ignore les services injectés, les constantes et `Promise.all`', ({ assert }) => {
    const source = `
      const [a, b] = await Promise.all([x, y])
      const item = EXERCISE_LIST.find((e) => e.type === type)
      await this.notesService.create(user, payload)
      await this.employees.findForTeam(user, id)
      await this.supportPlanSteps.delete(user, id)`
    assert.equal(countMatches(source, LUCID_PATTERN), 0)
  })
})
