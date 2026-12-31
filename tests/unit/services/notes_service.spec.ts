import Note from '#models/note'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { NoteFactory } from '#database/factories/note_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import {
  NoteForbiddenError,
  NoteLinkedResourceNotFoundError,
  NoteNotFoundError,
} from '#exceptions/note_errors'
import Organization from '#models/organization'
import { NotesService } from '#services/notes_service'
import { NOTE_VISIBILITY } from '#shared/constants/note'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createEmployeeFor,
  createInHouseExpert,
  createPlatformOrganization,
  createUser,
  createSuperAdmin,
} from '#tests/support/actors'
import { countQueries } from '#tests/utils/query_counter'
import type { NoteLinks } from '#shared/types/note/inputs'
import db from '@adonisjs/lucid/services/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('NotesService — création', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('un conseiller crée une note sur un candidat de son organisation', async ({ assert }) => {
    const service = new NotesService()
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)

    const target = await service.getEmployeeForNewNote(advisor, employee.id)
    const note = await service.create(advisor, target, {
      content: 'Bon entretien',
      visibility: NOTE_VISIBILITY.SHARED,
    })

    assert.equal(note.employeeId, employee.id)
    assert.equal(note.authorId, advisor.id)
    assert.equal(note.organizationId, advisor.organizationId)
    assert.isNull(note.supportPlanStepId)
    assert.isNull(note.exerciseResultId)
  })

  test('un admin d’organisation peut aussi écrire', async ({ assert }) => {
    const admin = await createAdmin()
    const employee = await createEmployeeFor(admin)

    const target = await new NotesService().getEmployeeForNewNote(admin, employee.id)
    assert.equal(target.id, employee.id)
  })

  test('un super admin est refusé (NoteForbiddenError, 403)', async ({ assert }) => {
    const superAdmin = await createSuperAdmin()
    const employee = await createEmployeeFor(superAdmin)

    const error = await new NotesService()
      .getEmployeeForNewNote(superAdmin, employee.id)
      .catch((e) => e)
    assert.instanceOf(error, NoteForbiddenError)
    assert.equal(error.status, 403)
  })

  test("un candidat d'une autre organisation est introuvable (404)", async ({ assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const intruder = await createAdvisor()

    const error = await new NotesService()
      .getEmployeeForNewNote(intruder, employee.id)
      .catch((e) => e)
    assert.instanceOf(error, NoteNotFoundError)
    assert.equal(error.status, 404)
  })

  test("refuse une étape ou un résultat qui n'appartient pas au candidat (400)", async ({
    assert,
  }) => {
    const service = new NotesService()
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const other = await createEmployeeFor(advisor)
    const foreignStep = await SupportPlanStepFactory.merge({ employeeId: other.id }).create()
    const foreignResult = await ExerciseResultFactory.merge({ employeeId: other.id }).create()

    const stepError = await service
      .create(advisor, employee, {
        content: 'x',
        visibility: NOTE_VISIBILITY.PRIVATE,
        supportPlanStepId: foreignStep.id,
      })
      .catch((e) => e)
    assert.instanceOf(stepError, NoteLinkedResourceNotFoundError)
    assert.equal(stepError.message, 'Étape introuvable.')

    const resultError = await service
      .create(advisor, employee, {
        content: 'x',
        visibility: NOTE_VISIBILITY.PRIVATE,
        exerciseResultId: foreignResult.id,
      })
      .catch((e) => e)
    assert.instanceOf(resultError, NoteLinkedResourceNotFoundError)
    assert.equal(resultError.message, 'Résultat introuvable.')
  })
})

test.group('NotesService — modification et suppression', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test("getEditableNote charge la note de l'auteur en une seule requête", async ({ assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const note = await NoteFactory.merge({
      organizationId: advisor.organizationId,
      employeeId: employee.id,
      authorId: advisor.id,
    }).create()

    const queries = await countQueries(
      async () => {
        const found = await new NotesService().getEditableNote(advisor, note.id)
        assert.equal(found.id, note.id)
      },
      { table: 'notes' }
    )
    assert.equal(queries, 1)
  })

  test("la note d'un collègue de l'organisation est introuvable (404)", async ({ assert }) => {
    const author = await createAdvisor()
    const employee = await createEmployeeFor(author)
    const colleague = await createAdvisor(await Organization.findOrFail(author.organizationId))
    const note = await NoteFactory.merge({
      organizationId: author.organizationId,
      employeeId: employee.id,
      authorId: author.id,
    }).create()

    const error = await new NotesService().getEditableNote(colleague, note.id).catch((e) => e)
    assert.instanceOf(error, NoteNotFoundError)
    assert.equal(error.status, 404)
  })

  test("une note d'une autre organisation est introuvable (404)", async ({ assert }) => {
    const author = await createAdvisor()
    const employee = await createEmployeeFor(author)
    const intruder = await createAdvisor()
    const note = await NoteFactory.merge({
      organizationId: author.organizationId,
      employeeId: employee.id,
      authorId: author.id,
    }).create()

    const error = await new NotesService().getEditableNote(intruder, note.id).catch((e) => e)
    assert.instanceOf(error, NoteNotFoundError)
  })

  test('update conserve les champs absents', async ({ assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const note = await NoteFactory.merge({
      organizationId: advisor.organizationId,
      employeeId: employee.id,
      authorId: advisor.id,
      content: 'Inchangé',
      visibility: NOTE_VISIBILITY.PRIVATE,
    }).create()

    await new NotesService().update(note, { visibility: NOTE_VISIBILITY.SHARED })

    await note.refresh()
    assert.equal(note.content, 'Inchangé')
    assert.equal(note.visibility, NOTE_VISIBILITY.SHARED)
  })

  test("delete efface la ligne (#175) et la note n'est plus modifiable", async ({ assert }) => {
    const service = new NotesService()
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const note = await NoteFactory.merge({
      organizationId: advisor.organizationId,
      employeeId: employee.id,
      authorId: advisor.id,
    }).create()

    await service.delete(note)

    assert.isNull(await Note.find(note.id))
    const error = await service.getEditableNote(advisor, note.id).catch((e) => e)
    assert.instanceOf(error, NoteNotFoundError)
  })
})

test.group('NotesService — équipe plateforme (#167)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('un conseiller de la plateforme n’écrit que sur ses particuliers assignés', async ({
    assert,
  }) => {
    const service = new NotesService()
    const expertA = await createInHouseExpert()
    const expertB = await createInHouseExpert()
    const mine = await createB2cCandidate({ expert: expertA })
    const other = await createB2cCandidate({ expert: expertB })

    const target = await service.getEmployeeForNewNote(expertA, mine.employee.id)
    assert.equal(target.id, mine.employee.id)
    const error = await service.getEmployeeForNewNote(expertA, other.employee.id).catch((e) => e)
    assert.instanceOf(error, NoteNotFoundError)
    assert.equal(error.status, 404)
  })
})

test.group('NotesService — rôle expert de la plateforme', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('un expert écrit sur ses particuliers assignés, pas sur les autres', async ({ assert }) => {
    const service = new NotesService()
    const platform = await createPlatformOrganization()
    const expert = await createUser(USERS_ROLES.EXPERT, platform)
    const other = await createUser(USERS_ROLES.EXPERT, platform)
    const mine = await createB2cCandidate({ expert })
    const theirs = await createB2cCandidate({ expert: other })

    const target = await service.getEmployeeForNewNote(expert, mine.employee.id)
    assert.equal(target.id, mine.employee.id)
    const error = await service.getEmployeeForNewNote(expert, theirs.employee.id).catch((e) => e)
    assert.instanceOf(error, NoteNotFoundError)
  })
})

test.group('NotesService — note sur un particulier réassigné (#167)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('l’auteur ne modifie plus sa note une fois le particulier réassigné', async ({ assert }) => {
    const service = new NotesService()
    const expertA = await createInHouseExpert()
    const expertB = await createInHouseExpert()
    const { employee } = await createB2cCandidate({ expert: expertA })
    const note = await NoteFactory.merge({
      organizationId: employee.organizationId,
      employeeId: employee.id,
      authorId: expertA.id,
    }).create()

    const found = await service.getEditableNote(expertA, note.id)
    assert.equal(found.id, note.id)

    employee.advisorId = expertB.id
    await employee.save()

    const error = await service.getEditableNote(expertA, note.id).catch((e) => e)
    assert.instanceOf(error, NoteNotFoundError)
  })
})

test.group('NotesService — notes privées (#230)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  async function setup() {
    const advisor = await createAdvisor()
    const admin = await createAdmin(await Organization.findOrFail(advisor.organizationId))
    const employee = await createEmployeeFor(advisor)
    const note = (authorId: number, visibility: 'private' | 'shared', links: object = {}) =>
      NoteFactory.merge({
        organizationId: employee.organizationId,
        employeeId: employee.id,
        authorId,
        visibility,
        ...links,
      }).create()
    return { advisor, admin, employee, note }
  }

  test('listForTeam : partagées et siennes, sans requête par note', async ({ assert }) => {
    const { advisor, admin, employee, note } = await setup()
    const own = await note(advisor.id, NOTE_VISIBILITY.PRIVATE)
    const shared = await note(admin.id, NOTE_VISIBILITY.SHARED)
    const adminOnly = await note(admin.id, NOTE_VISIBILITY.PRIVATE)
    const service = new NotesService()
    const idsFor = async (user: { id: number }) => {
      const notes = await service.listForTeam(user, employee.id)
      return notes.map(({ id }) => id)
    }

    assert.sameMembers(await idsFor(advisor), [own.id, shared.id])
    assert.sameMembers(await idsFor(admin), [shared.id, adminOnly.id])
    const count = await countQueries(() => service.listForTeam(advisor, employee.id))
    assert.equal(count, 2, 'notes, puis auteurs')
  })

  test('listForTeam : `links` restreint au rendez-vous ou aux résultats donnés', async ({
    assert,
  }) => {
    const { advisor, employee, note } = await setup()
    const step = await SupportPlanStepFactory.merge({ employeeId: employee.id }).create()
    const result = await ExerciseResultFactory.merge({ employeeId: employee.id }).create()
    await note(advisor.id, NOTE_VISIBILITY.PRIVATE)
    const onStep = await note(advisor.id, NOTE_VISIBILITY.PRIVATE, { supportPlanStepId: step.id })
    const onResult = await note(advisor.id, NOTE_VISIBILITY.PRIVATE, {
      exerciseResultId: result.id,
    })
    const idsFor = async (links: NoteLinks) => {
      const notes = await new NotesService().listForTeam(advisor, employee.id, links)
      return notes.map(({ id }) => id)
    }

    assert.deepEqual(await idsFor({ exerciseResultIds: [result.id] }), [onResult.id])
    assert.sameMembers(
      await idsFor({ supportPlanStepId: step.id, exerciseResultIds: [result.id] }),
      [onStep.id, onResult.id]
    )
    assert.deepEqual(await idsFor({ exerciseResultIds: [] }), [], 'aucun résultat, aucune note')
  })

  test('detachPrivateNotesOfOthers : ni les siennes ni les partagées', async ({ assert }) => {
    const { advisor, admin, employee, note } = await setup()
    const result = await ExerciseResultFactory.merge({ employeeId: employee.id }).create()
    const links = { exerciseResultId: result.id }
    const others = await note(advisor.id, NOTE_VISIBILITY.PRIVATE, links)
    const own = await note(admin.id, NOTE_VISIBILITY.PRIVATE, links)
    const shared = await note(advisor.id, NOTE_VISIBILITY.SHARED, links)

    await db.transaction((trx) =>
      new NotesService().detachPrivateNotesOfOthers(admin, [result.id], trx)
    )

    await Promise.all([others.refresh(), own.refresh(), shared.refresh()])
    assert.isNull(others.exerciseResultId)
    assert.equal(own.exerciseResultId, result.id)
    assert.equal(shared.exerciseResultId, result.id)
  })
})

test.group('NotesService.listShared (#245)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('notes partagées de la fiche, récentes d’abord, avec leur auteur', async ({ assert }) => {
    const advisor = await createAdvisor()
    const employee = await createEmployeeFor(advisor)
    const other = await createEmployeeFor(advisor)
    const add = (employeeId: number, visibility: Note['visibility'], day: number) =>
      NoteFactory.merge({
        employeeId,
        organizationId: advisor.organizationId,
        authorId: advisor.id,
        visibility,
        createdAt: DateTime.fromISO(`2026-01-0${day}T10:00:00Z`),
      }).create()
    const old = await add(employee.id, NOTE_VISIBILITY.SHARED, 1)
    const recent = await add(employee.id, NOTE_VISIBILITY.SHARED, 2)
    await add(employee.id, NOTE_VISIBILITY.PRIVATE, 3)
    await add(other.id, NOTE_VISIBILITY.SHARED, 4)

    const notes = await new NotesService().listShared(employee.id)

    assert.deepEqual(
      notes.map((note) => note.id),
      [recent.id, old.id]
    )
    assert.equal(notes[0].author.id, advisor.id)
  })
})
