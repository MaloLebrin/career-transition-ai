/** Bilan d'un passage de `StalePaymentsService.sweep` (#212). */
export interface PaymentSweepResult {
  /** `pending` recoupés avec Stripe. */
  checked: number
  settled: number
  canceled: number
  /** Droits ouverts dont les effets ont été repris. */
  effectsReplayed: number
  failed: number
}
