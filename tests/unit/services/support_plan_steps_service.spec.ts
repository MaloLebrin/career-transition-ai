import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { EmployeeNotFoundError } from '#exceptions/employee_errors'
import {
  AppointmentNotScheduledError,
  AppointmentNotStartedError,
  AppointmentStatusConflictError,
  SupportPlanStepCompletionComputedError,
  SupportPlanStepInvalidDateError,
  SupportPlanStepNotFoundError,
} from '#exceptions/support_plan_step_errors'
import type Employee from '#models/employee'
import Organization from '#models/organization'
import SupportPlanStep from '#models/support_plan_step'
import SupportPlanStepExercise from '#models/support_plan_step_exercise'
import type User from '#models/user'
import { SupportPlanStepsService } from '#services/support_plan_steps_service'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import type { TeamAppointmentChange } from '#shared/types/support_plan_step/appointment'
import { APPOINTMENTS_STATUSES, type AppointmentStatus } from '#shared/constants/appointment'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import { createAdmin, createAdvisor, createEmployeeFor, createUser } from '#tests/support/actors'
import { DateTime } from 'luxon'

/**
 * Unit — `SupportPlanStepsService` (#181) : rendez-vous du plan d'accompagnement,
 * périmètre de l'équipe (autre organisation → 404) et transactions. Base isolée
 * par une transaction globale par test ; les notifications du candidat (#70)
 * sont enregistrées au lieu d'être envoyées.
 */

const notified: Array<[string, number]> = []
const fakeCandidateNotifications = {
  async stepUnlocked(_employee: Employee, step: SupportPlanStep) {
    notified.push(['stepUnlocked', step.id])
  },
  async appointmentScheduled(_employee: Employee, step: SupportPlanStep) {
    notified.push(['appointmentScheduled', step.id])
  },
  async appointmentRescheduled(_employee: Employee, step: SupportPlanStep) {
    notified.push(['appointmentRescheduled', step.id])
  },
  async appointmentCancelled(_employee: Employee, step: SupportPlanStep) {
    notified.push(['appointmentCancelled', step.id])
  },
}

const teamChanges: Array<[TeamAppointmentChange['kind'], number]> = []
const fakeTeamNotifications = {
  async appointmentChanged(_employee: Employee, change: TeamAppointmentChange, actorId: number) {
    teamChanges.push([change.kind, actorId])
  },
}

const service = new SupportPlanStepsService(
  fakeCandidateNotifications as any,
  fakeTeamNotifications as any
)

let advisor: User
let employee: Employee

async function seed() {
  notified.length = 0
  teamChanges.length = 0
  advisor = await createAdvisor()
  employee = await createEmployeeFor(advisor)
}

function createStep(overrides: Partial<SupportPlanStep> = {}) {
  return SupportPlanStepFactory.merge({
    employeeId: employee.id,
    advisorId: advisor.id,
    ...overrides,
  }).create()
}

async function addExercise(step: SupportPlanStep, exerciseType: string, sortOrder = 0) {
  await SupportPlanStepExerciseFactory.merge({
    supportPlanStepId: step.id,
    exerciseType: exerciseType as any,
    sortOrder,
  }).create()
}

async function exerciseTypesOf(step: SupportPlanStep) {
  const exercises = await SupportPlanStepExercise.query()
    .where('supportPlanStepId', step.id)
    .orderBy('sortOrder')
  return exercises.map((exercise) => exercise.exerciseType)
}

test.group('SupportPlanStepsService.create', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(seed)

  test('crée le RDV avec les valeurs par défaut et ses exercices associés', async ({ assert }) => {
    await createStep({ sortOrder: 4 })

    const step = await service.create(advisor, employee.id, {
      title: 'Bilan',
      scheduledAt: '2026-10-01T10:00:00.000Z',
      associatedExercises: [EXERCICE_RESULTS_TYPES.VALUES, EXERCICE_RESULTS_TYPES.DISC],
    })

    await step.refresh()
    assert.equal(step.advisorId, advisor.id)
    assert.equal(step.sortOrder, 5)
    assert.equal(step.status, APPOINTMENTS_STATUSES.SCHEDULED)
    assert.isTrue(step.isLocked)
    assert.isFalse(step.completed)
    assert.isNull(step.dueDate)
    assert.equal(step.scheduledAt?.toUTC().toISO(), '2026-10-01T10:00:00.000Z')
    assert.deepEqual(await exerciseTypesOf(step), [
      EXERCICE_RESULTS_TYPES.VALUES,
      EXERCICE_RESULTS_TYPES.DISC,
    ])
  })

  test('premier RDV du candidat : sortOrder 0, sortOrder explicite respecté', async ({
    assert,
  }) => {
    await service.create(advisor, employee.id, { title: 'Premier' })
    await service.create(advisor, employee.id, {
      title: 'Explicite',
      sortOrder: 10,
      isLocked: false,
    })

    const steps = await SupportPlanStep.query()
      .where('employeeId', employee.id)
      .orderBy('sortOrder')
    assert.deepEqual(
      steps.map((s) => [s.title, s.sortOrder, s.isLocked]),
      [
        ['Premier', 0, true],
        ['Explicite', 10, false],
      ]
    )
  })

  test('un admin de la même organisation peut créer un RDV', async ({ assert }) => {
    const admin = await createAdmin(await advisor.related('organization').query().firstOrFail())

    const step = await service.create(admin, employee.id, { title: 'Admin' })

    assert.equal(step.advisorId, admin.id)
  })

  test("404 sur un candidat d'une autre organisation, rien n'est créé", async ({ assert }) => {
    await assert.rejects(
      async () => service.create(await createAdvisor(), employee.id, { title: 'Intrus' }),
      EmployeeNotFoundError
    )
    assert.lengthOf(await SupportPlanStep.query().where('employeeId', employee.id), 0)
    assert.deepEqual(notified, [])
  })

  test("rollback : l'étape n'est pas créée si ses exercices échouent", async ({ assert }) => {
    // Doublon : viole l'index unique (support_plan_step_id, exercise_type).
    await assert.rejects(() =>
      service.create(advisor, employee.id, {
        title: 'Orpheline',
        isLocked: false,
        associatedExercises: [EXERCICE_RESULTS_TYPES.VALUES, EXERCICE_RESULTS_TYPES.VALUES],
      })
    )

    assert.lengthOf(await SupportPlanStep.query().where('employeeId', employee.id), 0)
    assert.deepEqual(notified, [])
  })
})

test.group('SupportPlanStepsService — dates invalides (#181)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(seed)

  test('une date illisible lève une erreur 422 sans rien écrire', async ({ assert }) => {
    const step = await createStep({ title: 'Intact' })

    await assert.rejects(
      () => service.create(advisor, employee.id, { title: 'x', scheduledAt: 'demain' }),
      SupportPlanStepInvalidDateError
    )
    await assert.rejects(
      () => service.update(advisor, employee.id, step.id, { title: 'y', endedAt: 'jamais' }),
      SupportPlanStepInvalidDateError
    )

    await step.refresh()
    assert.equal(step.title, 'Intact')
    assert.lengthOf(await SupportPlanStep.query().where('employeeId', employee.id), 1)
  })
})

test.group('SupportPlanStepsService.update', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(seed)

  test('met à jour les champs fournis et remplace les exercices', async ({ assert }) => {
    const step = await createStep({ title: 'Avant', description: 'Garder', isLocked: true })
    await addExercise(step, EXERCICE_RESULTS_TYPES.MOTIVATION)

    await service.update(advisor, employee.id, step.id, {
      title: 'Après',
      endedAt: '2026-10-02T09:30:00.000Z',
      isLocked: false,
      notes: 'RAS',
      associatedExercises: [EXERCICE_RESULTS_TYPES.TARGETING],
    })

    await step.refresh()
    assert.equal(step.title, 'Après')
    assert.equal(step.description, 'Garder')
    assert.isFalse(step.isLocked)
    assert.equal(step.notes, 'RAS')
    assert.equal(step.endedAt?.toUTC().toISO(), '2026-10-02T09:30:00.000Z')
    assert.deepEqual(await exerciseTypesOf(step), [EXERCICE_RESULTS_TYPES.TARGETING])
  })

  test('une liste d’exercices vide supprime les exercices ; absente, les conserve', async ({
    assert,
  }) => {
    const step = await createStep()
    await addExercise(step, EXERCICE_RESULTS_TYPES.DISC)

    await service.update(advisor, employee.id, step.id, { title: 'Sans toucher' })
    assert.deepEqual(await exerciseTypesOf(step), [EXERCICE_RESULTS_TYPES.DISC])

    await service.update(advisor, employee.id, step.id, { associatedExercises: [] })
    assert.deepEqual(await exerciseTypesOf(step), [])
  })

  test('valide ou rouvre l’étape selon ses nouveaux exercices (#219)', async ({ assert }) => {
    const { DISC, VALUES } = EXERCICE_RESULTS_TYPES
    await ExerciseResultFactory.merge({ employeeId: employee.id, type: DISC }).create()
    const created = await service.create(advisor, employee.id, { associatedExercises: [DISC] })
    const completed = async () => {
      await created.refresh()
      return created.completed
    }
    assert.isTrue(await completed())

    await service.update(advisor, employee.id, created.id, { associatedExercises: [DISC, VALUES] })
    assert.isFalse(await completed())

    await service.update(advisor, employee.id, created.id, { associatedExercises: [DISC] })
    assert.isTrue(await completed())
  })

  test('rollback : un échec pendant la recréation des exercices conserve l’étape et ses exercices', async ({
    assert,
  }) => {
    const step = await createStep({ title: 'Avant', isLocked: true })
    await addExercise(step, EXERCICE_RESULTS_TYPES.MOTIVATION, 0)
    await addExercise(step, EXERCICE_RESULTS_TYPES.DISC, 1)

    // Les anciens exercices sont supprimés, puis l'insertion viole l'index unique.
    await assert.rejects(() =>
      service.update(advisor, employee.id, step.id, {
        title: 'Après',
        isLocked: false,
        associatedExercises: [EXERCICE_RESULTS_TYPES.VALUES, EXERCICE_RESULTS_TYPES.VALUES],
      })
    )

    await step.refresh()
    assert.equal(step.title, 'Avant')
    assert.isTrue(step.isLocked)
    assert.deepEqual(await exerciseTypesOf(step), [
      EXERCICE_RESULTS_TYPES.MOTIVATION,
      EXERCICE_RESULTS_TYPES.DISC,
    ])
    assert.deepEqual(notified, [])
  })

  test("404 sur un candidat d'une autre organisation", async ({ assert }) => {
    const step = await createStep({ title: 'Intact' })

    await assert.rejects(
      () => service.update(advisor, 999999, step.id, { title: 'Piraté' }),
      EmployeeNotFoundError
    )
    await assert.rejects(
      async () => service.update(await createAdvisor(), employee.id, step.id, { title: 'Piraté' }),
      EmployeeNotFoundError
    )
    await step.refresh()
    assert.equal(step.title, 'Intact')
  })

  test("404 sur un RDV qui n'appartient pas au candidat de la route", async ({ assert }) => {
    const otherEmployee = await createEmployeeFor(advisor)
    const foreignStep = await SupportPlanStepFactory.merge({
      employeeId: otherEmployee.id,
      title: 'Intact',
    }).create()

    await assert.rejects(
      () => service.update(advisor, employee.id, foreignStep.id, { title: 'Piraté' }),
      SupportPlanStepNotFoundError
    )
    await foreignStep.refresh()
    assert.equal(foreignStep.title, 'Intact')
  })
})

test.group('SupportPlanStepsService.destroy', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(seed)

  test('supprime le RDV du candidat et ses exercices', async ({ assert }) => {
    const step = await createStep()
    await addExercise(step, EXERCICE_RESULTS_TYPES.DISC)

    await service.destroy(advisor, employee.id, step.id)

    assert.isNull(await SupportPlanStep.find(step.id))
    assert.deepEqual(await exerciseTypesOf(step), [])
  })

  test('renumérote les RDV suivants, puis crée à la suite (#219)', async ({ assert }) => {
    const steps = [
      await createStep({ sortOrder: 0 }),
      await createStep({ sortOrder: 1 }),
      await createStep({ sortOrder: 2 }),
    ]

    await service.destroy(advisor, employee.id, steps[1].id)

    await steps[2].refresh()
    assert.equal(steps[2].sortOrder, 1)
    const next = await service.create(advisor, employee.id, {})
    assert.equal(next.sortOrder, 2)
  })

  test("404 sur un candidat d'une autre organisation ou un RDV inexistant", async ({ assert }) => {
    const step = await createStep()

    await assert.rejects(
      async () => service.destroy(await createAdvisor(), employee.id, step.id),
      EmployeeNotFoundError
    )
    await assert.rejects(
      () => service.destroy(advisor, employee.id, 999999),
      SupportPlanStepNotFoundError
    )
    assert.isNotNull(await SupportPlanStep.find(step.id))
  })
})

test.group('SupportPlanStepsService.setCompleted (#219)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(seed)

  test('valide puis rouvre un RDV sans exercice', async ({ assert }) => {
    const step = await createStep()

    await service.setCompleted(advisor, employee.id, step.id, true)
    await step.refresh()
    assert.isTrue(step.completed)

    await service.setCompleted(advisor, employee.id, step.id, false)
    await step.refresh()
    assert.isFalse(step.completed)
  })

  test('refusé avec des exercices, 404 hors de l’organisation', async ({ assert }) => {
    const step = await createStep()
    await addExercise(step, EXERCICE_RESULTS_TYPES.DISC)

    await assert.rejects(
      () => service.setCompleted(advisor, employee.id, step.id, true),
      SupportPlanStepCompletionComputedError
    )
    await assert.rejects(
      async () => service.setCompleted(await createAdvisor(), employee.id, step.id, true),
      EmployeeNotFoundError
    )
  })
})

test.group('SupportPlanStepsService.setLocked', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(seed)

  test('déverrouille puis reverrouille le RDV', async ({ assert }) => {
    const step = await createStep({ isLocked: true })

    await service.setLocked(advisor, employee.id, step.id, false)
    await step.refresh()
    assert.isFalse(step.isLocked)

    await service.setLocked(advisor, employee.id, step.id, true)
    await step.refresh()
    assert.isTrue(step.isLocked)
  })

  test("404 sur un candidat d'une autre organisation ou un RDV inexistant", async ({ assert }) => {
    const step = await createStep({ isLocked: true })

    await assert.rejects(
      async () => service.setLocked(await createAdvisor(), employee.id, step.id, false),
      EmployeeNotFoundError
    )
    await assert.rejects(
      () => service.setLocked(advisor, employee.id, 999999, false),
      SupportPlanStepNotFoundError
    )
    await step.refresh()
    assert.isTrue(step.isLocked)
  })
})

test.group('SupportPlanStepsService — notifications du candidat (#70)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(seed)

  test('create : RDV déverrouillé et planifié → une seule notification, le rendez-vous (#237)', async ({
    assert,
  }) => {
    const step = await service.create(advisor, employee.id, {
      title: 'Bilan',
      isLocked: false,
      scheduledAt: '2026-10-01T10:00:00.000Z',
    })

    assert.deepEqual(notified, [['appointmentScheduled', step.id]])
  })

  test('create : RDV verrouillé sans date → aucune notification', async ({ assert }) => {
    await service.create(advisor, employee.id, { title: 'Bilan' })

    assert.deepEqual(notified, [])
  })

  test('update : déverrouillage et nouvelle date notifient, le reste non', async ({ assert }) => {
    const step = await createStep({ isLocked: true, scheduledAt: null })

    await service.update(advisor, employee.id, step.id, {
      isLocked: false,
      scheduledAt: '2026-10-01T10:00:00.000Z',
    })
    assert.deepEqual(notified, [['appointmentScheduled', step.id]])

    notified.length = 0
    // Même date, étape déjà ouverte : rien de nouveau pour le candidat.
    await service.update(advisor, employee.id, step.id, {
      title: 'Renommé',
      isLocked: false,
      scheduledAt: '2026-10-01T10:00:00.000Z',
    })
    assert.deepEqual(notified, [])
  })

  test('update : rendez-vous déplacé → « déplacé », pas « planifié » (#237)', async ({
    assert,
  }) => {
    const step = await createStep({
      isLocked: false,
      scheduledAt: DateTime.fromISO('2026-10-01T10:00:00.000Z'),
    })

    await service.update(advisor, employee.id, step.id, {
      scheduledAt: '2026-11-05T09:30:00.000Z',
    })

    assert.deepEqual(notified, [['appointmentRescheduled', step.id]])
  })

  test('setLocked : notifie seulement si une étape verrouillée s’ouvre', async ({ assert }) => {
    const locked = await createStep({ isLocked: true })
    const open = await createStep({ isLocked: false })

    await service.setLocked(advisor, employee.id, locked.id, false)
    await service.setLocked(advisor, employee.id, open.id, false)
    await service.setLocked(advisor, employee.id, open.id, true)

    assert.deepEqual(notified, [['stepUnlocked', locked.id]])
  })
})

test.group('SupportPlanStepsService — particulier (#218)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(seed)

  test('étape ouverte et datée en une écriture : une seule notification', async ({ assert }) => {
    await employee.merge({ accountType: ACCOUNT_TYPES.B2C }).save()
    const step = await service.create(advisor, employee.id, {
      isLocked: false,
      scheduledAt: '2026-10-01T09:00:00.000Z',
    })
    assert.deepEqual(notified, [['appointmentScheduled', step.id]])
  })

  test('ouvrir sans dater, puis dater sans ouvrir : une notification chacun', async ({
    assert,
  }) => {
    await employee.merge({ accountType: ACCOUNT_TYPES.B2C }).save()
    const step = await createStep({ isLocked: true, scheduledAt: null })
    await service.setLocked(advisor, employee.id, step.id, false)
    await service.update(advisor, employee.id, step.id, {
      scheduledAt: '2026-10-01T09:00:00.000Z',
    })
    assert.deepEqual(notified, [
      ['stepUnlocked', step.id],
      ['appointmentScheduled', step.id],
    ])
  })
})

test.group('SupportPlanStepsService — expert (#218)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(seed)

  test('refusé (404) tant que le candidat ne lui est pas assigné', async ({ assert }) => {
    const expert = await createUser(
      USERS_ROLES.EXPERT,
      await Organization.findOrFail(advisor.organizationId!)
    )
    const step = await createStep({ isLocked: true })
    const unlock = () => service.setLocked(expert, employee.id, step.id, false)

    await assert.rejects(unlock, EmployeeNotFoundError)
    await step.refresh()
    assert.isTrue(step.isLocked)

    await employee.merge({ advisorId: expert.id }).save()
    await unlock()
    await step.refresh()
    assert.isFalse(step.isLocked)
  })
})

test.group('SupportPlanStepsService — statut du rendez-vous (#237)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(seed)

  const { SCHEDULED, COMPLETED, CANCELLED, NO_SHOW } = APPOINTMENTS_STATUSES
  const future = () => DateTime.now().plus({ days: 10 }).startOf('hour')
  const past = () => DateTime.now().minus({ days: 1 }).startOf('hour')
  const setStatus = (step: SupportPlanStep, status: AppointmentStatus) =>
    service.setAppointmentStatus(advisor, employee.id, step.id, status)

  test('annule puis rétablit : le candidat est prévenu, l’étape ne bouge pas', async ({
    assert,
  }) => {
    const step = await createStep({ isLocked: false, completed: true, scheduledAt: future() })

    await setStatus(step, CANCELLED)
    await setStatus(step, CANCELLED)
    await step.refresh()
    assert.equal(step.status, CANCELLED)
    assert.isFalse(step.isLocked)
    assert.isTrue(step.completed)

    await setStatus(step, SCHEDULED)
    assert.deepEqual(notified, [
      ['appointmentCancelled', step.id],
      ['appointmentScheduled', step.id],
    ])
    assert.deepEqual(teamChanges, [
      ['cancelled', advisor.id],
      ['scheduled', advisor.id],
    ])
  })

  test('terminé et absent : seulement l’heure passée, sans notification', async ({ assert }) => {
    const coming = await createStep({ scheduledAt: future() })
    const done = await createStep({ scheduledAt: past() })
    for (const status of [COMPLETED, NO_SHOW]) {
      await assert.rejects(() => setStatus(coming, status), AppointmentNotStartedError)
      await setStatus(done, status)
      await done.refresh()
      assert.equal(done.status, status)
      await setStatus(done, SCHEDULED)
    }
    await setStatus(done, CANCELLED)
    assert.deepEqual(notified, [])
  })

  test('issue déjà notée : revenir d’abord à « planifié » ; étape sans date refusée', async ({
    assert,
  }) => {
    const done = await createStep({ scheduledAt: past(), status: COMPLETED })
    await assert.rejects(() => setStatus(done, CANCELLED), AppointmentStatusConflictError)
    const undated = await createStep({ scheduledAt: null })
    await assert.rejects(() => setStatus(undated, CANCELLED), AppointmentNotScheduledError)
  })

  test('reprogrammer un rendez-vous annulé le remet à « planifié », annoncé comme tel', async ({
    assert,
  }) => {
    const step = await createStep({ scheduledAt: future(), status: CANCELLED })
    await service.update(advisor, employee.id, step.id, {
      scheduledAt: future().plus({ days: 1 }).toISO()!,
    })
    await step.refresh()
    assert.equal(step.status, SCHEDULED)
    assert.deepEqual(notified, [['appointmentScheduled', step.id]])
  })

  test('même horaire : statut et rappel conservés, rien d’annoncé', async ({ assert }) => {
    const at = future()
    const step = await createStep({ scheduledAt: at, status: CANCELLED, remindedFor: at })
    await service.update(advisor, employee.id, step.id, {
      instructions: 'Nouvelle consigne',
      scheduledAt: at.toUTC().toISO()!,
    })
    await step.refresh()
    assert.equal(step.status, CANCELLED)
    assert.equal(step.remindedFor?.toMillis(), at.toMillis())
    assert.deepEqual(notified, [])
  })

  test('date retirée ou étape supprimée : annulation annoncée si le rendez-vous était à venir', async ({
    assert,
  }) => {
    const cleared = await createStep({ scheduledAt: future() })
    await service.update(advisor, employee.id, cleared.id, { scheduledAt: null })
    const deleted = await createStep({ scheduledAt: future() })
    await service.destroy(advisor, employee.id, deleted.id)
    assert.deepEqual(notified, [
      ['appointmentCancelled', cleared.id],
      ['appointmentCancelled', deleted.id],
    ])

    notified.length = 0
    const silent = [
      await createStep({ scheduledAt: past() }),
      await createStep({ scheduledAt: future(), status: CANCELLED }),
      await createStep({ scheduledAt: null }),
    ]
    for (const step of silent) await service.destroy(advisor, employee.id, step.id)
    assert.deepEqual(notified, [])
  })

  test('droit au rappel : rouvert par un nouvel horaire, fermé s’il est pris trop tard', async ({
    assert,
  }) => {
    const step = await createStep({ scheduledAt: future(), remindedFor: future() })
    await service.update(advisor, employee.id, step.id, {
      scheduledAt: future().plus({ days: 2 }).toISO()!,
    })
    await step.refresh()
    assert.isNull(step.remindedFor)

    const soon = DateTime.now().plus({ hours: 1 }).startOf('second')
    await service.update(advisor, employee.id, step.id, { scheduledAt: soon.toISO()! })
    await step.refresh()
    assert.equal(step.remindedFor?.toMillis(), soon.toMillis())
  })
})
