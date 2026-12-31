import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'
import { readdir, readFile } from 'node:fs/promises'

/**
 * Garde « contrôleurs fins » (CLAUDE.md, `.claude/rules/thin-controllers-domain-errors.mdc`).
 *
 * Les accès Lucid vont dans `app/services/`, sans exception : la dette figée par
 * les anciennes lignes de base (#181) est soldée (#245). Ne pas en réintroduire.
 *
 * Deux compteurs, pour un message d'échec précis :
 * - `QUERY_PATTERN` : les `.query(` (constructeur de requête) ;
 * - `LUCID_PATTERN` : les autres accès Lucid — méthodes statiques d'un modèle
 *   (`Model.find*`, `Model.create*`, `firstOrCreate`, `updateOrCreate`…),
 *   écritures d'instance (`.save()`, `.delete()`, `.refresh()`) et chargements
 *   de relations (`load*`, `preload`, `related`).
 */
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

function offenders(sources: Array<[string, string]>, pattern: RegExp): string[] {
  return sources
    .map(([file, source]) => ({ file, count: countMatches(source, pattern) }))
    .filter(({ count }) => count > 0)
    .map(({ file, count }) => `${file} : ${count}`)
}

const GUARDS = [
  { label: '`.query(`', pattern: QUERY_PATTERN },
  { label: 'accès Lucid hors `.query(`', pattern: LUCID_PATTERN },
]

test.group('Hygiène — contrôleurs fins', () => {
  test('les contrôleurs sont bien lus', async ({ assert }) => {
    const sources = await controllerSources()
    const files = sources.map(([file]) => file)
    assert.includeMembers(files, ['employees_controller.ts', 'exercise_results_controller.ts'])
  })

  for (const { label, pattern } of GUARDS) {
    test(`aucun accès Lucid dans un contrôleur (${label})`, async ({ assert }) => {
      assert.deepEqual(
        offenders(await controllerSources(), pattern),
        [],
        'Accès Lucid dans un contrôleur : le déplacer dans un service (app/services/)'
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
    assert.deepEqual(offenders([['widgets_controller.ts', source]], LUCID_PATTERN), [
      'widgets_controller.ts : 2',
    ])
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
