import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import SendAppointmentRemindersJob from '#jobs/send_appointment_reminders_job'
import Notification from '#models/notification'
import { MailService } from '#services/mail/mail_service'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { createCandidate } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

test.group('SendAppointmentRemindersJob (#237)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('envoie le rappel et son e-mail une seule fois, même rejoué', async ({ assert }) => {
    const sent: Array<{ subject: string; html?: string; text?: string }> = []
    const original = MailService.prototype.send
    MailService.prototype.send = async function (mail: never) {
      sent.push(mail)
    } as never
    try {
      const { user, employee } = await createCandidate()
      await SupportPlanStepFactory.merge({
        employeeId: employee.id,
        title: 'Titre confidentiel',
        scheduledAt: DateTime.now()
          .setZone('Europe/Paris')
          .plus({ days: 1 })
          .set({ hour: 10, minute: 0, second: 0, millisecond: 0 }),
      }).create()

      await SendAppointmentRemindersJob.dispatch({}).toQueue('default')
      await SendAppointmentRemindersJob.dispatch({}).toQueue('default')

      const reminders = await Notification.query()
        .where('userId', user.id)
        .where('type', NOTIFICATION_TYPES.APPOINTMENT_REMINDER)
      assert.lengthOf(reminders, 1)
      assert.lengthOf(sent, 1)
      assert.equal(sent[0].subject, 'Rappel de votre rendez-vous de demain')
      assert.notInclude(JSON.stringify(sent[0]), 'confidentiel')
    } finally {
      MailService.prototype.send = original
    }
  })
})
