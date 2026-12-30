import { CandidateArchivedError } from '#exceptions/auth_errors'
import { CandidateArchiveService } from '#services/candidate_archive_service'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createOrganization,
  createUser,
} from '#tests/support/actors'
import { countQueries } from '#tests/utils/query_counter'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

const service = new CandidateArchiveService()

test.group('CandidateArchiveService (#213)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('candidat de cabinet : accès fermé si la fiche est archivée, rouvert ensuite', async ({
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    assert.isFalse(await service.isAccessClosed(user))
    await service.assertAccessOpen(user)

    await employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
    assert.isTrue(await service.isAccessClosed(user))
    await assert.rejects(() => service.assertAccessOpen(user), CandidateArchivedError)

    await employee.merge({ status: EMPLOYEES_STATUS.ACTIVE }).save()
    assert.isFalse(await service.isAccessClosed(user))
  })

  for (const status of [EMPLOYEES_STATUS.ON_HOLD, EMPLOYEES_STATUS.COMPLETED]) {
    test(`statut ${status} : accès conservé`, async ({ assert }) => {
      const { user, employee } = await createCandidate()
      await employee.merge({ status }).save()

      assert.isFalse(await service.isAccessClosed(user))
    })
  }

  test('particulier archivé : garde son accès, payé ou non', async ({ assert }) => {
    for (const paid of [true, false]) {
      const { user, employee } = await createB2cCandidate({ paid })
      await employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
      assert.isFalse(await service.isAccessClosed(user))
    }
  })

  test('compte candidat sans fiche : pas concerné', async ({ assert }) => {
    const user = await createUser(USERS_ROLES.EMPLOYEE, await createOrganization())
    assert.isFalse(await service.isAccessClosed(user))
  })

  test('autre rôle : aucune requête', async ({ assert }) => {
    const advisor = await createAdvisor()
    const queries = await countQueries(async () => {
      assert.isFalse(await service.isAccessClosed(advisor))
    })
    assert.equal(queries, 0)
  })
})
