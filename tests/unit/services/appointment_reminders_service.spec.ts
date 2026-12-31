import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import type Employee from '#models/employee'
import Notification from '#models/notification'
import type SupportPlanStep from '#models/support_plan_step'
import type User from '#models/user'
import { AppointmentRemindersService, remindedSlot } from '#services/appointment_reminders_service'
import { CandidateArchiveService } from '#services/candidate_archive_service'
import { CandidateNotificationsService } from '#services/candidate_notifications_service'
import { NotificationService } from '#services/notification_service'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { createAdvisor, createB2cCandidate, createCandidate } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const paris = (iso: string) => DateTime.fromISO(iso, { zone: 'Europe/Paris' })
const NOW = paris('2027-03-10T09:05')
const TOMORROW = paris('2027-03-11T10:00')

const candidateNotifications = new CandidateNotificationsService(new NotificationService())
const makeService = (notifications: unknown = candidateNotifications) =>
  new AppointmentRemindersService(notifications as never, new CandidateArchiveService())
const service = makeService()

const appointment = (employee: Employee, overrides: Partial<SupportPlanStep> = {}) =>
  SupportPlanStepFactory.merge({
    employeeId: employee.id,
    title: 'Bilan confidentiel',
    instructions: 'Consigne confidentielle',
    locationOrLink: 'https://visio.example.test/secret',
    isLocked: false,
    scheduledAt: TOMORROW,
    ...overrides,
  }).create()

const remindersOf = (user: User) =>
  Notification.query()
    .where('userId', user.id)
    .where('type', NOTIFICATION_TYPES.APPOINTMENT_REMINDER)
    .orderBy('id')

test.group('remindedSlot (#237)', () => {
  const slot = paris('2027-03-28T09:00')

  test('ouvre le droit au rappel avant la veille, le ferme à partir de la veille 0 h', ({
    assert,
  }) => {
    assert.isNull(remindedSlot(slot, paris('2027-03-26T23:59')))
    assert.equal(remindedSlot(slot, paris('2027-03-27T00:00')), slot)
    assert.equal(remindedSlot(slot, paris('2027-04-01T00:00')), slot)
    assert.isNull(remindedSlot(null))
  })
})

test.group('AppointmentRemindersService.sendForTomorrow (#237)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('rappelle le candidat une seule fois, même joué deux fois, sans contenu du plan', async ({
    assert,
  }) => {
    const advisor = await createAdvisor()
    const { user, employee } = await createCandidate({ advisor })
    const step = await appointment(employee)

    assert.deepEqual(await service.sendForTomorrow(NOW), { sent: 1, failed: 0 })
    assert.deepEqual(await service.sendForTomorrow(NOW.plus({ hours: 1 })), { sent: 0, failed: 0 })

    const [reminder, ...others] = await remindersOf(user)
    assert.lengthOf(others, 0)
    assert.equal(reminder.title, 'Rappel : rendez-vous le 11 mars 2027 à 10:00')
    assert.notMatch(JSON.stringify(reminder.serialize()), /confidentiel|visio/)
    assert.equal(reminder.meta?.href, `/dashboard/candidat/steps/${step.id}`)
    // Le conseiller lit ses rendez-vous dans l'application : aucun rappel.
    assert.lengthOf(await remindersOf(advisor), 0)
  })

  test('deux passages simultanés : un seul rappel', async ({ assert }) => {
    const { user, employee } = await createCandidate()
    await appointment(employee)

    const results = await Promise.all([service.sendForTomorrow(NOW), service.sendForTomorrow(NOW)])

    assert.equal(results[0].sent + results[1].sent, 1)
    assert.lengthOf(await remindersOf(user), 1)
  })

  test('horaire modifié après le rappel : un nouveau rappel', async ({ assert }) => {
    const { user, employee } = await createCandidate()
    const step = await appointment(employee)
    await service.sendForTomorrow(NOW)

    await step.merge({ scheduledAt: paris('2027-03-20T15:00') }).save()
    await service.sendForTomorrow(NOW)
    assert.lengthOf(await remindersOf(user), 1)

    await service.sendForTomorrow(paris('2027-03-19T09:05'))
    const reminders = await remindersOf(user)
    assert.lengthOf(reminders, 2)
    assert.include(reminders[1].title, '20 mars 2027 à 15:00')
  })

  test('jour civil de Paris : première et dernière heure de demain, rien autour', async ({
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    const at = (iso: string) => appointment(employee, { scheduledAt: paris(iso) })
    await at('2027-03-09T10:00')
    await at('2027-03-10T23:59')
    await at('2027-03-11T00:00')
    await at('2027-03-11T23:59')
    await at('2027-03-12T00:00')

    await service.sendForTomorrow(NOW)

    const reminders = await remindersOf(user)
    assert.deepEqual(
      reminders.map(({ title }) => title.slice(-5)),
      ['00:00', '23:59']
    )
  })

  test('changement d’heure : la veille du jour de 23 h, l’heure de Paris est juste', async ({
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    // Heure d'été le 28 mars 2027 à 2 h : 9 h à Paris = 7 h UTC, contre 8 h UTC la veille.
    await appointment(employee, { scheduledAt: DateTime.fromISO('2027-03-28T07:00:00Z') })
    // Lundi 29 à 0 h : 23 h après dimanche 0 h, déjà « après-demain ».
    await appointment(employee, { scheduledAt: paris('2027-03-29T00:00') })

    await service.sendForTomorrow(paris('2027-03-27T09:05'))

    const reminders = await remindersOf(user)
    assert.lengthOf(reminders, 1)
    assert.include(reminders[0].title, '28 mars 2027 à 09:00')
  })

  test('rien pour un rendez-vous annulé, terminé, absent, ou pris trop tard', async ({
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    await appointment(employee, { status: APPOINTMENTS_STATUSES.CANCELLED })
    await appointment(employee, { status: APPOINTMENTS_STATUSES.COMPLETED })
    await appointment(employee, { status: APPOINTMENTS_STATUSES.NO_SHOW })
    await appointment(employee, { remindedFor: TOMORROW })

    assert.deepEqual(await service.sendForTomorrow(NOW), { sent: 0, failed: 0 })
    assert.lengthOf(await remindersOf(user), 0)
  })

  test('compte désactivé, supprimé ou candidat de cabinet archivé : rien ; particulier archivé : rappelé', async ({
    assert,
  }) => {
    const disabled = await createCandidate()
    await disabled.user.merge({ disabledAt: DateTime.now() }).save()
    const deleted = await createCandidate()
    await deleted.user.merge({ deletedAt: DateTime.now() }).save()
    const archived = await createCandidate()
    await archived.employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
    const individual = await createB2cCandidate()
    await individual.employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
    for (const { employee } of [disabled, deleted, archived, individual]) {
      await appointment(employee)
    }

    assert.deepEqual(await service.sendForTomorrow(NOW), { sent: 1, failed: 0 })
    for (const { user } of [disabled, deleted, archived]) {
      assert.lengthOf(await remindersOf(user), 0)
    }
    assert.lengthOf(await remindersOf(individual.user), 1)
  })

  test('étape verrouillée : le lien mène à l’accueil, jamais à une page 404', async ({
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    await appointment(employee, { isLocked: true })
    await service.sendForTomorrow(NOW)
    const [reminder] = await remindersOf(user)
    assert.equal(reminder.meta?.href, '/dashboard/candidat')
  })

  test('un envoi en échec n’arrête pas les autres et sera retenté', async ({ assert }) => {
    const first = await createCandidate()
    const second = await createCandidate()
    const failing = await appointment(first.employee)
    await appointment(second.employee)
    const flaky = makeService({
      async appointmentReminder(employee: Employee, step: SupportPlanStep) {
        if (step.id === failing.id) throw new Error('panne')
        return candidateNotifications.appointmentReminder(employee, step)
      },
    })

    assert.deepEqual(await flaky.sendForTomorrow(NOW), { sent: 1, failed: 1 })
    assert.lengthOf(await remindersOf(second.user), 1)

    assert.deepEqual(await service.sendForTomorrow(NOW), { sent: 1, failed: 0 })
    assert.lengthOf(await remindersOf(first.user), 1)
    assert.lengthOf(await remindersOf(second.user), 1)
  })
})
