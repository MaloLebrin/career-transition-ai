import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'
import { glob, readFile } from 'node:fs/promises'

/**
 * Garde du domaine public : le site est sur `jumpujob.fr`. L'ancien domaine ne
 * doit revenir ni dans le code (contact RGPD, expéditeurs par défaut), ni dans
 * les modèles d'environnement, ni dans la doc (hors changelog, historique).
 */
const GLOBS = [
  '{app,config,database,shared,start}/**/*.ts',
  'inertia/**/*.{ts,tsx}',
  'resources/**/*.edge',
  'docs/**/*.md',
]

const CONFIG_FILES = ['.env.example', '.env.production.example', 'deploy/.env.example']

const OLD_DOMAIN = /transitioncarriere\.fr/i

test.group('Hygiène — domaine public', () => {
  test("l'ancien domaine n'apparaît plus", async ({ assert }) => {
    const matches = await Promise.all(
      GLOBS.map((pattern) => Array.fromAsync(glob(pattern, { cwd: app.makePath() })))
    )
    const files = matches.flat().filter((file) => !file.startsWith('docs/changelog/'))
    assert.isAbove(files.length, 100)

    const checked = await Promise.all(
      [...files, ...CONFIG_FILES].map(async (file) => ({
        file,
        contents: await readFile(app.makePath(file), 'utf-8'),
      }))
    )
    const offenders = checked
      .filter(({ contents }) => OLD_DOMAIN.test(contents))
      .map(({ file }) => file)
    assert.deepEqual(offenders, [])
  })
})
