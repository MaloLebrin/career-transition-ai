import vine from '@vinejs/vine'
import type { FieldContext } from '@vinejs/vine/types'
import { DateTime } from 'luxon'

export const INVALID_ISO_DATE_MESSAGE = 'La date est invalide.'

/** Refuse une chaîne qui n'est pas une date ISO 8601 lisible par Luxon (#181). */
const isoDateRule = vine.createRule((value: unknown, _options: undefined, field: FieldContext) => {
  if (typeof value !== 'string') return
  if (!DateTime.fromISO(value).isValid) field.report(INVALID_ISO_DATE_MESSAGE, 'isoDate', field)
})

/**
 * Chaîne de date ISO 8601 (`2026-10-01`, `2026-10-01T10:00`, avec ou sans
 * fuseau). Une valeur illisible est une erreur de validation (422), jamais une
 * 500 au moment d'écrire en base.
 */
export const isoDateString = () => vine.string().trim().use(isoDateRule())
