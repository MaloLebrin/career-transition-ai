import { describe, expect, test } from 'vitest'
import {
  keepTargetActions,
  replaceTargetActions,
  storedTargets,
  targetActions,
  targetKey,
  withoutTargetActions,
} from '#shared/helpers/exercise/target_actions'

const action = { id: 'a1', label: 'Appeler', dueDate: '2030-01-15', done: true }

describe('targetActions', () => {
  test('résultat d’avant #236 ou forme inattendue : aucune action', () => {
    expect([{}, null, 'x', { actions: 'x' }, { actions: [null, {}] }].map(targetActions)).toEqual([
      [],
      [],
      [],
      [],
      [],
    ])
  })

  test('complète une action partielle sans la perdre', () => {
    expect(targetActions({ actions: [action, { label: 'Écrire' }] })).toEqual([
      action,
      { id: 'action-1', label: 'Écrire', dueDate: null, done: false },
    ])
  })
})

describe('storedTargets et withoutTargetActions', () => {
  test('données sans cible : inchangées', () => {
    expect(storedTargets(null)).toEqual([])
    expect(storedTargets({ targets: 'x' })).toEqual([])
    expect(withoutTargetActions({ step: 2 })).toEqual({ step: 2 })
  })

  test('retire les actions sans modifier l’original', () => {
    const data = { targets: [{ id: '1', name: 'AFPA', actions: [action] }] }
    expect(withoutTargetActions(data)).toEqual({ targets: [{ id: '1', name: 'AFPA' }] })
    expect(data.targets[0].actions).toEqual([action])
  })
})

describe('keepTargetActions', () => {
  const stored = { targets: [{ id: '1', name: 'AFPA', actions: [action] }] }

  test('même identifiant : actions conservées, celles reçues ignorées', () => {
    const next = { targets: [{ id: '1', name: 'Afpa Lyon', actions: [{ label: 'Forgée' }] }] }
    expect(keepTargetActions(next, stored)).toEqual({
      targets: [{ id: '1', name: 'Afpa Lyon', actions: [action] }],
    })
  })

  test('sinon même nom, une seule fois ; une cible retirée emporte les siennes', () => {
    const next = {
      targets: [
        { id: '8', name: ' afpa ' },
        { id: '9', name: 'AFPA' },
        { id: '10', name: 'Autre' },
      ],
    }
    const targets = storedTargets(keepTargetActions(next, stored))
    expect(targets.map((target) => targetActions(target).length)).toEqual([1, 0, 0])
    expect(keepTargetActions({ targets: [] }, stored)).toEqual({ targets: [] })
  })
})

describe('replaceTargetActions', () => {
  test('cible désignée par son identifiant, ou sa position sans identifiant', () => {
    const data = { step: 1, targets: [{ id: '1', name: 'A' }, { name: 'B' }] }
    expect(data.targets.map(targetKey)).toEqual(['id:1', 'index:1'])
    expect(replaceTargetActions(data, 'index:1', [action])).toEqual({
      step: 1,
      targets: [
        { id: '1', name: 'A' },
        { name: 'B', actions: [action] },
      ],
    })
    expect(replaceTargetActions(data, 'id:1', [])).toEqual({
      step: 1,
      targets: [{ id: '1', name: 'A', actions: [] }, { name: 'B' }],
    })
  })

  test('cible inconnue : null', () => {
    expect(replaceTargetActions({ targets: [{ id: '1' }] }, 'index:0', [])).toBeNull()
    expect(replaceTargetActions({}, 'id:1', [])).toBeNull()
  })
})
