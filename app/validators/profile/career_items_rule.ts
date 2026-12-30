import type { CareerFieldIssue } from '#shared/types/employee/career'
import vine from '@vinejs/vine'
import type { FieldContext } from '@vinejs/vine/types'

/** Contexte du champ `<liste>.<index>.<champ>`, pour placer l'erreur sous la bonne saisie. */
function nestedField(list: FieldContext, index: number, name: string): FieldContext {
  return {
    ...list,
    name,
    wildCardPath: `${list.wildCardPath}.*.${name}`,
    getFieldPath: () => `${list.getFieldPath()}.${index}.${name}`,
  }
}

/**
 * Refuse les lignes de parcours commencées mais incomplètes ou sans date lisible
 * (#226), champ par champ. `issuesOf` : `experienceIssues` ou `educationIssues`
 * (`#shared/helpers/employee/career_items`), les mêmes règles que le formulaire.
 */
export const careerItemsRule = vine.createRule(
  (value: unknown, issuesOf: (item: object) => CareerFieldIssue[], field: FieldContext) => {
    if (!Array.isArray(value)) return
    value
      .flatMap((item, index) =>
        typeof item === 'object' && item !== null
          ? issuesOf(item).map((issue) => ({ ...issue, index }))
          : []
      )
      .map(({ index, field: name, message }) =>
        field.report(message, 'careerItem', nestedField(field, index, name))
      )
  }
)
