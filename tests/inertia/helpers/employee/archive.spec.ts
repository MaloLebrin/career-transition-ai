import { describe, expect, test } from 'vitest'
import { ACCOUNT_TYPES } from '../../../../shared/constants/b2c'
import { EMPLOYEES_STATUS } from '../../../../shared/constants/employee'
import {
  archiveClosesAccess,
  isAccessClosedByArchive,
} from '../../../../shared/helpers/employee/archive'

describe('shared/helpers/employee/archive (#213)', () => {
  test('archiver ferme l’espace d’un candidat de cabinet, pas celui d’un particulier', () => {
    expect(archiveClosesAccess(ACCOUNT_TYPES.B2B)).toBe(true)
    expect(archiveClosesAccess(ACCOUNT_TYPES.B2C)).toBe(false)
  })

  test('seul le statut « archived » ferme l’accès', () => {
    const closed = Object.values(EMPLOYEES_STATUS).filter((status) =>
      isAccessClosedByArchive({ status, accountType: ACCOUNT_TYPES.B2B })
    )
    expect(closed).toEqual([EMPLOYEES_STATUS.ARCHIVED])
    expect(
      isAccessClosedByArchive({
        status: EMPLOYEES_STATUS.ARCHIVED,
        accountType: ACCOUNT_TYPES.B2C,
      })
    ).toBe(false)
  })
})
