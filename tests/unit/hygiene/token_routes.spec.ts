import { TOKEN_PATH_PREFIXES } from '#shared/constants/error_tracking'
import router from '@adonisjs/core/services/router'
import { test } from '@japa/runner'

/**
 * Garde des routes à jeton (#178) : un lien envoyé par e-mail porte son jeton
 * dans le chemin. `scrubUrl` ne le masque à coup sûr (quelle que soit sa
 * longueur ou son alphabet) que derrière un préfixe de `TOKEN_PATH_PREFIXES`.
 * Toute nouvelle route `:token` doit donc y être ajoutée, sinon son jeton
 * partirait en clair chez Sentry.
 */
test.group('Hygiene | routes à jeton couvertes par TOKEN_PATH_PREFIXES', () => {
  test('chaque route `:token` commence par un préfixe connu', ({ assert }) => {
    // Routes préchargées (`#start/routes`) ; commit idempotent pour lire les motifs.
    router.commit()
    const patterns = Object.values(router.toJSON())
      .flat()
      .map((route) => route.pattern)
    const tokenRoutes = patterns.filter((pattern) => /(^|\/):token(\/|$)/.test(pattern))

    assert.isAbove(tokenRoutes.length, 0, 'aucune route à jeton : la garde ne vérifie plus rien')
    assert.deepEqual(
      tokenRoutes.filter(
        (pattern) => !TOKEN_PATH_PREFIXES.some((prefix) => pattern.startsWith(`${prefix}/`))
      ),
      [],
      'ces routes à jeton manquent dans TOKEN_PATH_PREFIXES (#shared/constants/error_tracking)'
    )
  })
})
