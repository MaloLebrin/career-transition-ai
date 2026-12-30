import type { FactoryContextContract } from '@adonisjs/lucid/types/factory'

/**
 * Adresse Faker **toujours unique** : `faker.internet.email()` seul finit par tirer deux fois la
 * même adresse, et l'index unique `users (lower(email))` (#169) fait alors échouer un test au
 * hasard — surtout en E2E, où la base n'est pas vidée entre les specs.
 */
export function uniqueFakeEmail(faker: FactoryContextContract['faker']): string {
  return faker.internet
    .email()
    .toLowerCase()
    .replace('@', `.${faker.string.alphanumeric({ length: 8, casing: 'lower' })}@`)
}
