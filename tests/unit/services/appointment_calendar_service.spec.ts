import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import { SupportPlanStepNotFoundError } from '#exceptions/support_plan_step_errors'
import type SupportPlanStep from '#models/support_plan_step'
import { AppointmentCalendarService } from '#services/appointment_calendar_service'
import { SupportPlanStepDetailsService } from '#services/support_plan_step_details_service'
import { APPOINTMENTS_STATUSES } from '#shared/constants/appointment'
import { createAdvisor, createCandidate, createOrganization } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const service = new AppointmentCalendarService(new SupportPlanStepDetailsService())

async function seed(overrides: Partial<SupportPlanStep> = {}) {
  const organization = await createOrganization()
  const advisor = await createAdvisor(organization)
  const { user, employee } = await createCandidate({ organization, advisor })
  const step = await SupportPlanStepFactory.merge({
    employeeId: employee.id,
    title: 'Bilan, suite',
    instructions: 'consigne-interne',
    notes: 'note-interne',
    isLocked: false,
    scheduledAt: DateTime.fromISO('2030-01-15T10:00', { zone: 'Europe/Paris' }),
    ...overrides,
  }).create()
  return { advisor, user, employee, step }
}

const lineOf = (ics: string, name: string) =>
  ics
    .replace(/\r\n /g, '')
    .split('\r\n')
    .find((line) => line.startsWith(`${name}:`))

test.group('AppointmentCalendarService (#237)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('candidat : titre échappé, ni consigne ni note', async ({ assert }) => {
    const { user, step } = await seed()
    const file = await service.forCandidate(user, step.id)
    assert.equal(file.fileName, `rendez-vous-${step.id}.ics`)
    assert.equal(lineOf(file.content, 'SUMMARY'), 'SUMMARY:Rendez-vous : Bilan\\, suite')
    assert.notMatch(file.content, /interne/)
  })

  test('équipe : id du candidat, jamais son nom ni son e-mail ; même UID que le candidat', async ({
    assert,
  }) => {
    const { advisor, user, employee, step } = await seed()
    const team = await service.forTeam(advisor, employee.id, step.id)
    const candidate = await service.forCandidate(user, step.id)
    assert.equal(lineOf(team.content, 'SUMMARY'), `SUMMARY:Rendez-vous\\, candidat #${employee.id}`)
    assert.notInclude(team.content, employee.name)
    assert.notInclude(team.content, employee.email)
    assert.equal(lineOf(team.content, 'UID'), lineOf(candidate.content, 'UID'))
  })

  test('une modification garde l’UID et augmente la séquence ; annulé est repris', async ({
    assert,
  }) => {
    const { user, step } = await seed()
    const sequence = (ics: string) => Number(lineOf(ics, 'SEQUENCE')?.split(':')[1])
    const before = await service.forCandidate(user, step.id)

    await step
      .merge({
        status: APPOINTMENTS_STATUSES.CANCELLED,
        createdAt: step.createdAt.minus({ minutes: 1 }),
      })
      .save()
    const after = await service.forCandidate(user, step.id)

    assert.equal(lineOf(after.content, 'UID'), lineOf(before.content, 'UID'))
    assert.isAbove(sequence(after.content), sequence(before.content))
    assert.equal(lineOf(after.content, 'STATUS'), 'STATUS:CANCELLED')
    assert.match(lineOf(after.content, 'SUMMARY')!, /^SUMMARY:Annulé : /)
  })

  test('étape sans date → 404', async ({ assert }) => {
    const { advisor, user, employee, step } = await seed({ scheduledAt: null })
    await assert.rejects(() => service.forCandidate(user, step.id), SupportPlanStepNotFoundError)
    await assert.rejects(
      () => service.forTeam(advisor, employee.id, step.id),
      SupportPlanStepNotFoundError
    )
  })
})
