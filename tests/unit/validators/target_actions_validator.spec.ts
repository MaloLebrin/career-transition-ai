import { TARGET_ACTION_LIMITS } from '#shared/helpers/exercise/target_actions'
import { targetActionsValidator } from '#validators/exercise/target_actions_validator'
import { test } from '@japa/runner'

const action = (overrides: Record<string, unknown> = {}) => ({
  id: 'a1',
  label: 'Appeler',
  dueDate: null,
  done: false,
  ...overrides,
})

const validate = (actions: unknown[], target: unknown = 'id:1') =>
  targetActionsValidator.validate({ target, actions } as any)

test.group('targetActionsValidator (#236)', () => {
  test('accepte une liste vide, une échéance ou non, et rien d’autre que les champs connus', async ({
    assert,
  }) => {
    const empty = await validate([])
    assert.deepEqual(empty.actions, [])
    const { actions } = await validate([
      action({ label: ' Appeler ', extra: 'x' }),
      action({ id: 'a2', dueDate: '2030-01-15', done: true }),
    ])
    assert.deepEqual(actions, [
      action(),
      action({ id: 'a2', dueDate: '2030-01-15', done: true }),
    ] as any)
  })

  test('refuse libellé vide ou trop long, échéance invalide, doublon et liste trop longue', async ({
    assert,
  }) => {
    const { LABEL_LENGTH, PER_TARGET, TARGET_KEY_LENGTH } = TARGET_ACTION_LIMITS
    const refused = [
      [action({ label: '  ' })],
      [action({ label: 'x'.repeat(LABEL_LENGTH + 1) })],
      [action({ dueDate: '2030-02-31' })],
      [action({ dueDate: 'demain' })],
      [action(), action()],
      Array.from({ length: PER_TARGET + 1 }, (_, index) => action({ id: `a${index}` })),
    ]
    for (const actions of refused) await assert.rejects(() => validate(actions))
    await assert.rejects(() => validate([], 'x'.repeat(TARGET_KEY_LENGTH + 1)))
  })
})
