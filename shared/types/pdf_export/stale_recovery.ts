/** Bilan d'un balayage des exports PDF bloqués (`StalePdfExportsService.recover`, #174). */
export interface StalePdfExportsRecovery {
  /** Exports `pending` remis en file. */
  requeued: number
  /** Exports `processing` passés en `failed`. */
  failed: number
}
