import { transferChatConversationValidator } from '#validators/chat/transfer_conversation_validator'
import { test } from '@japa/runner'

test.group('transferChatConversationValidator (#216)', () => {
  test('accepte l’id d’un expert', async ({ assert }) => {
    assert.deepEqual(await transferChatConversationValidator.validate({ expertUserId: '7' }), {
      expertUserId: 7,
    })
  })

  test('refuse un id absent, nul, décimal ou non numérique', async ({ assert }) => {
    for (const expertUserId of [undefined, 0, 1.5, 'expert']) {
      await assert.rejects(() => transferChatConversationValidator.validate({ expertUserId }))
    }
  })
})
