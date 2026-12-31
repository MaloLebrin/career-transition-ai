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

/** Date de rendez-vous illisible (hors ISO 8601) → 422, jamais une 500. */
export class SupportPlanStepInvalidDateError extends DomainException {
  constructor(message: string = 'Date du rendez-vous invalide.') {
    super(message, { status: 422, code: 'E_SUPPORT_PLAN_STEP_INVALID_DATE' })
  }
}

/** Étape avec exercices : sa validation est calculée, jamais posée à la main (#219) → 409. */
export class SupportPlanStepCompletionComputedError extends DomainException {
  constructor(
    message: string = 'La validation de ce RDV dépend de ses exercices, elle ne se modifie pas à la main.'
  ) {
    super(message, { status: 409, code: 'E_SUPPORT_PLAN_STEP_COMPLETION_COMPUTED' })
  }
}

/** Étape sans date : il n'y a pas de rendez-vous à terminer ni à annuler (#237) → 409. */
export class AppointmentNotScheduledError extends DomainException {
  constructor(message: string = 'Cette étape n’a pas de date de rendez-vous.') {
    super(message, { status: 409, code: 'E_APPOINTMENT_NOT_SCHEDULED' })
  }
}

/** « Terminé » ou « absent » avant l'heure du rendez-vous (#237) → 409. */
export class AppointmentNotStartedError extends DomainException {
  constructor(
    message: string = 'Ce rendez-vous n’a pas encore eu lieu : son issue se note une fois l’heure passée.'
  ) {
    super(message, { status: 409, code: 'E_APPOINTMENT_NOT_STARTED' })
  }
}

/** Issue déjà notée, par exemple par un collègue : revenir d'abord à « planifié » (#237) → 409. */
export class AppointmentStatusConflictError extends DomainException {
  constructor(
    message: string = 'Le statut de ce rendez-vous a changé. Remettez-le d’abord à « planifié ».'
  ) {
    super(message, { status: 409, code: 'E_APPOINTMENT_STATUS_CONFLICT' })
  }
}
