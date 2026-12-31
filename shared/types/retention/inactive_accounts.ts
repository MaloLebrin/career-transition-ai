/** Bilan d'un passage de `InactiveAccountsService.sweep` : des compteurs, aucune identité. */
export interface InactiveAccountsSweepResult {
  /** Comptes effacés. */
  erased: number
  /** Comptes redevenus actifs ou exclus entre la lecture et le verrou. */
  skipped: number
  eraseFailed: number
  /** Comptes à l'échéance mais exclus de l'automatisme, à traiter à la main. */
  blocked: number
  warned: number
  warnFailed: number
}
