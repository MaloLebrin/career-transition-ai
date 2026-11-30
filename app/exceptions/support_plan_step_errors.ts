import DomainException from '#exceptions/domain_exception'

/**
 * Erreurs métier du plan d'accompagnement (`#services/support_plan_steps_service`).
 *
 * Le candidat hors périmètre lève `EmployeeNotFoundError` (`employee_errors.ts`) ;
 * le rendez-vous absent, ou rattaché à un autre candidat que celui de la route,
 * lève l'erreur ci-dessous. Toujours 404, jamais 403.
 */
export class SupportPlanStepNotFoundError extends DomainException {
  constructor(message: string = 'Rendez-vous introuvable.') {
    super(message, { status: 404, code: 'E_SUPPORT_PLAN_STEP_NOT_FOUND' })
  }
}
