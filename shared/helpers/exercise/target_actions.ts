import type { TargetAction } from '#shared/types/exercise/tool'

/** Tailles maximales du plan d'action d'une cible (#236), contrôlées par le serveur. */
export const TARGET_ACTION_LIMITS = {
  PER_TARGET: 20,
  LABEL_LENGTH: 200,
  ID_LENGTH: 40,
  TARGET_KEY_LENGTH: 100,
} as const

type StoredTarget = Record<string, unknown>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Cibles lisibles de données de ciblage ; tableau vide pour toute autre forme. */
export function storedTargets(data: unknown): StoredTarget[] {
  return isRecord(data) && Array.isArray(data.targets) ? data.targets.filter(isRecord) : []
}

/** Actions d'une cible. Un résultat d'avant #236 n'en porte pas : liste vide. */
export function targetActions(target: unknown): TargetAction[] {
  if (!isRecord(target) || !Array.isArray(target.actions)) return []
  return target.actions
    .filter(isRecord)
    .filter((action) => typeof action.label === 'string' && action.label.trim() !== '')
    .map((action, index) => ({
      id: typeof action.id === 'string' && action.id ? action.id : `action-${index}`,
      label: action.label as string,
      dueDate: typeof action.dueDate === 'string' && action.dueDate ? action.dueDate : null,
      done: action.done === true,
    }))
}

const hasId = (target: StoredTarget) => target.id !== undefined && target.id !== null

/** Désigne une cible : son identifiant, sinon sa position (anciens résultats sans `id`). */
export function targetKey(target: { id?: unknown }, index: number): string {
  return hasId(target) ? `id:${String(target.id)}` : `index:${index}`
}

/** Copie sans plan d'action : prompt IA, brouillon, comparaison des réponses. */
export function withoutTargetActions<T>(data: T): T {
  if (!isRecord(data) || !Array.isArray(data.targets)) return data
  return {
    ...data,
    targets: data.targets.map((target) => {
      if (!isRecord(target)) return target
      const copy = { ...target }
      delete copy.actions
      return copy
    }),
  } as T
}

const nameOf = (target: StoredTarget) =>
  String(target.name ?? '')
    .trim()
    .toLowerCase()

/**
 * Nouvelles réponses de ciblage avec les actions déjà enregistrées : même
 * identifiant, sinon même nom. Les actions reçues avec les réponses sont
 * ignorées, elles ne s'écrivent que depuis la page de résultat. Une cible
 * retirée emporte les siennes.
 */
export function keepTargetActions<T>(next: T, stored: unknown): T {
  const answers = withoutTargetActions(next)
  if (!isRecord(answers) || !Array.isArray(answers.targets)) return answers

  const nextTargets = storedTargets(answers)
  const previous = storedTargets(stored)
  const sameId = (a: StoredTarget, b: StoredTarget) => hasId(a) && hasId(b) && a.id === b.id
  const unmatched = previous.filter((old) => !nextTargets.some((target) => sameId(old, target)))
  const byName = (target: StoredTarget) => {
    const name = nameOf(target)
    const first = nextTargets.find(
      (other) => nameOf(other) === name && !previous.some((old) => sameId(old, other))
    )
    // Deux cibles du même nom : la première seulement, jamais d'actions en double.
    return first === target ? unmatched.find((old) => nameOf(old) === name) : undefined
  }

  return {
    ...answers,
    targets: answers.targets.map((target) => {
      if (!isRecord(target)) return target
      const actions = targetActions(previous.find((old) => sameId(old, target)) ?? byName(target))
      return actions.length > 0 ? { ...target, actions } : target
    }),
  } as T
}

/** Données avec la liste d'actions d'une cible remplacée ; `null` si la cible n'existe pas. */
export function replaceTargetActions(
  data: Record<string, unknown>,
  key: string,
  actions: TargetAction[]
): Record<string, unknown> | null {
  const targets = Array.isArray(data.targets) ? data.targets : []
  const position = targets.findIndex(
    (target, index) => isRecord(target) && targetKey(target, index) === key
  )
  if (position === -1) return null
  return {
    ...data,
    targets: targets.map((target, index) => (index === position ? { ...target, actions } : target)),
  }
}
