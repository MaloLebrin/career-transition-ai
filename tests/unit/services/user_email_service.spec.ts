import EmailAlreadyUsedException from '#exceptions/email_already_used_exception'
import Organization from '#models/organization'
import User from '#models/user'
import { USERS_EMAIL_UNIQUE_INDEX, UserEmailService } from '#services/user_email_service'
import { createAdvisor, createOrganization } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

const service = new UserEmailService()

async function advisorWithEmail(email: string): Promise<User> {
  const user = await createAdvisor()
  user.email = email
  await user.save()
  return user
}

test.group('UserEmailService.normalize', () => {
  test('retire les espaces et passe en minuscules', ({ assert }) => {
    assert.equal(
      UserEmailService.normalize('  Claire.Conseil@Example.COM '),
      'claire.conseil@example.com'
    )
  })
})

test.group('UserEmailService.findByEmail', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('retrouve le compte sans tenir compte de la casse ni des espaces', async ({ assert }) => {
    const user = await advisorWithEmail('Claire.Conseil@Example.com')

    const found = await service.findByEmail('  CLAIRE.conseil@example.COM ')

    assert.equal(found?.id, user.id)
  })

  test('null si aucun compte ne porte l’adresse', async ({ assert }) => {
    assert.isNull(await service.findByEmail('personne@example.test'))
  })
})

test.group('UserEmailService.isTaken / assertAvailable', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('une adresse d’une autre organisation est prise, casse comprise', async ({ assert }) => {
    await advisorWithEmail('pris@example.test')
    await createOrganization()

    assert.isTrue(await service.isTaken('PRIS@example.test'))
    await assert.rejects(
      () => service.assertAvailable('Pris@Example.test'),
      EmailAlreadyUsedException
    )
  })

  test('l’erreur désigne le champ e-mail du formulaire, `email` par défaut', async ({ assert }) => {
    await advisorWithEmail('pris@example.test')

    const byDefault = await service.assertAvailable('pris@example.test').catch((e) => e)
    const named = await service
      .assertAvailable('pris@example.test', { field: 'ownerEmail' })
      .catch((e) => e)

    assert.equal(byDefault.field, 'email')
    assert.equal(named.field, 'ownerEmail')
  })

  test('le compte lui-même ne se compte pas comme doublon (changement de casse)', async ({
    assert,
  }) => {
    const user = await advisorWithEmail('moi@example.test')

    assert.isFalse(await service.isTaken('MOI@example.test', { exceptUserId: user.id }))
    await service.assertAvailable('Moi@example.test', { exceptUserId: user.id })
  })

  test('une adresse libre passe', async ({ assert }) => {
    assert.isFalse(await service.isTaken('libre@example.test'))
    await service.assertAvailable('libre@example.test')
  })

  test('l’erreur est une erreur de domaine 409, message personnalisable', async ({ assert }) => {
    await advisorWithEmail('pris@example.test')

    try {
      await service.assertAvailable('pris@example.test', { message: 'Déjà pris.' })
      assert.fail('should have thrown')
    } catch (error) {
      assert.instanceOf(error, EmailAlreadyUsedException)
      assert.equal((error as EmailAlreadyUsedException).status, 409)
      assert.equal((error as EmailAlreadyUsedException).code, 'E_EMAIL_ALREADY_USED')
      assert.equal((error as EmailAlreadyUsedException).message, 'Déjà pris.')
    }
  })
})

test.group('users.email — index unique lower(email) (#169)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('la base refuse un second compte à la même adresse, autre organisation et autre casse', async ({
    assert,
  }) => {
    const first = await advisorWithEmail('jumeau@example.test')
    const otherOrg = await createOrganization()

    await assert.rejects(
      () =>
        User.create({
          organizationId: otherOrg.id,
          email: 'JUMEAU@example.test',
          name: 'Jumeau',
          password: 'x',
          role: 'advisor',
        }),
      /users_email_lower_unique/
    )
    assert.notEqual(first.organizationId, otherOrg.id)
  })
})

test.group('UserEmailService.isUniqueViolation', () => {
  test('reconnaît la violation de l’index unique des e-mails, et elle seule', ({ assert }) => {
    assert.isTrue(
      UserEmailService.isUniqueViolation({ code: '23505', constraint: USERS_EMAIL_UNIQUE_INDEX })
    )
    assert.isFalse(
      UserEmailService.isUniqueViolation({ code: '23505', constraint: 'employees_user_id_unique' })
    )
    assert.isFalse(
      UserEmailService.isUniqueViolation({ code: '23503', constraint: USERS_EMAIL_UNIQUE_INDEX })
    )
    assert.isFalse(UserEmailService.isUniqueViolation(new Error('boom')))
    assert.isFalse(UserEmailService.isUniqueViolation(null))
  })
})

test.group('UserEmailService.guardWrite', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('renvoie le résultat de l’écriture', async ({ assert }) => {
    assert.equal(await service.guardWrite(async () => 42), 42)
  })

  test('adresse prise entre le contrôle et l’écriture (course) : 409, pas de 500', async ({
    assert,
  }) => {
    await advisorWithEmail('course@example.test')
    const otherOrg = await createOrganization()

    await assert.rejects(
      () =>
        service.guardWrite(
          () =>
            User.create({
              organizationId: otherOrg.id,
              email: 'Course@example.test',
              name: 'Concurrent',
              password: 'x',
              role: 'advisor',
            }),
          { message: 'Déjà pris.' }
        ),
      'Déjà pris.'
    )
  })

  test('laisse passer les autres erreurs', async ({ assert }) => {
    await assert.rejects(
      () =>
        service.guardWrite(async () => {
          throw new Error('boom')
        }),
      'boom'
    )
  })
})

test.group('UserEmailService — dans une transaction', () => {
  test('findByEmail, isTaken et assertAvailable lisent dans la transaction fournie', async ({
    assert,
  }) => {
    // Transaction distincte de la transaction globale du test : tout y est créé, puis annulé.
    const trx = await db.transaction()
    try {
      const organization = await Organization.create(
        { name: 'Trx org', slug: `trx-org-${Date.now()}` },
        { client: trx }
      )
      const user = await User.create(
        {
          organizationId: organization.id,
          email: 'Dans-La-Trx@example.test',
          name: 'Trx',
          password: 'x',
          role: 'advisor',
        },
        { client: trx }
      )

      const found = await service.findByEmail('dans-la-trx@example.test', trx)
      assert.equal(found?.id, user.id)
      assert.isTrue(await service.isTaken('DANS-LA-TRX@example.test', {}, trx))
      assert.isFalse(
        await service.isTaken('dans-la-trx@example.test', { exceptUserId: user.id }, trx)
      )
      await assert.rejects(
        () => service.assertAvailable('dans-la-trx@example.test', {}, trx),
        EmailAlreadyUsedException
      )
    } finally {
      await trx.rollback()
    }
  })
})
