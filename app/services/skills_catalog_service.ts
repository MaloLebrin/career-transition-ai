import Skill from '#models/skill'
import { normalizeSkillName, skillNameKey } from '#shared/helpers/skill_name'
import type { SkillRequest } from '#shared/types/skill/catalog'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/**
 * Compétences désignées par leur nom (#226) : catalogue global d'abord
 * (`organization_id` nul), puis celles de l'organisation, et création dans
 * l'organisation en dernier recours. Casse et espaces ne comptent pas.
 */

/** Même forme que `skillNameKey`, côté SQL. */
const NAME_KEY_SQL = String.raw`LOWER(REGEXP_REPLACE(BTRIM(name), '\s+', ' ', 'g'))`

/** Verrou des créations : le slug est unique sur toute la table, pas par organisation. */
const CREATION_LOCK = 'skills_catalog'

async function findByKeys(
  trx: TransactionClientContract,
  organizationId: number,
  keys: string[]
): Promise<Map<string, Skill>> {
  if (keys.length === 0) return new Map()
  const skills = await Skill.query({ client: trx })
    .where((q) => q.where('organizationId', organizationId).orWhereNull('organizationId'))
    .whereNull('deletedAt')
    .whereRaw(`${NAME_KEY_SQL} IN (${keys.map(() => 'LOWER(?)').join(', ')})`, keys)
    // Doublons déjà en base : la compétence globale prime, puis la plus ancienne.
    .orderByRaw('organization_id IS NULL DESC, id ASC')

  // La dernière entrée d'une `Map` gagne : on inverse pour garder la première ligne.
  return new Map(skills.reverse().map((skill) => [skillNameKey(skill.name), skill]))
}

/** Compétences proposées à la saisie : catalogue global et organisation, triées par nom. */
export async function availableSkills(organizationId: number): Promise<Skill[]> {
  return Skill.query()
    .where((q) => q.where('organizationId', organizationId).orWhereNull('organizationId'))
    .whereNull('deletedAt')
    .orderBy('name', 'asc')
}

/**
 * Compétence de chaque nom demandé, indexée par `skillNameKey`. Les noms vides
 * sont ignorés. Les créations se font une à la fois sous un verrou tenu jusqu'à
 * la fin de `trx`, après une seconde lecture : deux ajouts simultanés donnent une
 * seule compétence.
 */
export async function findOrCreateSkills(
  trx: TransactionClientContract,
  organizationId: number,
  requests: SkillRequest[]
): Promise<Map<string, Skill>> {
  const wanted = new Map(
    requests
      .map((request) => [skillNameKey(request.name), request] as const)
      .filter(([key]) => key !== '')
  )
  const missing = (found: Map<string, Skill>) => [...wanted.keys()].filter((key) => !found.has(key))

  const known = await findByKeys(trx, organizationId, [...wanted.keys()])
  if (missing(known).length === 0) return known

  await trx.rawQuery('SELECT pg_advisory_xact_lock(hashtext(?))', [CREATION_LOCK])
  const skills = await findByKeys(trx, organizationId, [...wanted.keys()])
  // En série : le slug de chaque compétence dépend des précédentes.
  for (const key of missing(skills)) {
    const { name, category } = wanted.get(key)!
    const skill = await Skill.create(
      {
        organizationId,
        name: normalizeSkillName(name),
        category: category?.trim() || null,
      },
      { client: trx }
    )
    skills.set(key, skill)
  }
  return skills
}
