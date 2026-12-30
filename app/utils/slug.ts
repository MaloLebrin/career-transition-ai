import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/** Lettres que la décomposition Unicode ne ramène pas à l'alphabet latin de base. */
const LETTER_EQUIVALENTS: Record<string, string> = { œ: 'oe', æ: 'ae', ß: 'ss', ø: 'o', ł: 'l' }

/**
 * Génère un slug à partir d'une chaîne (minuscules, accents retirés des lettres, espaces → tirets,
 * caractères non autorisés supprimés).
 * Réduit les tirets multiples et supprime les tirets en début/fin.
 */
export function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[œæßøł]/g, (letter) => LETTER_EQUIVALENTS[letter])
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Taille des colonnes `slug` (`varchar(100)`). */
const SLUG_MAX_LENGTH = 100
/** Place gardée pour le suffixe `-<num>` quand la base est tronquée. */
const SUFFIX_ROOM = 6

type SluggableInstance = {
  [key: string]: any
  $isPersisted: boolean
  $dirty: Record<string, unknown>
  /** Transaction de l'écriture en cours, s'il y en a une. */
  $trx?: TransactionClientContract
}

type AssignUniqueSlugOptions = {
  /**
   * Nom de la propriété source (par exemple "name").
   */
  sourceField: string
  /**
   * Nom de la propriété cible (par exemple "slug").
   */
  targetField: string
  /**
   * Base utilisée quand le nom ne donne aucun caractère de slug (« 株式会社 ») ;
   * `null` : la cible reste à null.
   */
  fallback: string | null
}

/**
 * Helper générique pour générer un slug unique pour un modèle Lucid donné.
 * Utilisé par les hooks de `Organization` et `Skill`.
 */
export async function assignUniqueSlugForModel<TModel>(
  modelClass: {
    query: (options?: { client?: TransactionClientContract }) => {
      where(callback: (query: any) => void): any
    }
  } & TModel,
  instance: SluggableInstance,
  options: AssignUniqueSlugOptions
): Promise<void> {
  const { sourceField, targetField, fallback } = options

  // Si le champ source n'a pas changé, on ne touche pas au slug.
  if (!instance.$dirty[sourceField]) {
    return
  }

  // Si un slug explicite a été fourni, on le respecte.
  if (instance.$dirty[targetField] && instance[targetField]) {
    return
  }

  const rawName = instance[sourceField]
  const generated = generateSlug(typeof rawName === 'string' ? rawName : String(rawName ?? ''))
  const base = generated.slice(0, SLUG_MAX_LENGTH - SUFFIX_ROOM).replace(/-$/, '') || fallback

  if (!base) {
    instance[targetField] = null
    return
  }

  // On récupère tous les slugs qui commencent par base ou base-<num>, dans la
  // transaction de l'écriture : elle voit les lignes qu'elle vient de créer.
  // Le slug de la ligne modifiée ne compte pas : elle peut le garder.
  const existing = await modelClass
    .query(instance.$trx ? { client: instance.$trx } : undefined)
    .where((query: any) => {
      query.where(targetField, base).orWhereLike(targetField, `${base}-%`)
    })
    .if(instance.$isPersisted, (query: any) => query.whereNot('id', instance.id))
    .select([targetField])
  const existingSlugs = new Set(existing.map((row: any) => row[targetField]))

  if (!existingSlugs.has(base)) {
    instance[targetField] = base
    return
  }

  let suffix = 2
  while (existingSlugs.has(`${base}-${suffix}`)) {
    suffix++
  }

  instance[targetField] = `${base}-${suffix}`
}
