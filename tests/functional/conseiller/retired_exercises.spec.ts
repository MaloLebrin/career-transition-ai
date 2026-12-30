import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import ExerciseResult from '#models/exercise_result'
import Organization from '#models/organization'
import PdfExport from '#models/pdf_export'
import SupportPlanStepExercise from '#models/support_plan_step_exercise'
import {
  buildCandidateExportArchive,
  candidateDataSnapshot,
  loadCandidateForExport,
} from '#services/candidate_data_service'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import { createAdvisor, createCandidate, createSuperAdmin } from '#tests/support/actors'
import { restoreCloudinary, swapFakeCloudinary } from '#tests/support/fake_cloudinary'
import {
  allowRetiredExercises,
  attachRetiredExercise,
  createRetiredResult,
} from '#tests/support/retired_exercises'
import { truncateDb } from '#tests/utils/db'
import { test } from '@japa/runner'

const { DISC, VALUES } = EXERCICE_RESULTS_TYPES

/** Lignes de types d'exercice retirés, encore possibles en production (#228). */
test.group('Exercices retirés — anciennes lignes conservées (#228)', (group) => {
  group.each.setup(() => truncateDb())
  group.each.setup(() => allowRetiredExercises())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  async function seed() {
    const advisor = await createAdvisor()
    const organization = await Organization.findOrFail(advisor.organizationId)
    const { user, employee } = await createCandidate({ organization, advisor })
    const disc = await ExerciseResultFactory.merge({ employeeId: employee.id, type: DISC }).create()
    const retired = await createRetiredResult(employee.id, 'competencies', {
      data: { note: 'ancien' },
    })
    await createRetiredResult(employee.id, 'cv_analysis')
    const step = await SupportPlanStepFactory.merge({ employeeId: employee.id }).create()
    await SupportPlanStepExerciseFactory.merge({
      supportPlanStepId: step.id,
      exerciseType: DISC,
    }).create()
    await attachRetiredExercise(step.id, 'competencies')
    await EmployeeSynthesisFactory.merge({
      organizationId: organization.id,
      employeeId: employee.id,
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
    }).create()
    return { advisor, user, employee, step, disc, retired }
  }

  test('aucune page n’est cassée ni ne montre l’ancien type', async ({ client, assert }) => {
    const { advisor, user, employee, step } = await seed()
    const sheet = `/dashboard/conseiller/employees/${employee.id}`

    for (const [actor, path] of [
      [advisor, sheet],
      [advisor, `${sheet}/profile`],
      [advisor, `${sheet}/exercises`],
      [advisor, `${sheet}/steps/${step.id}`],
      [advisor, `${sheet}/synthesis`],
      [user, '/dashboard/candidat'],
      [user, '/dashboard/candidat/profile'],
      [user, '/dashboard/candidat/exercises'],
      [user, `/dashboard/candidat/steps/${step.id}`],
      [user, '/dashboard/candidat/synthesis'],
    ] as const) {
      const response = await client.get(path).loginAs(actor).withInertia()
      response.assertStatus(200)
      assert.notMatch(response.text(), /competencies|cv_analysis/i, path)
    }

    // Page de résultat (#236) : un type retiré n'en a pas.
    const result = await client
      .get('/dashboard/candidat/exercises/cv_analysis/result')
      .loginAs(user)
      .withInertia()
    result.assertStatus(404)

    const usage = await client
      .get('/dashboard/super-admin/exercises-usage')
      .loginAs(await createSuperAdmin())
      .withInertia()
    usage.assertStatus(200)
  })

  test('la synthèse PDF, le dossier ZIP et l’export RGPD se génèrent', async ({
    client,
    assert,
  }) => {
    const { advisor, employee } = await seed()
    const sheet = `/dashboard/conseiller/employees/${employee.id}`

    await client.post(`${sheet}/synthesis/pdf`).loginAs(advisor).withInertia().redirects(0)
    const pdfExport = await PdfExport.query().where('employeeId', employee.id).firstOrFail()
    assert.equal(pdfExport.status, PDF_EXPORT_STATUSES.COMPLETED)

    const dossier = await client.get(`${sheet}/dossier`).loginAs(advisor)
    dossier.assertStatus(200)

    const loaded = await loadCandidateForExport(employee.id)
    await assert.doesNotReject(() => buildCandidateExportArchive(loaded!))
    const data = JSON.stringify(candidateDataSnapshot(loaded!))
    assert.include(data, 'competencies')
    assert.include(data, 'ancien')
  })

  test('étape mixte : seul l’exercice actuel compte, l’ancienne association reste', async ({
    client,
    assert,
  }) => {
    const { advisor, step, employee } = await seed()

    await client
      .put(`/dashboard/conseiller/employees/${employee.id}/steps/${step.id}`)
      .loginAs(advisor)
      .withInertia()
      .redirects(0)
      .json({ title: 'Bilan', associatedExercises: [DISC, VALUES] })
    await step.refresh()
    assert.isFalse(step.completed)
    const rows = await SupportPlanStepExercise.query().where('supportPlanStepId', step.id)
    assert.sameMembers(
      rows.map((row) => String(row.exerciseType)),
      [DISC, VALUES, 'competencies']
    )
    assert.lengthOf(await ExerciseResult.query().where('employeeId', employee.id), 3)
  })
})
