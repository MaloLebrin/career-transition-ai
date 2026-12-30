import Organization from '#models/organization'
import User from '#models/user'
import { PLATFORM_ORGANIZATION_SLUG } from '#shared/constants/organisation'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import env from '#start/env'
import { BaseSeeder } from '@adonisjs/lucid/seeders'

/** Slug stable de l’organisation plateforme (recherche idempotente) — source : `#shared/constants/organisation`. */
export const PLATFORM_ORG_SLUG = PLATFORM_ORGANIZATION_SLUG

/** Noms donnés à la création seulement : relancer le seeder ne renomme rien. */
const PLATFORM_ORG_NAME = 'jumpUjob'
const PLATFORM_ADMIN_NAME = 'Super admin'

/** Variable requise par ce seeder, espaces de bord retirés. */
function requiredValue(name: 'ADMIN_PASSWORD' | 'ADMIN_EMAIL'): string {
  const value = env.get(name)?.trim()
  if (!value) {
    throw new Error(
      `${name} est requis pour exécuter AdminSeeder (définir la variable d’environnement).`
    )
  }
  return value
}

/**
 * Organisation plateforme et super admin. Tourne aussi en production (première
 * installation, puis rotation du mot de passe : docs/DEPLOYMENT.md §2.4 et §3.3).
 *
 * `ADMIN_EMAIL` désigne le compte. S'il ne correspond à aucun super admin alors
 * qu'il en existe déjà un, rien n'est écrit : une faute de frappe créerait un
 * second super admin.
 */
export default class AdminSeeder extends BaseSeeder {
  async run() {
    const password = requiredValue('ADMIN_PASSWORD')
    const email = requiredValue('ADMIN_EMAIL').toLowerCase()

    const superAdmins = await User.query()
      .where('role', USERS_ROLES.SUPER_ADMIN)
      .whereNull('deletedAt')
    const existing = superAdmins.find((user) => user.email.toLowerCase() === email)
    if (superAdmins.length > 0 && !existing) {
      throw new Error(
        'ADMIN_EMAIL ne correspond pas au super admin existant : rien n’a été modifié. ' +
          'Indiquer l’adresse actuelle de ce compte (docs/DEPLOYMENT.md §3.3).'
      )
    }

    const organization = await Organization.firstOrCreate(
      { slug: PLATFORM_ORG_SLUG },
      { slug: PLATFORM_ORG_SLUG, name: PLATFORM_ORG_NAME, logoUrl: null, isPlatform: true }
    )
    if (!organization.isPlatform) await organization.merge({ isPlatform: true }).save()

    if (existing) {
      await existing.merge({ password }).save()
      return
    }

    await User.create({
      organizationId: organization.id,
      email,
      password,
      name: PLATFORM_ADMIN_NAME,
      role: USERS_ROLES.SUPER_ADMIN,
    })
  }
}
