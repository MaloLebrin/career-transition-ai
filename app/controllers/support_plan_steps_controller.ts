import { SupportPlanStepsService } from '#services/support_plan_steps_service'
import { APPOINTMENT_STATUS_LABELS } from '#shared/constants/appointment'
import { appointmentStatusValidator } from '#validators/support_plan_step/appointment_status_validator'
import { createStepValidator } from '#validators/support_plan_step/create_step_validator'
import { updateStepValidator } from '#validators/support_plan_step/update_step_validator'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Rendez-vous du plan d'accompagnement d'un candidat (conseiller, admin,
 * ou expert sur ses candidats assignés, #218). Rôles contrôlés par la route,
 * périmètre et transactions par `SupportPlanStepsService` (#181).
 */
@inject()
export default class SupportPlanStepsController {
  constructor(private supportPlanSteps: SupportPlanStepsService) {}

  /** POST /dashboard/conseiller/employees/:id/steps */
  public async store({ auth, params, request, response, session }: HttpContext) {
    const payload = await request.validateUsing(createStepValidator)
    await this.supportPlanSteps.create(auth.getUserOrFail(), Number(params.id), payload)

    session.flash('success', 'RDV créé')
    return response.redirect().back()
  }

  /** PUT /dashboard/conseiller/employees/:id/steps/:stepId */
  public async update({ auth, params, request, response, session }: HttpContext) {
    const payload = await request.validateUsing(updateStepValidator)
    await this.supportPlanSteps.update(
      auth.getUserOrFail(),
      Number(params.id),
      Number(params.stepId),
      payload
    )

    session.flash('success', 'RDV mis à jour')
    return response.redirect().back()
  }

  /** DELETE /dashboard/conseiller/employees/:id/steps/:stepId */
  public async destroy({ auth, params, response, session }: HttpContext) {
    await this.supportPlanSteps.destroy(
      auth.getUserOrFail(),
      Number(params.id),
      Number(params.stepId)
    )

    session.flash('success', 'RDV supprimé')
    return response.redirect().back()
  }

  /** POST /dashboard/conseiller/employees/:id/steps/:stepId/complete */
  public async complete({ auth, params, response, session }: HttpContext) {
    await this.supportPlanSteps.setCompleted(
      auth.getUserOrFail(),
      Number(params.id),
      Number(params.stepId),
      true
    )

    session.flash('success', 'RDV validé')
    return response.redirect().back()
  }

  /** POST /dashboard/conseiller/employees/:id/steps/:stepId/reopen */
  public async reopen({ auth, params, response, session }: HttpContext) {
    await this.supportPlanSteps.setCompleted(
      auth.getUserOrFail(),
      Number(params.id),
      Number(params.stepId),
      false
    )

    session.flash('success', 'RDV rouvert')
    return response.redirect().back()
  }

  /** PUT /dashboard/conseiller/employees/:id/steps/:stepId/appointment-status */
  public async updateAppointmentStatus({ auth, params, request, response, session }: HttpContext) {
    const { status } = await request.validateUsing(appointmentStatusValidator)
    await this.supportPlanSteps.setAppointmentStatus(
      auth.getUserOrFail(),
      Number(params.id),
      Number(params.stepId),
      status
    )

    session.flash('success', `Statut enregistré : ${APPOINTMENT_STATUS_LABELS[status]}`)
    return response.redirect().back()
  }

  /** POST /dashboard/conseiller/employees/:id/steps/:stepId/unlock */
  public async unlock({ auth, params, response, session }: HttpContext) {
    await this.supportPlanSteps.setLocked(
      auth.getUserOrFail(),
      Number(params.id),
      Number(params.stepId),
      false
    )

    session.flash('success', 'RDV déverrouillé')
    return response.redirect().back()
  }

  /** POST /dashboard/conseiller/employees/:id/steps/:stepId/lock */
  public async lock({ auth, params, response, session }: HttpContext) {
    await this.supportPlanSteps.setLocked(
      auth.getUserOrFail(),
      Number(params.id),
      Number(params.stepId),
      true
    )

    session.flash('success', 'RDV verrouillé')
    return response.redirect().back()
  }
}
