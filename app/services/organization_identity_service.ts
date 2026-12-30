import {
  OrganizationSlugAlreadyUsedError,
  OrganizationSlugInvalidError,
} from '#exceptions/organization_errors'
import OrganizationNameAlreadyUsedException from '#exceptions/organization_name_already_used_exception'
import Organization from '#models/organization'
import { ORGANIZATION_SLUG_PATTERN } from '#shared/constants/organisation'
import type { OrganizationIdentityInput } from '#shared/types/organization/identity'
import { onUniqueViolation } from '#utils/unique_violation'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/**
 * Nom et slug d'une organisation (#223, #272) : seul chemin d'écriture, pour
 * l'inscription, le super admin et le cabinet.
 *
 * - Nom unique sur la plateforme, casse et espaces de bord ignorés. Des doublons
 *   antérieurs à cette règle peuvent exister : pas d'index unique, mais un
 *   contrôle sous verrou. Une organisation garde le droit de réenregistrer son
 *   propre nom ou d'en changer la casse, même si un doublon existe déjà.
 * - Slug saisi : format contrôlé, puis l'index unique tranche ; les deux refus
 *   deviennent une erreur sous `slug`. Un ancien slug hors format renvoyé tel
 *   quel par le formulaire est accepté.
 * - Slug absent ou vide : généré depuis le nom à la création (le verrou garantit
 *   une valeur libre), conservé à la modification, renommage compris.
 */

/** Verrou des écritures : le nom comme le slug sont uniques sur toute la table. */
const IDENTITY_LOCK = 'organizations_identity'

const SLUG_UNIQUE_CONSTRAINT = 'organizations_slug_unique'

/** Forme de comparaison d'un nom ; même forme côté SQL dans `assertNameAvailable`. */
const nameKey = (name: string) => name.trim().toLowerCase()

/** Crée une organisation dans `trx` ; `nameField` : champ du formulaire qui porte le nom. */
export async function createOrganization(
  trx: TransactionClientContract,
  input: OrganizationIdentityInput & { name: string },
  options: { nameField?: string } = {}
): Promise<Organization> {
  await lockIdentities(trx)
  return save(trx, new Organization(), input, options.nameField)
}

/**
 * Modifie le nom ou le slug d'une organisation, dans `trx`. `load` la lit une
 * fois le verrou pris : son nom actuel décide si le nouveau est à contrôler.
 */
export async function updateOrganization(
  trx: TransactionClientContract,
  load: () => Promise<Organization>,
  input: OrganizationIdentityInput
): Promise<Organization> {
  await lockIdentities(trx)
  return save(trx, await load(), input)
}

async function lockIdentities(trx: TransactionClientContract): Promise<void> {
  await trx.rawQuery('SELECT pg_advisory_xact_lock(hashtext(?))', [IDENTITY_LOCK])
}

async function save(
  trx: TransactionClientContract,
  organization: Organization,
  input: OrganizationIdentityInput,
  nameField?: string
): Promise<Organization> {
  const name = input.name?.trim()
  const slug = input.slug?.trim()

  if (slug && slug !== organization.slug && !ORGANIZATION_SLUG_PATTERN.test(slug)) {
    throw new OrganizationSlugInvalidError()
  }
  if (name) {
    if (!organization.$isPersisted || nameKey(name) !== nameKey(organization.name)) {
      await assertNameAvailable(trx, name, organization.id, nameField)
    }
    organization.name = name
  }
  if (slug) organization.slug = slug

  return onUniqueViolation(
    SLUG_UNIQUE_CONSTRAINT,
    (savepoint) => organization.useTransaction(savepoint).save(),
    () => {
      throw new OrganizationSlugAlreadyUsedError()
    },
    trx
  )
}

async function assertNameAvailable(
  trx: TransactionClientContract,
  name: string,
  exceptId?: number,
  field?: string
): Promise<void> {
  const taken = await Organization.query({ client: trx })
    .whereRaw('LOWER(BTRIM(name)) = LOWER(?)', [nameKey(name)])
    .if(exceptId !== undefined, (query) => query.whereNot('id', exceptId!))
    .first()
  if (taken) throw new OrganizationNameAlreadyUsedException({ field })
}
