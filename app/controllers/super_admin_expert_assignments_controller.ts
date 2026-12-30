import { ExpertAssignmentService } from '#services/expert_assignment_service'
import {
  removeExpertValidator,
  replaceExpertValidator,
} from '#validators/expert_request/change_expert_validator'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'

export const EXPERT_REPLACED_MESSAGE =
  'Expert remplacé : le particulier et les deux experts sont prévenus.'
export const EXPERT_REMOVED_MESSAGE =
  'Expert retiré : le particulier peut faire une nouvelle demande, sa conversation revient à la file commune.'

/** Changement ou retrait de l'expert d'un particulier par le super admin (#236) ; `withQs` garde la page de la liste. */
@inject()
export default class SuperAdminExpertAssignmentsController {
  constructor(private assignments: ExpertAssignmentService) {}

  /** PUT /dashboard/super-admin/b2c/:employeeId/expert */
  public async update({ params, request, response, session }: HttpContext) {
    const payload = await request.validateUsing(replaceExpertValidator)
    await this.assignments.replace({ employeeId: Number(params.employeeId), ...payload })
    session.flash('success', EXPERT_REPLACED_MESSAGE)
    return response.redirect().withQs().back()
  }

  /** DELETE /dashboard/super-admin/b2c/:employeeId/expert */
  public async destroy({ params, request, response, session }: HttpContext) {
    const payload = await request.validateUsing(removeExpertValidator)
    await this.assignments.remove({ employeeId: Number(params.employeeId), ...payload })
    session.flash('success', EXPERT_REMOVED_MESSAGE)
    return response.redirect().withQs().back()
  }
}
