import { CandidatePaymentFactory } from '#database/factories/candidate_payment_factory'
import { ExpertRequestFactory } from '#database/factories/expert_request_factory'
import CandidatePayment from '#models/candidate_payment'
import Employee from '#models/employee'
import User from '#models/user'
import type { InactiveAccountsService } from '#services/inactive_accounts_service'
import { UserActivityService } from '#services/user_activity_service'
import { PAYMENT_STATUSES } from '#shared/constants/billing'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { RETENTION_SWEEP } from '#shared/constants/retention'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createPlatformOrganization,
  createSuperAdmin,
  createUser,
} from '#tests/support/actors'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import { captureErrors, fakeInactiveAccounts, setActivity } from '#tests/support/inactivity'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const NOW = DateTime.fromISO('2032-06-15T04:30:00', { zone: 'Europe/Paris' })
const clock = () => NOW
/** Échéance exacte des trois ans, et date où l'avertissement devient possible. */
const EXPIRY = NOW.minus({ years: 3 })
const WARNING = EXPIRY.plus({ days: 30 })

/** Dates d'un compte effaçable : inactif depuis plus de trois ans, averti depuis plus de 30 jours. */
const ERASABLE = {
  lastActivityAt: EXPIRY.minus({ minutes: 1 }),
  inactivityWarnedAt: NOW.minus({ days: 31 }),
}

/** Nombre de comptes effacés par un passage à cette heure. */
async function erasedAt(service: InactiveAccountsService, at: () => DateTime): Promise<number> {
  const { erased } = await service.sweep(at)
  return erased
}

let errors: ReturnType<typeof captureErrors>

test.group('InactiveAccountsService (#195)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    errors = captureErrors()
    return () => {
      errors.restore()
      restoreCloudinary()
    }
  })

  test('parcours complet : avertissement, préavis de 30 jours, puis effacement', async ({
    assert,
  }) => {
    const { user, employee } = await createB2cCandidate()
    const start = DateTime.fromISO('2030-01-10T10:00:00', { zone: 'Europe/Paris' })
    await setActivity(user, { lastActivityAt: start })
    const { service, sent } = fakeInactiveAccounts()

    const nights = Array.from({ length: 40 }, (_, index) =>
      start
        .plus({ years: 3 })
        .minus({ days: 32 })
        .plus({ days: index })
        .set({ hour: 4, minute: 30 })
    )
    const erasures: DateTime[] = []
    for (const night of nights) {
      const result = await service.sweep(() => night)
      if (result.erased > 0) erasures.push(night)
    }

    assert.lengthOf(sent, 1)
    assert.lengthOf(erasures, 1)
    assert.isTrue(erasures[0] >= start.plus({ years: 3 }))
    assert.isNull(await User.find(user.id))
    assert.isNull(await Employee.find(employee.id))
  })

  test('borne des trois ans : effacé juste après, gardé à l’échéance exacte et avant', async ({
    assert,
  }) => {
    const [after, exact, before] = [
      await createB2cCandidate(),
      await createB2cCandidate(),
      await createB2cCandidate(),
    ]
    await setActivity(after.user, ERASABLE)
    await setActivity(exact.user, { ...ERASABLE, lastActivityAt: EXPIRY })
    await setActivity(before.user, { ...ERASABLE, lastActivityAt: EXPIRY.plus({ minutes: 1 }) })

    const result = await fakeInactiveAccounts().service.sweep(clock)

    assert.equal(result.erased, 1)
    assert.isNull(await User.find(after.user.id))
    assert.isNotNull(await User.find(exact.user.id))
    assert.isNotNull(await User.find(before.user.id))
  })

  test('borne du préavis : pas d’effacement avant 30 jours révolus', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    await setActivity(user, { ...ERASABLE, inactivityWarnedAt: NOW.minus({ days: 30 }) })
    const { service, sent } = fakeInactiveAccounts()

    assert.equal(await erasedAt(service, clock), 0)
    assert.lengthOf(sent, 0)
    assert.equal(await erasedAt(service, () => NOW.plus({ minutes: 1 })), 1)
  })

  test('borne de l’avertissement : 30 jours avant l’échéance, pas plus tôt', async ({ assert }) => {
    const { user: due } = await createB2cCandidate()
    const { user: early } = await createB2cCandidate()
    await setActivity(due, { lastActivityAt: WARNING.minus({ minutes: 1 }) })
    await setActivity(early, { lastActivityAt: WARNING })
    const { service, sent } = fakeInactiveAccounts()

    const result = await service.sweep(clock)

    assert.equal(result.warned, 1)
    assert.deepEqual(
      sent.map((message) => message.metadata?.userId),
      [due.id]
    )
    await due.refresh()
    assert.equal(due.inactivityWarnedAt?.toMillis(), NOW.toMillis())
  })

  test('sans avertissement, un compte échu est averti et jamais effacé dans la foulée', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    await setActivity(user, { lastActivityAt: NOW.minus({ years: 5 }) })
    const { service, sent } = fakeInactiveAccounts()

    assert.include(await service.sweep(clock), { erased: 0, warned: 1 })
    assert.include(await service.sweep(() => NOW.plus({ days: 29 })), { erased: 0, warned: 0 })
    assert.lengthOf(sent, 1)
    // La date annoncée laisse le préavis entier, même si les trois ans sont passés.
    assert.include(sent[0].subject, '15 juillet 2032')
    assert.isNotNull(await User.find(user.id))
  })

  test('un compte existant à la migration n’est ni averti ni effacé avant l’échéance', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    // Compte ancien, créé bien avant : seule compte la date posée par la migration.
    await User.query()
      .where('id', user.id)
      .update({ createdAt: DateTime.now().minus({ years: 6 }).toSQL() })
    await user.refresh()
    const migratedAt = user.lastActivityAt
    assert.isBelow(Math.abs(migratedAt.diffNow('minutes').minutes), 5)
    const { service, sent } = fakeInactiveAccounts()

    const beforeWarning = migratedAt.plus({ years: 3 }).minus({ days: 32 })
    assert.include(await service.sweep(() => beforeWarning), { erased: 0, warned: 0 })
    assert.lengthOf(sent, 0)

    // Même averti à tort bien plus tôt, il n'est pas effacé avant trois ans.
    await setActivity(user, {
      inactivityWarnedAt: migratedAt.plus({ years: 3 }).minus({ days: 40 }),
    })
    const justBefore = migratedAt.plus({ years: 3 }).minus({ minutes: 1 })
    assert.equal(await erasedAt(service, () => justBefore), 0)
    assert.isNotNull(await User.find(user.id))
  })

  test('une connexion après l’avertissement annule tout', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    await setActivity(user, ERASABLE)

    await new UserActivityService().recordLogin(user)

    await user.refresh()
    assert.isNull(user.inactivityWarnedAt)
    const { service, sent } = fakeInactiveAccounts()
    assert.include(await service.sweep(() => DateTime.now()), { erased: 0, warned: 0 })
    assert.lengthOf(sent, 0)
  })

  test('un avertissement antérieur à la dernière activité ne vaut rien', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    await setActivity(user, {
      lastActivityAt: ERASABLE.lastActivityAt,
      inactivityWarnedAt: ERASABLE.lastActivityAt.minus({ days: 1 }),
    })

    assert.equal(await erasedAt(fakeInactiveAccounts().service, clock), 0)
  })

  test('un avertissement périmé (90 jours) est renvoyé au lieu d’effacer', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    await setActivity(user, { ...ERASABLE, inactivityWarnedAt: NOW.minus({ days: 91 }) })
    const { service, sent } = fakeInactiveAccounts()

    assert.include(await service.sweep(clock), { erased: 0, warned: 1 })
    assert.lengthOf(sent, 1)
  })

  test('e-mail en échec : rien n’est marqué ni effacé, signalé sans identité, réessayé le lendemain', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    await setActivity(user, { lastActivityAt: NOW.minus({ years: 4 }) })
    const failing = fakeInactiveAccounts({
      onSend: () => {
        throw new Error('provider down')
      },
    })

    assert.include(await failing.service.sweep(clock), { erased: 0, warned: 0, warnFailed: 1 })
    await user.refresh()
    assert.isNull(user.inactivityWarnedAt)
    assert.lengthOf(errors.reports, 1)
    const context = JSON.stringify(errors.reports[0].context)
    assert.include(context, String(user.id))
    assert.notInclude(context, user.email)
    assert.notInclude(context, user.name)

    // Même nuit : pas de nouvel essai. Des mois d'échecs : toujours pas d'effacement.
    assert.include(await failing.service.sweep(clock), { warned: 0, warnFailed: 0 })
    assert.include(await failing.service.sweep(() => NOW.plus({ days: 60 })), {
      erased: 0,
      warnFailed: 1,
    })

    const working = fakeInactiveAccounts()
    assert.include(await working.service.sweep(() => NOW.plus({ days: 61 })), { warned: 1 })
  })

  test('une panne d’e-mail arrête la série après quelques échecs', async ({ assert }) => {
    for (let index = 0; index < RETENTION_SWEEP.MAX_CONSECUTIVE_MAIL_ERRORS + 2; index++) {
      const { user } = await createB2cCandidate()
      await setActivity(user, { lastActivityAt: NOW.minus({ years: 4 }) })
    }
    const { service } = fakeInactiveAccounts({
      onSend: () => {
        throw new Error('provider down')
      },
    })

    const result = await service.sweep(clock)

    assert.equal(result.warnFailed, RETENTION_SWEEP.MAX_CONSECUTIVE_MAIL_ERRORS)
  })

  test('fournisseur qui ne remet rien (console) : aucun avertissement compté, signalé', async ({
    assert,
  }) => {
    const { user } = await createB2cCandidate()
    await setActivity(user, { lastActivityAt: NOW.minus({ years: 4 }) })
    const { service, sent } = fakeInactiveAccounts({ simulated: true })

    assert.include(await service.sweep(clock), { warned: 0, warnFailed: 1 })
    await user.refresh()
    assert.isNull(user.inactivityWarnedAt)
    assert.lengthOf(sent, 0)
    assert.lengthOf(errors.reports, 1)
  })

  test('connexion pendant l’envoi : l’avertissement n’est pas enregistré', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    await setActivity(user, { lastActivityAt: NOW.minus({ years: 4 }) })
    const { service } = fakeInactiveAccounts({
      onSend: () => setActivity(user, { lastActivityAt: NOW, inactivityWarnedAt: null }),
    })

    await service.sweep(clock)

    await user.refresh()
    assert.isNull(user.inactivityWarnedAt)
  })

  test('rejoué deux fois : ni second e-mail, ni second effacement, ni erreur', async ({
    assert,
  }) => {
    const { user: toErase } = await createB2cCandidate()
    const { user: toWarn } = await createB2cCandidate()
    await setActivity(toErase, ERASABLE)
    await setActivity(toWarn, { lastActivityAt: WARNING.minus({ days: 1 }) })
    const { service, sent } = fakeInactiveAccounts()

    assert.include(await service.sweep(clock), { erased: 1, warned: 1 })
    assert.include(await service.sweep(clock), {
      erased: 0,
      skipped: 0,
      eraseFailed: 0,
      warned: 0,
      warnFailed: 0,
    })
    assert.lengthOf(sent, 1)
    assert.lengthOf(errors.reports, 0)
  })

  test('les paiements réglés restent en base, anonymisés', async ({ assert }) => {
    const { user, employee } = await createB2cCandidate({ paid: true })
    await setActivity(user, ERASABLE)
    const payment = await CandidatePayment.findByOrFail('employeeId', employee.id)

    assert.equal(await erasedAt(fakeInactiveAccounts().service, clock), 1)

    await payment.refresh()
    assert.isNull(payment.employeeId)
    assert.isNull(payment.userId)
    assert.equal(payment.status, PAYMENT_STATUSES.PAID)
  })

  test('comptes hors périmètre : ni avertis, ni effacés, ni signalés', async ({ assert }) => {
    const platform = await createPlatformOrganization()
    const cabinet = await createCandidate()
    const platformB2b = await createCandidate({ advisor: await createInHouseExpert() })
    const b2cOutsidePlatform = await createCandidate()
    await b2cOutsidePlatform.employee.merge({ accountType: ACCOUNT_TYPES.B2C }).save()
    // Fiche `b2c` rattachée à un compte d'équipe : le rôle suffit à l'exclure.
    const promoted = await createB2cCandidate()
    await promoted.user.merge({ role: USERS_ROLES.ADMIN }).save()

    const accounts = {
      'candidat de cabinet': cabinet.user,
      'candidat b2b de la plateforme': platformB2b.user,
      'fiche b2c hors plateforme': b2cOutsidePlatform.user,
      'admin avec fiche b2c': promoted.user,
      'candidat sans fiche': await createUser(USERS_ROLES.EMPLOYEE, platform),
      'conseiller': await createAdvisor(),
      'admin de cabinet': await createAdmin(),
      'admin de la plateforme': await createAdmin(platform),
      'expert': await createInHouseExpert(),
      'super admin': await createSuperAdmin(platform),
    }
    const users = Object.entries(accounts)
    for (const [index, [, user]] of users.entries()) {
      // Moitié prête à effacer, moitié jamais avertie : les deux étapes sont couvertes.
      await setActivity(user, {
        lastActivityAt: NOW.minus({ years: 10 }),
        inactivityWarnedAt: index % 2 === 0 ? NOW.minus({ days: 31 }) : null,
      })
    }
    const { service, sent } = fakeInactiveAccounts()

    const first = await service.sweep(clock)
    for (const [index, [, user]] of users.entries()) {
      await setActivity(user, { inactivityWarnedAt: index % 2 ? NOW.minus({ days: 31 }) : null })
    }
    const second = await service.sweep(clock)

    for (const result of [first, second]) {
      assert.deepEqual(result, {
        erased: 0,
        skipped: 0,
        eraseFailed: 0,
        blocked: 0,
        warned: 0,
        warnFailed: 0,
      })
    }
    assert.lengthOf(sent, 0)
    for (const [label, user] of users) {
      assert.isNotNull(await User.find(user.id), label)
    }
    assert.isNotNull(await Employee.find(cabinet.employee.id))
  })

  test('comptes à traiter à la main : gardés, non avertis, signalés une fois par id', async ({
    assert,
  }) => {
    const disabled = await createB2cCandidate()
    await disabled.user.merge({ disabledAt: DateTime.now() }).save()
    const supported = await createB2cCandidate({ expert: await createInHouseExpert() })
    const pendingPayment = await createB2cCandidate()
    await CandidatePaymentFactory.merge({
      employeeId: pendingPayment.employee.id,
      userId: pendingPayment.user.id,
      organizationId: pendingPayment.employee.organizationId,
      status: PAYMENT_STATUSES.PENDING,
    }).create()
    const pendingRequest = await createB2cCandidate()
    await ExpertRequestFactory.merge({
      employeeId: pendingRequest.employee.id,
      organizationId: pendingRequest.employee.organizationId,
    }).create()
    const blocked = [disabled, supported, pendingPayment, pendingRequest]
    for (const { user } of blocked) await setActivity(user, ERASABLE)
    const { service, sent } = fakeInactiveAccounts()

    const result = await service.sweep(clock)

    assert.include(result, { erased: 0, blocked: 4, warned: 0 })
    assert.lengthOf(sent, 0)
    assert.lengthOf(errors.reports, 1)
    assert.deepEqual(
      errors.reports[0].context.extra?.userIds,
      blocked.map(({ user }) => user.id).sort((a, b) => a - b)
    )
    for (const { user } of blocked) assert.isNotNull(await User.find(user.id))
  })

  test('accompagnement terminé : l’effacement reprend', async ({ assert }) => {
    const { user, employee } = await createB2cCandidate({ expert: await createInHouseExpert() })
    await employee.merge({ status: EMPLOYEES_STATUS.COMPLETED }).save()
    await setActivity(user, ERASABLE)

    assert.equal(await erasedAt(fakeInactiveAccounts().service, clock), 1)
  })

  test('un changement d’adresse annule l’avertissement parti à l’ancienne', async ({ assert }) => {
    const { user } = await createB2cCandidate()
    await setActivity(user, ERASABLE)
    await user.refresh()

    await user.merge({ name: 'Autre nom' }).save()
    assert.isNotNull(user.inactivityWarnedAt)
    await user.merge({ email: 'nouvelle@example.com' }).save()

    await user.refresh()
    assert.isNull(user.inactivityWarnedAt)
  })
})
