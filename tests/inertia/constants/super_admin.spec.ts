import { SUPER_ADMIN_PATHS } from '#shared/constants/super_admin'
import { describe, expect, test } from 'vitest'

describe('SUPER_ADMIN_PATHS', () => {
  test('construit les chemins du back-office', () => {
    expect(SUPER_ADMIN_PATHS.organizations).toBe('/dashboard/super-admin/organizations')
    expect(SUPER_ADMIN_PATHS.organization(7)).toBe('/dashboard/super-admin/organizations/7')
    expect(SUPER_ADMIN_PATHS.user(3)).toBe('/dashboard/super-admin/users/3')
    expect(SUPER_ADMIN_PATHS.userDisable(3)).toBe('/dashboard/super-admin/users/3/disable')
    expect(SUPER_ADMIN_PATHS.userEnable(3)).toBe('/dashboard/super-admin/users/3/enable')
    expect(SUPER_ADMIN_PATHS.userRole(3)).toBe('/dashboard/super-admin/users/3/role')
    expect(SUPER_ADMIN_PATHS.userResendOnboarding(3)).toBe(
      '/dashboard/super-admin/users/3/resend-onboarding'
    )
    expect(SUPER_ADMIN_PATHS.contactRequestStatus(9)).toBe(
      '/dashboard/super-admin/contact-requests/9/status'
    )
    expect(SUPER_ADMIN_PATHS.contactRequestBlockSender(9)).toBe(
      '/dashboard/super-admin/contact-requests/9/block-sender'
    )
    expect(SUPER_ADMIN_PATHS.contactRequestUnblockSender(9)).toBe(
      '/dashboard/super-admin/contact-requests/9/unblock-sender'
    )
    expect(SUPER_ADMIN_PATHS.contactRequestDisableAccount(9)).toBe(
      '/dashboard/super-admin/contact-requests/9/disable-account'
    )
    expect(SUPER_ADMIN_PATHS.contactRequestEnableAccount(9)).toBe(
      '/dashboard/super-admin/contact-requests/9/enable-account'
    )
    expect(SUPER_ADMIN_PATHS.blockedContactEmails).toBe(
      '/dashboard/super-admin/contact-requests/blocked'
    )
    expect(SUPER_ADMIN_PATHS.blockedContactEmailUnblock(3)).toBe(
      '/dashboard/super-admin/contact-requests/blocked/3/unblock'
    )
    expect(SUPER_ADMIN_PATHS.skill(4)).toBe('/dashboard/super-admin/skills/4')
  })
})
