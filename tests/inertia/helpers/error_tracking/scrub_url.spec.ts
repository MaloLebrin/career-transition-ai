import { describe, expect, test } from 'vitest'
import { scrubUrl, scrubUrlsInText } from '#shared/helpers/error_tracking/scrub_url'

/** Jeton de lien e-mail : `randomBytes(32).toString('hex')`. */
const TOKEN = '9f'.repeat(32)

describe('scrubUrl (#178)', () => {
  test.each(['/onboarding', '/auth/password-reset', '/auth/verify-email'])(
    'remplace le jeton de %s/:token',
    (prefix) => {
      expect(scrubUrl(`${prefix}/${TOKEN}`)).toBe(`${prefix}/:token`)
      expect(scrubUrl(`https://app.example.com${prefix}/${TOKEN}`)).toBe(
        `https://app.example.com${prefix}/:token`
      )
    }
  )

  test('remplace aussi un jeton court derrière un préfixe connu', () => {
    expect(scrubUrl('/onboarding/abc')).toBe('/onboarding/:token')
  })

  test('garde le segment qui suit le jeton', () => {
    expect(scrubUrl(`/onboarding/${TOKEN}/step`)).toBe('/onboarding/:token/step')
  })

  test('retire query string et fragment', () => {
    expect(scrubUrl('/dashboard?email=jeanne@example.com#profil')).toBe('/dashboard')
    expect(scrubUrl(`https://app.example.com/x?token=${TOKEN}`)).toBe('https://app.example.com/x')
  })

  test('remplace un segment qui ressemble à un secret, même hors des routes connues', () => {
    expect(scrubUrl(`/nouvelle-route/${TOKEN}/fin`)).toBe('/nouvelle-route/:token/fin')
  })

  // 2ᵉ revue #199 : `.`, `+` et `=` échappaient au filet générique.
  test('masque un JWT ou un jeton base64 hors des routes connues', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI0MiJ9.c2lnbmF0dXJlLWR1LWp3dA'
    const base64 = 'q83vEjRWeJq8+3vEjRWeJq8/3vEjRWeJq8==='.replace('/', '+')
    expect(scrubUrl(`/invitation/${jwt}`)).toBe('/invitation/:token')
    expect(scrubUrl(`/lien/${base64}/ouvrir`)).toBe('/lien/:token/ouvrir')
  })

  test('un nom de fichier de 32 caractères ou plus est aussi masqué (accepté)', () => {
    expect(scrubUrl('/assets/app-0123456789abcdef0123456789abcdef.js')).toBe('/assets/:token')
  })

  test('ne touche pas aux chemins sans jeton', () => {
    expect(scrubUrl('/dashboard/conseiller/employees/42')).toBe(
      '/dashboard/conseiller/employees/42'
    )
    expect(scrubUrl('https://app.example.com:3333/auth/login')).toBe(
      'https://app.example.com:3333/auth/login'
    )
    expect(scrubUrl('/auth/password-reset')).toBe('/auth/password-reset')
    expect(scrubUrl('/assets/app-Bx12.js:10:4')).toBe('/assets/app-Bx12.js:10:4')
  })

  // Revue #199 : `user:motdepasse@` passait tel quel.
  test("retire les identifiants d'une URL", () => {
    expect(scrubUrl('postgres://app:S3cret@db:5432/app')).toBe('postgres://db:5432/app')
    expect(scrubUrl('redis://:pw@host')).toBe('redis://host')
    expect(scrubUrl('https://user@app.example.com/x?y=1')).toBe('https://app.example.com/x')
  })

  test('entrées vides ou absentes', () => {
    expect(scrubUrl('')).toBe('')
    expect(scrubUrl(undefined)).toBeUndefined()
    expect(scrubUrl(null)).toBeUndefined()
  })
})

describe('scrubUrlsInText (#178)', () => {
  test('nettoie les URL et chemins dans un message ou une stack', () => {
    const stack = [
      'TypeError: boom',
      `    at Page (https://app.example.com/auth/verify-email/${TOKEN}?email=a@b.c)`,
      '    at render (https://app.example.com/assets/app.js:12:5)',
    ].join('\n')

    expect(scrubUrlsInText(stack)).toBe(
      [
        'TypeError: boom',
        '    at Page (https://app.example.com/auth/verify-email/:token)',
        '    at render (https://app.example.com/assets/app.js:12:5)',
      ].join('\n')
    )
    expect(scrubUrlsInText(`GET /onboarding/${TOKEN} a échoué`)).toBe(
      'GET /onboarding/:token a échoué'
    )
  })

  test("retire les identifiants d'une URL au milieu d'un texte, avec ou sans chemin", () => {
    expect(
      scrubUrlsInText('connexion à postgres://app:S3cret@db:5432/app refusée (code 28P01)')
    ).toBe('connexion à postgres://db:5432/app refusée (code 28P01)')
    expect(scrubUrlsInText('ECONNREFUSED redis://:pw@cache ; nouvel essai')).toBe(
      'ECONNREFUSED redis://cache ; nouvel essai'
    )
  })

  test('laisse les dates et ratios intacts', () => {
    expect(scrubUrlsInText('le 30/11/2026, étape 1/2, et/ou')).toBe(
      'le 30/11/2026, étape 1/2, et/ou'
    )
  })

  // 3ᵉ revue #199 : un « / » au milieu d'un mot faisait perdre la suite après « ? ».
  test('ne prend pas un « / » au milieu d’un mot pour une URL', () => {
    expect(scrubUrlsInText('Invalid route a/b?x=1 in config')).toBe(
      'Invalid route a/b?x=1 in config'
    )
    expect(scrubUrlsInText('regex /^a\\/b$/ x/#ancre')).toBe('regex /^a\\/b$/ x/#ancre')
  })

  test('masque le jeton d’une URL relative au protocole', () => {
    expect(scrubUrlsInText("fetch('//app.example/onboarding/court1?e=a@b.c')")).toBe(
      "fetch('//app.example/onboarding/:token')"
    )
    expect(scrubUrl('//app.example/auth/verify-email/abc')).toBe(
      '//app.example/auth/verify-email/:token'
    )
  })

  test('laisse le texte sans URL intact', () => {
    expect(scrubUrlsInText("Cannot read properties of undefined (reading 'x')")).toBe(
      "Cannot read properties of undefined (reading 'x')"
    )
    expect(scrubUrlsInText(undefined)).toBeUndefined()
  })
})
