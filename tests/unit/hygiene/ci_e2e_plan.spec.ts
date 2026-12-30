import { test } from '@japa/runner'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Garde de la matrice E2E (`scripts/ci_e2e_plan.mjs`, job `test-e2e` de la CI).
 *
 * La CI ne lance que les zones E2E (sous-dossiers de `tests/e2e/specs/`)
 * touchées par une PR, regroupées en quelques jobs. Deux façons de perdre un
 * spec sans qu'aucun job n'échoue, que ce test ferme :
 * - une zone que la matrice ne couvrirait pas (ou deux fois) ;
 * - un fichier partagé qui n'activerait aucune zone : par défaut, un fichier
 *   sans règle doit tout relancer.
 */

interface E2eJob {
  name: string
  projects: string
  weight: number
}

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))

const generatorUrl = new URL('../../../scripts/ci_e2e_plan.mjs', import.meta.url).href
const { AREA_RULES, areasOnDisk, buildE2eMatrix, impactedAreas, MAX_E2E_JOBS } = (await import(
  generatorUrl
)) as {
  AREA_RULES: Record<string, RegExp[]>
  MAX_E2E_JOBS: number
  areasOnDisk: () => string[]
  impactedAreas: (files: string[], areas?: string[]) => string[]
  buildE2eMatrix: (
    areas: string[],
    options?: { testsPerJob?: number; maxJobs?: number; weightOf?: (area: string) => number }
  ) => E2eJob[]
}

/** Réimplémenté ici (pas `areasOnDisk()`) : un scan cassé ne doit pas se valider lui-même. */
function areaDirectories(): string[] {
  return readdirSync(join(ROOT, 'tests/e2e/specs'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

function projectsOf(matrix: E2eJob[]): string[] {
  return matrix
    .flatMap((job) => job.projects.split(' '))
    .map((flag) => flag.replace('--project=', ''))
    .sort()
}

const AREAS = ['acces', 'auth', 'candidat', 'conseiller', 'public']

test.group('CI E2E | matrice par zone', () => {
  test('every spec directory is a known area with its own rules', ({ assert }) => {
    assert.deepEqual(areasOnDisk(), areaDirectories())
    for (const area of areaDirectories()) {
      assert.property(AREA_RULES, area, `zone ${area} sans entrée dans AREA_RULES`)
    }
  })

  test('the full matrix covers every area exactly once', ({ assert }) => {
    const areas = areaDirectories()
    assert.deepEqual(projectsOf(buildE2eMatrix(areas)), areas)
  })

  test('a shared or unknown file runs every area', ({ assert }) => {
    for (const file of [
      'app/services/notes_service.ts',
      'app/middleware/auth_middleware.ts',
      'inertia/components/ui/Button.tsx',
      'package.json',
      'tests/e2e/fixtures.ts',
      'tests/e2e/server/harness.ts',
      'tests/support/actors.ts',
      'un/fichier/inconnu.ts',
    ]) {
      assert.deepEqual(impactedAreas([file], AREAS), AREAS, file)
    }
  })

  test('files outside the browser journeys run nothing', ({ assert }) => {
    assert.deepEqual(
      impactedAreas(
        ['docs/E2E.md', 'tests/unit/foo.spec.ts', 'tests/functional/bar.spec.ts', 'Dockerfile'],
        AREAS
      ),
      []
    )
  })

  test('an area-specific file only runs its areas', ({ assert }) => {
    assert.deepEqual(impactedAreas(['inertia/components/marketing/Hero.tsx'], AREAS), ['public'])
    assert.deepEqual(impactedAreas(['tests/e2e/specs/auth/login.spec.ts'], AREAS), ['auth'])
    assert.deepEqual(impactedAreas(['inertia/components/exercises/DISCTool.tsx'], AREAS), [
      'candidat',
      'conseiller',
    ])
    // Zone sans dossier de specs : rien à lancer.
    assert.deepEqual(
      impactedAreas(
        ['inertia/pages/dashboard/admin/users/Index.tsx'],
        AREAS.filter((area) => area !== 'super-admin')
      ),
      []
    )
  })

  test('a job is only added per batch of tests, capped', ({ assert }) => {
    const weightOf = (weight: number) => () => weight
    assert.lengthOf(buildE2eMatrix(AREAS, { testsPerJob: 40, weightOf: weightOf(5) }), 1)
    assert.lengthOf(buildE2eMatrix(AREAS, { testsPerJob: 40, weightOf: weightOf(20) }), 3)
    assert.lengthOf(buildE2eMatrix(['public'], { testsPerJob: 1, weightOf: weightOf(99) }), 1)
    assert.lengthOf(buildE2eMatrix(AREAS, { testsPerJob: 1, weightOf: weightOf(99) }), MAX_E2E_JOBS)
    assert.deepEqual(buildE2eMatrix([]), [])
  })

  test('the workflow consumes the generated matrix', ({ assert }) => {
    const workflow = readFileSync(`${ROOT}.github/workflows/ci.yml`, 'utf8')
    assert.include(workflow, 'node scripts/ci_e2e_plan.mjs')
    assert.include(workflow, 'fromJson(needs.plan.outputs.e2e)')
    assert.notMatch(workflow, /--project=/, 'zone E2E écrite à la main dans le workflow')
  })
})
