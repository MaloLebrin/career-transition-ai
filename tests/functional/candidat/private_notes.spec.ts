import { test } from '@japa/runner'
import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { NoteFactory } from '#database/factories/note_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import type Employee from '#models/employee'
import { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import type User from '#models/user'
import { ACCOUNT_TYPES, type AccountType } from '#shared/constants/b2c'
import { EXERCICE_RESULTS_TYPES, exerciceResultStatusValues } from '#shared/constants/exercises'
import {
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
  createPlatformOrganization,
  type CandidateActor,
} from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { truncateDb } from '#tests/utils/db'
import { DateTime } from 'luxon'

/**
 * Champs réservés à l'équipe : aucune page de l'espace candidat ne les envoie,
 * ni dans ses props ni dans les props partagées. Toute nouvelle page candidat
 * s'ajoute à `pagesFor`.
 */

const TEAM_ONLY = {
  advisorNotes: 'repere-notes-conseiller',
  expertNotesInternal: 'repere-notes-internes-synthese',
  privateNote: 'repere-note-privee',
} as const

const SHARED_COMMENT = 'repere-commentaire-partage'

async function seedTeamContent(employee: Employee, author: User): Promise<{ stepId: number }> {
  employee.advisorNotes = TEAM_ONLY.advisorNotes
  await employee.save()

  await EmployeeSynthesisFactory.merge({
    organizationId: employee.organizationId,
    employeeId: employee.id,
    shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
    sharedAt: DateTime.now(),
    expertCommentsShared: SHARED_COMMENT,
    expertNotesInternal: TEAM_ONLY.expertNotesInternal,
  }).create()

  const step = await SupportPlanStepFactory.merge({
    employeeId: employee.id,
    advisorId: author.id,
  }).create()
  await SupportPlanStepExerciseFactory.merge({
    supportPlanStepId: step.id,
    exerciseType: EXERCICE_RESULTS_TYPES.MOTIVATION,
  }).create()
  const result = await ExerciseResultFactory.merge({
    employeeId: employee.id,
    type: EXERCICE_RESULTS_TYPES.MOTIVATION,
    status: exerciceResultStatusValues.COMPLETED,
  }).create()
  await NoteFactory.merge({
    organizationId: employee.organizationId,
    employeeId: employee.id,
    authorId: author.id,
    supportPlanStepId: step.id,
    exerciseResultId: result.id,
    visibility: 'private',
    content: TEAM_ONLY.privateNote,
  }).create()

  return { stepId: step.id }
}

const pagesFor = (stepId: number, accountType: AccountType): Record<string, string> => ({
  '/dashboard/candidat': 'dashboard/employee/home/Home',
  '/dashboard/candidat/profile': 'dashboard/employee/profile/Home',
  [`/dashboard/candidat/steps/${stepId}`]: 'dashboard/candidat/StepDetail',
  '/dashboard/candidat/exercises': 'dashboard/employee/exercises/List',
  '/dashboard/candidat/exercises/motivation': 'dashboard/employee/exercises/Home',
  '/dashboard/candidat/synthesis': 'dashboard/candidat/Synthesis',
  '/dashboard/candidat/chat': 'dashboard/candidat/chat/Index',
  '/dashboard/candidat/accompagnement': 'dashboard/candidat/expert/Index',
  // Forfait : réservé aux particuliers, un B2B est renvoyé vers son accueil.
  ...(accountType === ACCOUNT_TYPES.B2C && {
    '/dashboard/candidat/offre': 'dashboard/candidat/billing/Offer',
  }),
})

const ACTORS: Record<string, () => Promise<{ candidate: CandidateActor; author: User }>> = {
  'B2B, synthèse partagée': async () => {
    await createPlatformOrganization() // le chat s'y rattache, même en B2B
    const organization = await createOrganization()
    const author = await createAdvisor(organization)
    return { candidate: await createCandidate({ organization, advisor: author }), author }
  },
  'B2C, forfait réglé': async () => {
    const author = await createInHouseExpert()
    return { candidate: await createB2cCandidate({ paid: true, expert: author }), author }
  },
}

test.group('Candidat — champs réservés à l’équipe', (group) => {
  group.each.setup(() => truncateDb())

  for (const [label, createActors] of Object.entries(ACTORS)) {
    test(`${label} : la synthèse n'envoie que les champs affichés`, async ({ client, assert }) => {
      const { candidate, author } = await createActors()
      await seedTeamContent(candidate.employee, author)

      const response = await client
        .get('/dashboard/candidat/synthesis')
        .loginAs(candidate.user)
        .withInertia()

      const props = assertPage(assert, response, 'dashboard/candidat/Synthesis')
      assert.isTrue(props.shared)
      assert.include(JSON.stringify(props), SHARED_COMMENT)
      for (const value of Object.values(TEAM_ONLY)) {
        assert.notInclude(JSON.stringify(props), value)
      }
      // Contenu du PDF partagé, pas davantage (#236).
      assert.sameMembers(Object.keys(props.employee as object), [
        'name',
        'email',
        'roleText',
        'summary',
        'experiences',
        'educations',
        'skills',
        'results',
      ])
      assert.notProperty(props, 'latestCompletedByType')
    })

    test(`${label} : aucune page candidat ne les transmet`, async ({ client, assert }) => {
      const { candidate, author } = await createActors()
      const { stepId } = await seedTeamContent(candidate.employee, author)

      const pages = pagesFor(stepId, candidate.employee.accountType)
      for (const [url, page] of Object.entries(pages)) {
        const response = await client.get(url).loginAs(candidate.user).withInertia()
        const json = JSON.stringify(assertPage(assert, response, page))
        for (const [field, value] of Object.entries(TEAM_ONLY)) {
          assert.isFalse(json.includes(value), `${url} transmet ${field}`)
        }
      }
    })
  }

  test('onboarding : aucun champ réservé', async ({ client, assert }) => {
    const organization = await createOrganization()
    const author = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, onboarded: false })
    await seedTeamContent(employee, author)

    const response = await client.get('/dashboard/candidat/onboarding').loginAs(user).withInertia()

    const json = JSON.stringify(
      assertPage(assert, response, 'dashboard/employee/onboarding/Onboarding')
    )
    for (const value of Object.values(TEAM_ONLY)) assert.notInclude(json, value)
  })
})
