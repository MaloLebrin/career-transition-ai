import { NOTIFICATION_LINKS, notificationHref } from '#shared/helpers/notification_links'
import { describe, expect, test } from 'vitest'

describe('notificationHref', () => {
  test('renvoie un chemin du tableau de bord', () => {
    expect(notificationHref({ href: '/dashboard/candidat/synthesis' })).toBe(
      '/dashboard/candidat/synthesis'
    )
  })

  test('ignore les métadonnées absentes ou sans lien', () => {
    expect(notificationHref(null)).toBeNull()
    expect(notificationHref(undefined)).toBeNull()
    expect(notificationHref({ stepId: 3 })).toBeNull()
    expect(notificationHref({ href: 42 })).toBeNull()
  })

  test('refuse les liens externes ou hors du tableau de bord', () => {
    expect(notificationHref({ href: 'https://evil.example/dashboard/' })).toBeNull()
    expect(notificationHref({ href: '//evil.example/dashboard/' })).toBeNull()
    expect(notificationHref({ href: '/auth/logout' })).toBeNull()
    expect(notificationHref({ href: 'javascript:alert(1)' })).toBeNull()
  })
})

describe('NOTIFICATION_LINKS (#221)', () => {
  test('la même notification mène à une page propre au rôle', () => {
    const erasure = NOTIFICATION_LINKS.data_erasure_requested
    expect(erasure.team(12)).toBe('/dashboard/conseiller/employees/12')
    expect(erasure.super_admin(3, false)).toBe('/dashboard/super-admin/organizations/3')
    expect(erasure.super_admin(3, true)).toBe('/dashboard/super-admin/b2c')

    const pdf = NOTIFICATION_LINKS.pdf_export_completed
    expect(pdf.candidate()).toBe('/dashboard/candidat/synthesis')
    expect(pdf.team(12)).toBe('/dashboard/conseiller/employees/12/synthesis')
  })

  test('l’analyse mène au résultat lu par chaque rôle', () => {
    expect(NOTIFICATION_LINKS.ai_analysis_ready_candidate.candidate('values')).toBe(
      '/dashboard/candidat/exercises/values/result'
    )
    expect(NOTIFICATION_LINKS.ai_synthesis_ready.team(12, 'values')).toBe(
      '/dashboard/conseiller/employees/12/exercises/results/values'
    )
  })
})
