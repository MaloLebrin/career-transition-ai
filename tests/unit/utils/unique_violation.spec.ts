import ChatConversation from '#models/chat_conversation'
import { createCandidate } from '#tests/support/actors'
import { isUniqueViolation, onUniqueViolation, PG_UNIQUE_VIOLATION } from '#utils/unique_violation'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

const CONSTRAINT = 'chat_conversations_employee_id_unique'

test.group('isUniqueViolation (#173)', () => {
  test('reconnaît le code 23505, avec ou sans contrainte précise', ({ assert }) => {
    const error = { code: PG_UNIQUE_VIOLATION, constraint: CONSTRAINT }
    assert.isTrue(isUniqueViolation(error))
    assert.isTrue(isUniqueViolation(error, CONSTRAINT))
    assert.isFalse(isUniqueViolation(error, 'autre_index'))
    assert.isFalse(isUniqueViolation({ code: '23503', constraint: CONSTRAINT }))
    assert.isFalse(isUniqueViolation(null))
    assert.isFalse(isUniqueViolation('23505'))
  })
})

test.group('onUniqueViolation (#173)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('rend l’écriture quand l’index accepte la ligne', async ({ assert }) => {
    const { employee } = await createCandidate()
    const created = await onUniqueViolation(
      CONSTRAINT,
      (trx) => ChatConversation.create({ employeeId: employee.id }, { client: trx }),
      () => {
        throw new Error('repli inattendu')
      }
    )
    assert.equal(created.employeeId, employee.id)
  })

  test('confie la violation au repli, puis la connexion reste utilisable', async ({ assert }) => {
    const { employee } = await createCandidate()
    const winner = await ChatConversation.create({ employeeId: employee.id })

    const result = await onUniqueViolation(
      CONSTRAINT,
      (trx) => ChatConversation.create({ employeeId: employee.id }, { client: trx }),
      () => ChatConversation.findByOrFail('employeeId', employee.id)
    )

    assert.equal(result.id, winner.id)
    // Savepoint : la transaction englobante n'est pas `aborted`.
    assert.equal(
      await ChatConversation.query()
        .where('employeeId', employee.id)
        .count('* as n')
        .then((r) => Number(r[0].$extras.n)),
      1
    )
  })

  test('sous une transaction de l’appelant, la violation n’annule que le savepoint', async ({
    assert,
  }) => {
    const { employee } = await createCandidate()
    await ChatConversation.create({ employeeId: employee.id })

    const found = await db.transaction(async (trx) => {
      const fallback = await onUniqueViolation(
        CONSTRAINT,
        (inner) => ChatConversation.create({ employeeId: employee.id }, { client: inner }),
        () => 'repli',
        trx
      )
      const row = await ChatConversation.query({ client: trx })
        .where('employeeId', employee.id)
        .first()
      return { fallback, row }
    })

    assert.equal(found.fallback, 'repli')
    assert.isNotNull(found.row)
  })

  test('une violation d’un autre index ou une autre erreur remonte', async ({ assert }) => {
    const { employee } = await createCandidate()
    await ChatConversation.create({ employeeId: employee.id })

    await assert.rejects(() =>
      onUniqueViolation(
        'autre_index',
        (trx) => ChatConversation.create({ employeeId: employee.id }, { client: trx }),
        () => 'repli'
      )
    )
    await assert.rejects(
      () =>
        onUniqueViolation(
          CONSTRAINT,
          async () => {
            throw new Error('boom')
          },
          () => 'repli'
        ),
      'boom'
    )
  })
})
