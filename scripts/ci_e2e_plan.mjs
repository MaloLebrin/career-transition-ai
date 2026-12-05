/**
 * Génère la matrice du job `test-e2e` de la CI à partir des fichiers modifiés.
 *
 * Objectif : le moins de minutes facturées possible. Deux leviers, dans cet ordre :
 *
 * 1. **Ne lancer que les parties de l'app touchées.** Chaque sous-dossier de
 *    `tests/e2e/specs/` est une zone (un projet Playwright). Un fichier modifié
 *    active les zones de sa règle (`AREA_RULES`) ; un fichier qui n'en a aucune
 *    et n'est pas hors périmètre (`OUTSIDE_E2E`) active **toutes** les zones.
 *    Une règle manquante coûte donc des minutes, jamais un trou de couverture.
 * 2. **Regrouper les zones retenues dans le moins de jobs possible.** Chaque job
 *    paie un coût fixe (checkout, dépendances, navigateur, démarrage du serveur,
 *    préchauffage Vite : ~2 min, arrondies à la minute par GitHub). On n'ouvre
 *    un job de plus que par tranche de `TESTS_PER_JOB` tests, plafonné à
 *    `MAX_E2E_JOBS` ; les zones sont réparties par LPT sur le nombre de
 *    déclarations `test(...)` (proxy du temps), comme `ci_test_shards.mjs`.
 *
 * La matrice n'est jamais écrite à la main dans le workflow : zones et poids
 * sont relus sur le disque à chaque exécution (garde :
 * `tests/unit/hygiene/ci_e2e_plan.spec.ts`).
 *
 * Usage :
 *   git diff --name-only base HEAD | node scripts/ci_e2e_plan.mjs   # JSON (CI)
 *   node scripts/ci_e2e_plan.mjs --all                              # toutes les zones
 *   … --explain                                                     # tableau lisible
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** Au-delà, un job de plus ; en deçà, le coût fixe d'un job ne se rentabilise pas. */
export const TESTS_PER_JOB = 40
export const MAX_E2E_JOBS = 3

const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const SPECS_DIR = 'tests/e2e/specs'

/** `test(` et ses variantes (`test.skip(`…), pas `test.describe(` ni `test.extend(`. */
const TEST_DECLARATION =
  /^[ \t]*test(?!\.(?:describe|extend|use|beforeEach|afterEach|beforeAll|afterAll|step)\b)(?:\.[a-zA-Z]+)*\s*\(/gm

/**
 * Fichiers sans effet sur un parcours navigateur : ni zone ni « tout ». Les
 * autres suites de tests, la doc, l'image Docker et la pile de prod (couvertes
 * par leurs propres jobs).
 */
export const OUTSIDE_E2E = [
  /^docs\//,
  /\.mdc?$/,
  /^\.claude\//,
  /^\.cursor\//,
  /^LICENSE$/,
  /^tests\/(unit|integration|functional|inertia)\//,
  /^tests\/utils\//,
  /^vitest\.config\.ts$/,
  /^knip(\.server)?\.json$/,
  /^tsconfig\.inertia\.json$/,
  /^(Dockerfile|\.dockerignore|render\.yaml)$/,
  /^(docker|deploy)\//,
  /^scripts\/(?!ci_e2e_plan\.mjs$)/,
  /^database\/seeders\//,
  /^\.husky\//,
]

/**
 * Fichiers propres à une ou plusieurs zones. Tout ce qui n'est pas listé ici
 * (services, modèles, middlewares, `shared/`, `config/`, primitives `ui/`,
 * layouts, harnais E2E…) relance toutes les zones.
 *
 * Une zone peut figurer ici avant d'avoir son dossier de specs : elle est
 * ignorée tant que le dossier n'existe pas.
 */
export const AREA_RULES = {
  'public': [
    /^inertia\/pages\/(home|Journey|Methodology|Offer|Pricing|Cabinets|CabinetPricing|AboutUs|Contact|LegalNotice|PrivacyPolicy|Security|TermsOfSale|TermsOfService)\.tsx$/,
    /^inertia\/components\/(marketing|landing|seo)\//,
    /^start\/routes\/public\.ts$/,
    /^app\/controllers\/(contact_requests|robots|sitemap|health_checks)_controller\.ts$/,
  ],
  'auth': [
    /^inertia\/pages\/(Login|Register|RegisterCandidate)\.tsx$/,
    /^inertia\/pages\/(auth|onboarding)\//,
    /^inertia\/components\/auth\//,
    /^start\/routes\/(auth|onboarding)\.ts$/,
    /^app\/controllers\/(auth|onboarding|passwords|email_verification)_controller\.ts$/,
  ],
  'candidat': [
    /^inertia\/pages\/dashboard\/(candidat|employee|exercises|shared)\//,
    /^inertia\/components\/dashboard\/(employee|exercises)\//,
    /^inertia\/components\/dashboard\/(CandidateSidebar|EmployeeHome|EmailVerificationBanner)\.tsx$/,
    /^inertia\/components\/(exercises|profile|onboarding)\//,
    /^start\/routes\/dashboard\/candidat(\.ts|\/(education|experience)\.ts)$/,
    /^app\/controllers\/(candidat_onboarding|candidate_data|candidate_documents|educations|experiences|employee_skills|exercise_results|pdf_export_downloads)_controller\.ts$/,
  ],
  'conseiller': [
    /^inertia\/pages\/dashboard\/(conseiller|exercises|shared)\//,
    /^inertia\/pages\/dashboard\/(ConseillerExercise|ConseillerHome|EmployeeDetail|Employees|ExerciseResultDetail)\.tsx$/,
    /^inertia\/components\/dashboard\/(advisor|steps|exercises)\//,
    // Suivi des exports PDF : page `admin/jobs`, partagée avec le super admin.
    /^inertia\/pages\/dashboard\/admin\/jobs\//,
    /^inertia\/components\/dashboard\/(AdvisorSidebar|NotesSection|PlanStepItem|PlanStepsTimeline)\.tsx$/,
    /^inertia\/components\/(exercises|modals)\//,
    /^start\/routes\/dashboard\/conseiller(\.ts|\/employee\.ts)$/,
    /^app\/controllers\/(employees|notes|support_plan_steps|employee_syntheses|pdf_exports|pdf_export_downloads|exercise_results)_controller\.ts$/,
  ],
  'cabinet': [
    /^inertia\/pages\/dashboard\/conseiller\/settings\//,
    /^inertia\/components\/(settings|dashboard\/settings)\//,
    /^inertia\/components\/modals\//,
    /^start\/routes\/dashboard\/conseiller\/settings\.ts$/,
    /^app\/controllers\/(organization_team|organization_logos|organizations)_controller\.ts$/,
  ],
  'particulier': [
    /^inertia\/components\/dashboard\/b2c\//,
    /^inertia\/components\/chat\//,
    /^inertia\/pages\/dashboard\/candidat\/(billing|chat|expert)\//,
    /^inertia\/pages\/dashboard\/conseiller\/chat\//,
    /^start\/routes\/dashboard\/candidat\/(billing|chat|expert_requests)\.ts$/,
    /^start\/routes\/(dashboard\/conseiller\/chat|webhooks)\.ts$/,
    /^app\/controllers\/(billing|chat|expert_chat|expert_requests|stripe_webhooks)_controller\.ts$/,
  ],
  'super-admin': [
    /^inertia\/pages\/dashboard\/admin\//,
    /^inertia\/components\/dashboard\/admin\//,
    /^inertia\/components\/design-system\//,
    /^inertia\/components\/modals\//,
    /^start\/routes\/dashboard\/admin\//,
    /^app\/controllers\/(super_admin|super_admin_[a-z_]+|organizations)_controller\.ts$/,
  ],
  // Transverse (matrice d'accès, rate limiting, accessibilité) : aucune règle
  // propre, la zone tourne avec « tout » (middlewares, routes, layouts…).
  'acces': [],
}

/** Zones = sous-dossiers de `tests/e2e/specs/` (comme les projets de playwright.config.ts). */
export function areasOnDisk() {
  return readdirSync(join(ROOT, SPECS_DIR), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

/** Nombre de tests déclarés dans la zone ; au moins 1 pour qu'aucune zone ne pèse zéro. */
export function weightOf(area) {
  const dir = join(ROOT, SPECS_DIR, area)
  const count = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.spec.ts'))
    .map((entry) => relative(ROOT, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .reduce(
      (sum, file) =>
        sum + (readFileSync(join(ROOT, file), 'utf8').match(TEST_DECLARATION)?.length ?? 0),
      0
    )
  return Math.max(count, 1)
}

/**
 * Zones touchées par une liste de fichiers modifiés. Un spec E2E active sa
 * zone ; un fichier hors périmètre n'active rien ; un fichier sans règle
 * active tout.
 */
export function impactedAreas(changedFiles, areas = areasOnDisk()) {
  const impacted = new Set()
  for (const file of changedFiles.map((line) => line.trim()).filter(Boolean)) {
    const ownArea = file.match(new RegExp(`^${SPECS_DIR}/([^/]+)/`))?.[1]
    if (ownArea && areas.includes(ownArea)) {
      impacted.add(ownArea)
      continue
    }
    if (OUTSIDE_E2E.some((pattern) => pattern.test(file))) continue
    const matched = Object.entries(AREA_RULES)
      .filter(([, patterns]) => patterns.some((pattern) => pattern.test(file)))
      .map(([area]) => area)
    if (matched.length === 0) return [...areas]
    for (const area of matched) if (areas.includes(area)) impacted.add(area)
  }
  return areas.filter((area) => impacted.has(area))
}

/**
 * Répartit les zones en jobs (LPT). Nombre de jobs : une tranche de
 * `TESTS_PER_JOB` tests chacun, entre 1 et `MAX_E2E_JOBS`, jamais plus que de
 * zones. Aucune zone retenue → matrice vide (le job est sauté).
 */
export function buildE2eMatrix(areas, options = {}) {
  const testsPerJob = options.testsPerJob ?? TESTS_PER_JOB
  const maxJobs = options.maxJobs ?? MAX_E2E_JOBS
  if (areas.length === 0) return []

  const weighted = areas
    .map((area) => ({ area, weight: options.weightOf?.(area) ?? weightOf(area) }))
    .sort((a, b) => b.weight - a.weight || a.area.localeCompare(b.area))
  const total = weighted.reduce((sum, { weight }) => sum + weight, 0)
  const jobCount = Math.max(1, Math.min(maxJobs, areas.length, Math.ceil(total / testsPerJob)))
  const bins = Array.from({ length: jobCount }, () => ({ areas: [], weight: 0 }))

  for (const { area, weight } of weighted) {
    const lightest = bins.reduce((min, bin) => (bin.weight < min.weight ? bin : min), bins[0])
    lightest.areas.push(area)
    lightest.weight += weight
  }

  return bins.map((bin) => {
    const sorted = bin.areas.sort()
    return {
      name: sorted.join(' + '),
      projects: sorted.map((area) => `--project=${area}`).join(' '),
      weight: bin.weight,
    }
  })
}

function readStdin() {
  try {
    return readFileSync(0, 'utf8')
  } catch {
    return ''
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const areas = process.argv.includes('--all')
    ? areasOnDisk()
    : impactedAreas(readStdin().split('\n'))
  const matrix = buildE2eMatrix(areas)

  if (process.argv.includes('--explain')) {
    const total = matrix.reduce((sum, job) => sum + job.weight, 0)
    console.log(
      matrix.length === 0
        ? 'Aucune zone E2E touchée : job test-e2e sauté.'
        : `${areas.length} zone(s) sur ${areasOnDisk().length}, ${total} tests, ${matrix.length} job(s)`
    )
    for (const job of matrix) {
      console.log(`  ${job.name.padEnd(40)} ${String(job.weight).padStart(4)} tests`)
    }
  } else {
    console.log(JSON.stringify(matrix.map(({ name, projects }) => ({ name, projects }))))
  }
}
