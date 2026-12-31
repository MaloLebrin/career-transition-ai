import type Employee from '#models/employee'
import Notification from '#models/notification'
import { NotificationService } from '#services/notification_service'
import { TeamNotificationsService, teamRecipientIds } from '#services/team_notifications_service'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { NOTIFICATION_TYPES } from '#shared/constants/notifications'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import type { NotifyInput } from '#shared/types/notification/input'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
  createPlatformOrganization,
} from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const service = new TeamNotificationsService(new NotificationService())

test.group('teamRecipientIds (#221)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('conseiller actif : lui seul, même si le cabinet a un admin', async ({ assert }) => {
    const organization = await createOrganization()
    await createAdmin(organization)
    const advisor = await createAdvisor(organization)
    const { employee } = await createCandidate({ organization, advisor })

    assert.deepEqual(await teamRecipientIds(employee), [advisor.id])
  })

  test('conseiller d’une autre organisation : jamais lui, l’admin du cabinet', async ({
    assert,
  }) => {
    const organization = await createOrganization()
    const admin = await createAdmin(organization)
    const { employee } = await createCandidate({ organization })
    const outsider = await createAdvisor()
    employee.advisorId = outsider.id

    assert.deepEqual(await teamRecipientIds(employee), [admin.id])
  })

  test('conseiller devenu candidat : plus d’accès à la fiche, l’admin est prévenu', async ({
    assert,
  }) => {
    const organization = await createOrganization()
    const admin = await createAdmin(organization)
    const advisor = await createAdvisor(organization)
    const { employee } = await createCandidate({ organization, advisor })
    await advisor.merge({ role: USERS_ROLES.EMPLOYEE }).save()

    assert.deepEqual(await teamRecipientIds(employee), [admin.id])
  })

  test('cabinet sans admin actif : personne', async ({ assert }) => {
    const { employee } = await createCandidate()
    assert.deepEqual(await teamRecipientIds(employee), [])
  })

  test('particulier : expert actif, personne sans expert, admins plateforme s’il est inactif', async ({
    assert,
  }) => {
    const platformAdmin = await createAdmin(await createPlatformOrganization())
    const expert = await createInHouseExpert()
    const { employee: followed } = await createB2cCandidate({ expert })
    const { employee: alone } = await createB2cCandidate()

    assert.deepEqual(await teamRecipientIds(alone), [])
    assert.deepEqual(await teamRecipientIds(followed), [expert.id])

    await expert.merge({ disabledAt: DateTime.now() }).save()
    assert.deepEqual(await teamRecipientIds(followed), [platformAdmin.id])
  })
})

test.group('TeamNotificationsService (#221)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('exercice terminé et analyse prête : id du candidat, libellé, lien', async ({ assert }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { employee } = await createCandidate({ organization, advisor })
    const type = EXERCICE_RESULTS_TYPES.SKILL_MAPPING

    await service.exerciseCompleted(employee, type)
    await service.analysisReady(employee, { id: 7, type })

    const rows = await Notification.query().where('userId', advisor.id).orderBy('id')
    const fiche = `/dashboard/conseiller/employees/${employee.id}`
    assert.deepEqual(
      rows.map(({ title, body, meta }) => ({ title, body, meta })),
      [
        {
          title: `Exercice terminé — candidat #${employee.id}`,
          body: "L'exercice « Cartographie des Compétences » vient d'être complété.",
          meta: { employeeId: employee.id, exerciseType: type, href: fiche },
        },
        {
          title: `Analyse IA disponible — candidat #${employee.id}`,
          body: "L'analyse de l'exercice « Cartographie des Compétences » est prête.",
          meta: {
            exerciseResultId: 7,
            employeeId: employee.id,
            exerciseType: type,
            href: `${fiche}/exercises/results/${type}`,
          },
        },
      ]
    )
  })

  test('PDF demandé par l’équipe : le demandeur seul', async ({ assert }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const admin = await createAdmin(organization)
    const { employee } = await createCandidate({ organization, advisor })

    await service.pdfExportReady(employee, { id: 3, userId: admin.id }, { candidateCanView: true })

    const rows = await Notification.query().where('type', NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED)
    assert.deepEqual(
      rows.map(({ userId, meta }) => ({ userId, href: meta?.href })),
      [{ userId: admin.id, href: `/dashboard/conseiller/employees/${employee.id}/synthesis` }]
    )
  })

  test('PDF demandé par un conseiller qui n’a plus la fiche : l’équipe actuelle (#230)', async ({
    assert,
  }) => {
    const organization = await createOrganization()
    const former = await createAdvisor(organization)
    const advisor = await createAdvisor(organization)
    const { employee } = await createCandidate({ organization, advisor })

    await service.pdfExportReady(employee, { id: 3, userId: former.id }, { candidateCanView: true })

    const rows = await Notification.query().where('type', NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED)
    assert.deepEqual(
      rows.map(({ userId }) => userId),
      [advisor.id]
    )
  })

  test('PDF demandé par le candidat : sa page pour lui, la fiche pour son conseiller', async ({
    assert,
  }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })

    await service.pdfExportReady(employee, { id: 3, userId: user.id }, { candidateCanView: true })

    const rows = await Notification.query().where('type', NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED)
    assert.sameDeepMembers(
      rows.map(({ userId, title, meta }) => ({ userId, title, href: meta?.href })),
      [
        {
          userId: user.id,
          title: 'Votre export PDF est prêt',
          href: '/dashboard/candidat/synthesis',
        },
        {
          userId: advisor.id,
          title: `Export PDF prêt — candidat #${employee.id}`,
          href: `/dashboard/conseiller/employees/${employee.id}/synthesis`,
        },
      ]
    )
  })

  test('PDF demandé par le candidat, partage retiré entre-temps : l’équipe seule (#222)', async ({
    assert,
  }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })

    await service.pdfExportReady(employee, { id: 3, userId: user.id }, { candidateCanView: false })

    const rows = await Notification.query().where('type', NOTIFICATION_TYPES.PDF_EXPORT_COMPLETED)
    assert.deepEqual(
      rows.map(({ userId }) => userId),
      [advisor.id]
    )
  })

  test('un admin en échec n’empêche pas les autres d’être prévenus, l’erreur remonte', async ({
    assert,
  }) => {
    const organization = await createOrganization()
    const first = await createAdmin(organization)
    const second = await createAdmin(organization)
    const { employee } = await createCandidate({ organization })
    const notified: number[] = []
    const flaky = {
      notify: async ({ userId }: NotifyInput) => {
        if (userId === first.id) throw new Error('KO')
        notified.push(userId)
        return null
      },
    } as unknown as NotificationService

    await assert.rejects(
      () =>
        new TeamNotificationsService(flaky).exerciseCompleted(
          employee as Employee,
          EXERCICE_RESULTS_TYPES.DISC
        ),
      'KO'
    )
    assert.deepEqual(notified, [second.id])
  })
})

test.group('TeamNotificationsService.appointmentChanged (#237)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  const at = DateTime.fromISO('2027-01-15T09:00:00.000Z')

  test('conseiller prévenu d’un changement fait par un autre : ni nom, ni e-mail', async ({
    assert,
  }) => {
    const organization = await createOrganization()
    const admin = await createAdmin(organization)
    const advisor = await createAdvisor(organization)
    const { employee } = await createCandidate({ organization, advisor })
    const inputs: NotifyInput[] = []
    const recorder = new TeamNotificationsService({
      async notify(input: NotifyInput) {
        inputs.push(input)
        return null
      },
    } as never)

    for (const kind of ['scheduled', 'rescheduled', 'cancelled'] as const) {
      await recorder.appointmentChanged(employee, { kind, at, stepId: 9 }, admin.id)
    }

    const sheet = `/dashboard/conseiller/employees/${employee.id}`
    assert.deepEqual(
      inputs.map(({ userId, type, email, meta }) => [userId, type, email, meta.href]),
      [
        [advisor.id, NOTIFICATION_TYPES.APPOINTMENT_SCHEDULED, false, `${sheet}/steps/9`],
        [advisor.id, NOTIFICATION_TYPES.APPOINTMENT_RESCHEDULED, false, `${sheet}/steps/9`],
        [advisor.id, NOTIFICATION_TYPES.APPOINTMENT_CANCELLED, false, sheet],
      ]
    )
    assert.notInclude(JSON.stringify(inputs), employee.name)
    assert.isTrue(inputs.every(({ meta }) => meta.employeeId === employee.id))
  })

  test('auteur du changement, conseiller désactivé ou absent : personne', async ({ assert }) => {
    const organization = await createOrganization()
    const admin = await createAdmin(organization)
    const advisor = await createAdvisor(organization)
    const followed = await createCandidate({ organization, advisor })
    const orphan = await createCandidate({ organization })
    const change = { kind: 'cancelled' as const, at, stepId: 9 }

    await service.appointmentChanged(followed.employee, change, advisor.id)
    await service.appointmentChanged(orphan.employee, change, advisor.id)
    await advisor.merge({ disabledAt: DateTime.now() }).save()
    await service.appointmentChanged(followed.employee, change, admin.id)

    assert.lengthOf(await Notification.query().whereIn('userId', [advisor.id, admin.id]), 0)
  })
})
