import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { MediaFactory } from '#database/factories/media_factory'
import { NoteFactory } from '#database/factories/note_factory'
import { PdfExportFactory } from '#database/factories/pdf_export_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import Employee from '#models/employee'
import { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import Organization from '#models/organization'
import type User from '#models/user'
import { employeeMediaOwner } from '#services/candidate_documents_service'
import { CloudinaryService } from '#services/cloudinary_service'
import { pdfExportKey, storePdf } from '#services/pdf_storage_service'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { EXERCICE_RESULTS_TYPES, exerciceResultStatusValues } from '#shared/constants/exercises'
import { NOTE_VISIBILITY } from '#shared/constants/note'
import { ORGANIZATION_MEMBER_PATHS } from '#shared/constants/organisation'
import { PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdmin,
  createAdvisor,
  createCandidate,
  createEmployeeFor,
  createPlatformOrganization,
  createUser,
} from '#tests/support/actors'
import { PDF_BYTES } from '#tests/support/documents'
import { restoreAiProvider, swapFakeAiProvider } from '#tests/support/fake_ai_provider'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import { assertPage } from '#tests/support/inertia_page'
import { truncateDb } from '#tests/utils/db'
import { countQueries } from '#tests/utils/query_counter'
import app from '@adonisjs/core/services/app'
import router from '@adonisjs/core/services/router'
import db from '@adonisjs/lucid/services/db'
import type { ApiClient } from '@japa/api-client'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { fakeMail, restoreMail } from './helpers.js'

/**
 * Périmètre du conseiller dans son cabinet (#230) : il n'atteint que ses
 * candidats, l'admin du cabinet les atteint tous. Le candidat d'un collègue
 * répond 404, comme celui d'une autre organisation.
 *
 * `ROUTES` est l'inventaire des routes conseiller qui prennent l'id d'une fiche :
 * le premier test échoue si une route est ajoutée sans y figurer.
 */
const PREFIX = '/dashboard/conseiller/employees/:id'

/** Fiche et ressources visées par l'inventaire. */
interface Target {
  employee: Employee
  stepId: number
  mediaId: number
  failedExportId: number
}

interface ScopedRoute {
  method: 'get' | 'post' | 'put' | 'delete'
  /** Motif tel que le routeur l'enregistre, sans `PREFIX`. */
  pattern: string
  body?: Record<string, unknown>
  /** Dépôt de fichier (multipart). */
  upload?: boolean
  /** Réservée à l'admin du cabinet : refusée au conseiller assigné par le middleware. */
  adminOnly?: boolean
  /** État de la fiche exigé par la route. */
  prepare?: (target: Target) => Promise<unknown>
}

const EXERCISES = [
  EXERCICE_RESULTS_TYPES.MOTIVATION,
  EXERCICE_RESULTS_TYPES.VALUES,
  EXERCICE_RESULTS_TYPES.PERSONALITY,
  EXERCICE_RESULTS_TYPES.LIFE_CURVE,
  EXERCICE_RESULTS_TYPES.TARGETING,
  EXERCICE_RESULTS_TYPES.DISC,
  EXERCICE_RESULTS_TYPES.SKILL_MAPPING,
  EXERCICE_RESULTS_TYPES.CIRCLE_OF_CONTROL,
]

const ROUTES: ScopedRoute[] = [
  { method: 'get', pattern: '' },
  { method: 'put', pattern: '', body: { targetRole: 'Formateur' } },
  { method: 'get', pattern: '/profile' },
  { method: 'get', pattern: '/dossier' },
  {
    method: 'post',
    pattern: '/onboarding/resend',
    prepare: ({ employee }) =>
      employee.merge({ onboarded: false, status: EMPLOYEES_STATUS.ONBOARDING }).save(),
  },
  {
    method: 'put',
    pattern: '/status',
    body: { status: EMPLOYEES_STATUS.ON_HOLD },
  },
  { method: 'post', pattern: '/archive' },
  {
    method: 'post',
    pattern: '/restore',
    prepare: ({ employee }) => employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save(),
  },
  { method: 'put', pattern: '/advisor', body: { toUserId: 1 }, adminOnly: true },
  { method: 'get', pattern: '/synthesis' },
  { method: 'put', pattern: '/synthesis', body: { expertNotesInternal: 'Suivi' } },
  { method: 'post', pattern: '/synthesis/share' },
  { method: 'post', pattern: '/synthesis/unshare' },
  { method: 'post', pattern: '/synthesis/pdf' },
  { method: 'post', pattern: '/synthesis/pdf/:exportId/retry' },
  { method: 'delete', pattern: '/synthesis/pdf/:exportId' },
  { method: 'get', pattern: '/steps/:stepId' },
  { method: 'post', pattern: '/steps', body: { title: 'Bilan' } },
  { method: 'put', pattern: '/steps/:stepId', body: { title: 'Bilan revu' } },
  { method: 'delete', pattern: '/steps/:stepId' },
  { method: 'get', pattern: '/steps/:stepId/calendar' },
  {
    method: 'put',
    pattern: '/steps/:stepId/appointment-status',
    body: { status: APPOINTMENTS_STATUSES.CANCELLED },
  },
  { method: 'post', pattern: '/steps/:stepId/complete' },
  { method: 'post', pattern: '/steps/:stepId/reopen' },
  { method: 'post', pattern: '/steps/:stepId/unlock' },
  { method: 'post', pattern: '/steps/:stepId/lock' },
  { method: 'post', pattern: '/documents', upload: true },
  { method: 'get', pattern: '/documents/:mediaId' },
  { method: 'delete', pattern: '/documents/:mediaId' },
  {
    method: 'post',
    pattern: '/notes',
    body: { content: 'Entretien', visibility: NOTE_VISIBILITY.PRIVATE },
  },
  { method: 'get', pattern: '/exercises/' },
  { method: 'get', pattern: '/exercises/results/:type' },
  { method: 'delete', pattern: '/exercises/results/:type' },
  { method: 'post', pattern: '/exercises/results/:type/analysis/retry' },
  { method: 'get', pattern: '/exercises/:type' },
  ...EXERCISES.flatMap((type): ScopedRoute[] => [
    { method: 'post', pattern: `/exercises/${type}/draft`, body: { type, data: { step: 1 } } },
    {
      method: 'post',
      pattern: `/exercises/${type}/result`,
      body: {
        type,
        status: exerciceResultStatusValues.COMPLETED,
        date: '2030-01-10',
        data: { step: 2 },
        plan: [],
      },
    },
  ]),
]

/** Plan d'accompagnement, ouvert aussi à l'expert de la plateforme (#218). */
const PLAN_ROUTES = ROUTES.filter(({ pattern }) => pattern.startsWith('/steps'))

const trimmed = (path: string) => path.replace(/\/+$/, '')

async function cabinet() {
  const admin = await createAdmin()
  const organization = await Organization.findOrFail(admin.organizationId)
  const advisor = await createAdvisor(organization)
  const colleague = await createAdvisor(organization)
  return { organization, admin, advisor, colleague }
}

/** Fiche de `advisor` avec de quoi répondre à chaque route de l'inventaire. */
async function createTarget(advisor: User): Promise<Target> {
  const employee = await createEmployeeFor(advisor)
  await employee.merge({ onboarded: true }).save()
  const step = await SupportPlanStepFactory.merge({
    employeeId: employee.id,
    scheduledAt: DateTime.now().plus({ days: 5 }),
  }).create()
  await ExerciseResultFactory.apply('analysisFailed')
    .merge({ employeeId: employee.id, type: EXERCICE_RESULTS_TYPES.VALUES })
    .create()
  await EmployeeSynthesisFactory.merge({
    organizationId: employee.organizationId,
    employeeId: employee.id,
    shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
  }).create()
  const failedExport = await PdfExportFactory.merge({
    userId: advisor.id,
    organizationId: employee.organizationId,
    employeeId: employee.id,
    status: PDF_EXPORT_STATUSES.FAILED,
    errorMessage: 'Échec',
  }).create()
  const media = await MediaFactory.merge(employeeMediaOwner(employee)).create()
  const storage = await app.container.make(CloudinaryService)
  await storage.uploadBuffer(PDF_BYTES, {
    publicId: media.cloudinaryPublicId,
    resourceType: 'image',
    deliveryType: 'authenticated',
  })
  return { employee, stepId: step.id, mediaId: media.id, failedExportId: failedExport.id }
}

function urlOf(route: ScopedRoute, target: Target): string {
  return trimmed(`${PREFIX}${route.pattern}`)
    .replace(':id', String(target.employee.id))
    .replace(':exportId', String(target.failedExportId))
    .replace(':stepId', String(target.stepId))
    .replace(':mediaId', String(target.mediaId))
    .replace(':type', EXERCICE_RESULTS_TYPES.VALUES)
}

/** Hors Inertia pour une mutation : l'erreur métier répond avec son vrai statut. */
async function call(client: ApiClient, route: ScopedRoute, target: Target, user: User) {
  const request = client[route.method](urlOf(route, target)).loginAs(user).redirects(0)
  if (route.upload) {
    return request.file('document', PDF_BYTES, { filename: 'cv.pdf' }).field('kind', 'other')
  }
  if (route.method === 'get') return request.withInertia()
  return route.body ? request.json(route.body) : request
}

/** Contenu de la fiche et de tout ce qui s'y rattache : inchangé après un refus. */
async function snapshot({ employee }: Target): Promise<string> {
  const tables = [
    'employees',
    'support_plan_steps',
    'exercise_results',
    'employee_syntheses',
    'pdf_exports',
    'notes',
    'media',
  ]
  const rows = await Promise.all(
    tables.map((table) =>
      db
        .from(table)
        .where((query) => {
          if (table === 'employees') return query.where('id', employee.id)
          if (table === 'media') return query.where('entity_id', employee.id)
          return query.where('employee_id', employee.id)
        })
        .orderBy('id')
    )
  )
  return JSON.stringify(rows)
}

test.group('Conseiller — périmètre dans le cabinet (#230) : routes d’une fiche', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    fakeMail()
    swapFakeCloudinary()
    swapFakeAiProvider()
    return () => {
      restoreMail()
      restoreCloudinary()
      restoreAiProvider()
    }
  })

  test('l’inventaire couvre toutes les routes qui prennent l’id d’une fiche', ({ assert }) => {
    const registered = Object.values(router.toJSON())
      .flat()
      .filter(({ pattern }) => pattern.startsWith(PREFIX))
      .flatMap(({ methods, pattern }) =>
        methods
          .filter((method) => method !== 'HEAD')
          .map((method) => `${method} ${trimmed(pattern)}`)
      )

    assert.sameMembers(
      registered,
      ROUTES.map(({ method, pattern }) => `${method.toUpperCase()} ${trimmed(PREFIX + pattern)}`)
    )
  })

  test('{method} {pattern} : 404 pour un collègue et une autre organisation')
    .with(ROUTES)
    .run(async ({ client, assert }, route) => {
      const { advisor, colleague } = await cabinet()
      const target = await createTarget(advisor)
      await route.prepare?.(target)
      const before = await snapshot(target)

      const strangers = await cabinet()
      const asColleague = await call(client, route, target, colleague)
      const asStranger = await call(
        client,
        route,
        target,
        route.adminOnly ? strangers.admin : strangers.advisor
      )

      // Seule exception : le middleware refuse le rôle avant de lire l'id (403),
      // sans rien dire de l'existence de la fiche.
      const refused = route.adminOnly ? 403 : 404
      assert.equal(asColleague.status(), refused, 'collègue du même cabinet')
      assert.equal(asStranger.status(), 404, 'autre organisation')
      assert.equal(await snapshot(target), before, 'rien n’est modifié')
    })

  test('{method} {pattern} : ouvert au conseiller assigné et à l’admin')
    .with(ROUTES)
    .run(async ({ client, assert }, route) => {
      const { admin, advisor } = await cabinet()
      const expected = route.method === 'get' ? 200 : 302

      for (const user of route.adminOnly ? [admin] : [advisor, admin]) {
        const target = await createTarget(advisor)
        await route.prepare?.(target)
        const body = route.adminOnly ? { toUserId: advisor.id } : route.body
        const response = await call(client, { ...route, body }, target, user)
        assert.equal(response.status(), expected, user.role)
      }
    })
    .timeout(30_000)

  test('{method} {pattern} : ouvert à l’expert assigné, 404 pour un autre expert')
    .with(PLAN_ROUTES)
    .run(async ({ client, assert }, route) => {
      const platform = await createPlatformOrganization()
      const expert = await createUser(USERS_ROLES.EXPERT, platform)
      const otherExpert = await createUser(USERS_ROLES.EXPERT, platform)
      const target = await createTarget(expert)
      const before = await snapshot(target)

      const refused = await call(client, route, target, otherExpert)
      assert.equal(refused.status(), 404, 'autre expert')
      assert.equal(await snapshot(target), before, 'rien n’est modifié')

      const accepted = await call(client, route, target, expert)
      assert.equal(accepted.status(), route.method === 'get' ? 200 : 302, 'expert assigné')
    })
})

test.group('Conseiller — périmètre dans le cabinet (#230) : exports PDF', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  async function completedExport(employee: Employee, requester: User) {
    const pdfExport = await PdfExportFactory.merge({
      userId: requester.id,
      organizationId: employee.organizationId,
      employeeId: employee.id,
      status: PDF_EXPORT_STATUSES.COMPLETED,
      fileName: 'Synthese.pdf',
      mimeType: 'application/pdf',
    }).create()
    const key = pdfExportKey(employee.organizationId, pdfExport.id)
    await storePdf(key, new TextEncoder().encode('%PDF-1.4 test'))
    return pdfExport.merge({ filePath: key }).save()
  }

  test('« PDF générés » et téléchargement : le conseiller ses candidats, l’admin tous', async ({
    client,
    assert,
  }) => {
    const { admin, advisor, colleague } = await cabinet()
    const mine = await completedExport(await createEmployeeFor(advisor), advisor)
    const theirs = await completedExport(await createEmployeeFor(colleague), colleague)

    const listed = async (user: User) => {
      const response = await client
        .get('/dashboard/conseiller/pdf-exports')
        .loginAs(user)
        .withInertia()
      const props = assertPage(assert, response, 'dashboard/admin/jobs/Index', ['exports'])
      return (props.exports as Array<{ id: number }>).map(({ id }) => id)
    }
    const statusFor = async (user: User, exportId: number) => {
      const response = await client
        .get(`/dashboard/pdf-exports/${exportId}/download`)
        .loginAs(user)
        .redirects(0)
      return response.status()
    }

    assert.deepEqual(await listed(advisor), [mine.id])
    assert.sameMembers(await listed(admin), [mine.id, theirs.id])
    assert.equal(await statusFor(advisor, mine.id), 200)
    assert.equal(await statusFor(advisor, theirs.id), 404)
    assert.equal(await statusFor(admin, theirs.id), 200)
    assert.equal(await statusFor(await createAdvisor(), mine.id), 404)
  })
})

test.group('Conseiller — périmètre dans le cabinet (#230) : assignation', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    fakeMail()
    return () => restoreMail()
  })

  const fiche = (id: number) => `/dashboard/conseiller/employees/${id}`
  const statusFor = async (client: ApiClient, user: User, id: number) => {
    const response = await client.get(fiche(id)).loginAs(user).withInertia().redirects(0)
    return response.status()
  }

  test('un candidat créé par un conseiller lui est assigné, il y accède aussitôt', async ({
    client,
    assert,
  }) => {
    const { advisor, colleague } = await cabinet()

    const response = await client
      .post('/dashboard/conseiller/employees')
      .json({
        name: 'Camille Exemple',
        email: 'camille@example.com',
        currentRole: 'Assistante',
      })
      .loginAs(advisor)
      .withInertia()
      .redirects(0)
    response.assertStatus(302)

    const employee = await Employee.findByOrFail('email', 'camille@example.com')
    assert.equal(employee.advisorId, advisor.id)
    assert.equal(await statusFor(client, advisor, employee.id), 200)
    assert.equal(await statusFor(client, colleague, employee.id), 404)
  })

  test('après réassignation, le nouveau conseiller a accès et l’ancien ne l’a plus', async ({
    client,
    assert,
  }) => {
    const { admin, advisor, colleague } = await cabinet()
    const employee = await createEmployeeFor(advisor)

    await client
      .post(ORGANIZATION_MEMBER_PATHS.reassign(advisor.id))
      .json({ toUserId: colleague.id })
      .loginAs(admin)
      .withInertia()
      .redirects(0)

    assert.equal(await statusFor(client, colleague, employee.id), 200)
    assert.equal(await statusFor(client, advisor, employee.id), 404)
    assert.equal(await statusFor(client, admin, employee.id), 200)
  })

  test('une fiche sans conseiller, ou dont le conseiller est parti, reste à l’admin', async ({
    client,
    assert,
  }) => {
    const { admin, advisor, colleague } = await cabinet()
    const orphan = await createEmployeeFor(advisor)
    await orphan.merge({ advisorId: null }).save()
    const left = await createEmployeeFor(advisor)
    await client
      .post(ORGANIZATION_MEMBER_PATHS.disable(advisor.id))
      .loginAs(admin)
      .withInertia()
      .redirects(0)

    for (const { id } of [orphan, left]) {
      assert.equal(await statusFor(client, admin, id), 200)
      assert.equal(await statusFor(client, colleague, id), 404)
    }
  })

  test('l’admin repère les fiches sans conseiller actif et en confie une', async ({
    client,
    assert,
  }) => {
    const { admin, advisor, colleague } = await cabinet()
    const followed = await createEmployeeFor(advisor)
    const own = await createEmployeeFor(admin)
    const orphan = await createEmployeeFor(advisor)
    await orphan.merge({ advisorId: null }).save()
    const left = await createEmployeeFor(colleague)
    await colleague.merge({ disabledAt: DateTime.now() }).save()

    const listed = async (user: User, filter: string) => {
      const response = await client
        .get(`/dashboard/conseiller/employees?advisor=${filter}`)
        .loginAs(user)
        .withInertia()
      const props = assertPage(assert, response, 'dashboard/conseiller/employees/List', [
        'employees',
        'filters',
      ])
      return {
        ids: (props.employees as Array<{ id: number }>).map(({ id }) => id),
        filter: (props.filters as { advisor: string | null }).advisor,
      }
    }

    const all = await listed(admin, 'all')
    assert.sameMembers(all.ids, [followed.id, own.id, orphan.id, left.id])
    assert.deepEqual(await listed(admin, 'mine'), { ids: [own.id], filter: 'mine' })
    const unassigned = await listed(admin, 'unassigned')
    assert.sameMembers(unassigned.ids, [orphan.id, left.id])
    // Le filtre n'élargit jamais ce que voit un conseiller.
    assert.deepEqual(await listed(advisor, 'unassigned'), { ids: [followed.id], filter: null })

    const response = await client
      .put(`${fiche(orphan.id)}/advisor`)
      .json({ toUserId: advisor.id })
      .loginAs(admin)
      .withInertia()
      .redirects(0)
    assert.include([302, 303], response.status())
    assert.equal(await statusFor(client, advisor, orphan.id), 200)
    const remaining = await listed(admin, 'unassigned')
    assert.deepEqual(remaining.ids, [left.id])
  })

  test('la liste de l’admin ne coûte pas une requête par fiche', async ({ client, assert }) => {
    const { admin, advisor, colleague } = await cabinet()
    const queriesForList = () =>
      countQueries(() => client.get('/dashboard/conseiller/employees').loginAs(admin).withInertia())
    await createEmployeeFor(advisor)
    const few = await queriesForList()
    await Promise.all([advisor, colleague, admin, advisor, colleague].map(createEmployeeFor))

    assert.equal(await queriesForList(), few)
  })

  test('une fiche ne se confie qu’à un membre actif du même cabinet', async ({
    client,
    assert,
  }) => {
    const { admin, advisor, colleague } = await cabinet()
    const employee = await createEmployeeFor(advisor)
    await colleague.merge({ disabledAt: DateTime.now() }).save()
    const stranger = await createAdvisor()
    const candidate = await createCandidate({
      organization: await Organization.findOrFail(admin.organizationId),
    })

    for (const toUserId of [colleague.id, stranger.id, candidate.user.id]) {
      const response = await client
        .put(`${fiche(employee.id)}/advisor`)
        .json({ toUserId })
        .loginAs(admin)
        .redirects(0)
      response.assertStatus(422)
    }
    await employee.refresh()
    assert.equal(employee.advisorId, advisor.id)
  })
})

test.group('Conseiller — notes privées (#230) : seul l’auteur les lit', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  /**
   * Fiche de `advisor` avec, à chaque emplacement (fiche, rendez-vous, résultat),
   * une note privée du conseiller, une note privée de l'admin et une note partagée.
   */
  async function setup() {
    const team = await cabinet()
    const target = await createTarget(team.advisor)
    const { employee, stepId } = target
    const result = await employee.related('exerciseResults').query().firstOrFail()
    const places = [{}, { supportPlanStepId: stepId }, { exerciseResultId: result.id }]
    const note = (author: User, visibility: 'private' | 'shared', place: object) =>
      NoteFactory.merge({
        organizationId: employee.organizationId,
        employeeId: employee.id,
        authorId: author.id,
        visibility,
        content: `${visibility}:${author.role}`,
        ...place,
      }).create()
    await Promise.all(
      places.flatMap((place) => [
        note(team.advisor, NOTE_VISIBILITY.PRIVATE, place),
        note(team.admin, NOTE_VISIBILITY.PRIVATE, place),
        note(team.advisor, NOTE_VISIBILITY.SHARED, place),
      ])
    )
    const base = `/dashboard/conseiller/employees/${employee.id}`
    const pages = {
      'fiche': base,
      'rendez-vous': `${base}/steps/${stepId}`,
      'résultat': `${base}/exercises/results/${result.type}`,
    }
    return { ...team, employee, pages }
  }

  async function contentsFor(client: ApiClient, path: string, user: User): Promise<string[]> {
    const response = await client.get(path).loginAs(user).withInertia().redirects(0)
    response.assertStatus(200)
    const { notes } = response.inertiaProps as { notes: Array<{ content: string }> }
    return [...new Set(notes.map(({ content }) => content))].sort()
  }

  test('fiche, rendez-vous et résultat : chacun lit ses notes privées et les partagées', async ({
    client,
    assert,
  }) => {
    const { admin, advisor, pages } = await setup()

    for (const [page, path] of Object.entries(pages)) {
      assert.deepEqual(
        await contentsFor(client, path, advisor),
        ['private:advisor', 'shared:advisor'],
        `${page} : conseiller`
      )
      assert.deepEqual(
        await contentsFor(client, path, admin),
        ['private:admin', 'shared:advisor'],
        `${page} : admin`
      )
    }
  })

  test('un nouveau conseiller ne lit pas les notes privées de l’ancien, conservées en base', async ({
    client,
    assert,
    db: database,
  }) => {
    const { advisor, colleague, employee, pages } = await setup()
    await employee.merge({ advisorId: colleague.id }).save()

    for (const [page, path] of Object.entries(pages)) {
      assert.deepEqual(await contentsFor(client, path, colleague), ['shared:advisor'], page)
    }
    await database.assertCount('notes', 9)
    await database.assertHas('notes', {
      author_id: advisor.id,
      visibility: NOTE_VISIBILITY.PRIVATE,
    })
  })

  test('l’admin ne modifie ni ne supprime la note privée d’un conseiller (404)', async ({
    client,
    assert,
  }) => {
    const { admin, advisor, employee } = await setup()
    const note = await employee
      .related('notes')
      .query()
      .where('authorId', advisor.id)
      .where('visibility', NOTE_VISIBILITY.PRIVATE)
      .firstOrFail()
    const url = `/dashboard/conseiller/notes/${note.id}`

    const update = await client.put(url).json({ content: 'Lu' }).loginAs(admin).redirects(0)
    const destroy = await client.delete(url).loginAs(admin).redirects(0)

    update.assertStatus(404)
    destroy.assertStatus(404)
    await note.refresh()
    assert.equal(note.content, 'private:advisor')
  })

  test('réinitialiser l’exercice ou supprimer le rendez-vous n’efface aucune note privée d’un autre', async ({
    client,
    assert,
  }) => {
    const { admin, advisor, employee, pages } = await setup()

    await client.delete(pages['résultat']).loginAs(admin).withInertia().redirects(0)
    await client.delete(pages['rendez-vous']).loginAs(admin).withInertia().redirects(0)

    const remaining = await employee.related('notes').query().orderBy('id')
    const own = remaining.filter(
      (note) => note.authorId === advisor.id && note.visibility === NOTE_VISIBILITY.PRIVATE
    )
    // L'auteur les retrouve toutes sur la fiche, détachées du résultat disparu.
    assert.lengthOf(own, 3)
    assert.isTrue(own.every((note) => !note.exerciseResultId))
    const response = await client.get(pages['fiche']).loginAs(advisor).withInertia().redirects(0)
    const { notes } = response.inertiaProps as { notes: Array<{ id: number }> }
    assert.includeMembers(
      notes.map(({ id }) => id),
      own.map(({ id }) => id)
    )
    assert.lengthOf(remaining, 7, 'les autres notes du résultat partent avec lui, comme avant')
  })
})
