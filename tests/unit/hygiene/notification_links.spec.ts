import {
  NOTIFICATION_AUDIENCES,
  notificationTypeValues,
  type NotificationAudience,
} from '#shared/constants/notifications'
import { NOTIFICATION_LINKS, notificationHref } from '#shared/helpers/notification_links'
import router from '@adonisjs/core/services/router'
import { test } from '@japa/runner'

/** Espace ouvert à chaque destinataire (middlewares de rôle de `start/routes/dashboard`). */
const AREA_BY_AUDIENCE: Record<NotificationAudience, string> = {
  [NOTIFICATION_AUDIENCES.CANDIDATE]: '/dashboard/candidat',
  [NOTIFICATION_AUDIENCES.TEAM]: '/dashboard/conseiller',
  [NOTIFICATION_AUDIENCES.SUPER_ADMIN]: '/dashboard/super-admin',
}

const PLACEHOLDER = '1'

const isInside = (area: string, path: string) => path === area || path.startsWith(`${area}/`)

function matches(pattern: string, path: string): boolean {
  const expected = pattern.split('/').filter(Boolean)
  const actual = path.split('/').filter(Boolean)
  return (
    expected.length === actual.length &&
    expected.every((segment, index) => segment.startsWith(':') || segment === actual[index])
  )
}

/**
 * Garde « un type = un lien » (#221) : chaque type de notification déclare au
 * moins un destinataire, et chaque lien mène à une page GET de l'espace de ce
 * destinataire. Ajouter un type, c'est ajouter son lien dans
 * `NOTIFICATION_LINKS` ; l'ouverture réelle (200) est vérifiée dans
 * `tests/functional/notifications/delivery.spec.ts`.
 */
test.group('Hygiene | un type de notification = un lien', () => {
  test('chaque type a un lien vers une page de l’espace de son destinataire', ({ assert }) => {
    router.commit()
    const pages = Object.values(router.toJSON())
      .flat()
      .filter((route) => route.methods.includes('GET'))
      .map((route) => route.pattern)

    assert.sameMembers(Object.keys(NOTIFICATION_LINKS), notificationTypeValues)

    const problems = Object.entries(NOTIFICATION_LINKS).flatMap(([type, links]) => {
      const entries = Object.entries(links) as Array<
        [NotificationAudience, (...args: unknown[]) => string]
      >
      if (entries.length === 0) return [`${type} : aucun lien`]
      return entries.flatMap(([audience, link]) => {
        const href = link(...Array.from({ length: link.length }, () => PLACEHOLDER))
        const label = `${type} (${audience}) : ${href}`
        if (!isInside(AREA_BY_AUDIENCE[audience], href)) return [`${label} hors de son espace`]
        if (notificationHref({ href }) !== href) {
          return [`${label} refusé par notificationHref`]
        }
        return pages.some((pattern) => matches(pattern, href)) ? [] : [`${label} sans page`]
      })
    })
    assert.deepEqual(problems, [])
  })
})
