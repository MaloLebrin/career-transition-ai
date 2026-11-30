import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'
import { glob, readFile } from 'node:fs/promises'

/**
 * Garde du formatage des dates côté front.
 *
 * Les pages sont rendues une première fois par le serveur (SSR, fuseau du
 * conteneur, souvent UTC) puis hydratées dans le navigateur (fuseau de
 * l'utilisateur). Une date formatée sans fuseau explicite donne deux textes
 * différents : heures fausses et erreur d'hydratation React (relevé par la suite
 * E2E sur les notes et la page « Exports PDF »). Toute date passe donc par
 * `#shared/helpers/date` (`formatInAppTimeZone`, `formatSessionDate`…), qui
 * impose `APP_TIME_ZONE`.
 */
const FORBIDDEN = [
  { pattern: /\.toLocaleDateString\(/, label: 'toLocaleDateString(' },
  { pattern: /\.toLocaleTimeString\(/, label: 'toLocaleTimeString(' },
  { pattern: /\.toLocaleString\(\s*\)/, label: 'toLocaleString() sans locale' },
  { pattern: /new Date\([^)]*\)\.toLocaleString\(/, label: 'new Date(…).toLocaleString(' },
]

test.group('Hygiène — dates dans le fuseau de l’application', () => {
  test('aucun formatage de date sans fuseau dans inertia/', async ({ assert }) => {
    const offenders: string[] = []
    for await (const file of glob('inertia/**/*.{ts,tsx}', { cwd: app.makePath() })) {
      const contents = await readFile(app.makePath(file), 'utf-8')
      offenders.push(
        ...contents.split('\n').flatMap((line, index) => {
          const hit = FORBIDDEN.find(({ pattern }) => pattern.test(line))
          return hit ? [`${file}:${index + 1} (${hit.label})`] : []
        })
      )
    }
    assert.deepEqual(
      offenders,
      [],
      'formater les dates via #shared/helpers/date (fuseau APP_TIME_ZONE)'
    )
  })
})
