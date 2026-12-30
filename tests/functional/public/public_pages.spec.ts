import type User from '#models/user'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createSuperAdmin,
  createUser,
} from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { truncateDb } from '#tests/utils/db'
import { countQueries } from '#tests/utils/query_counter'
import { test } from '@japa/runner'

/** Réservées aux invités (`guest`) : sans objet une fois connecté. */
const GUEST_PAGES: Array<[string, string]> = [
  ['/', 'home'],
  ['/auth/login', 'Login'],
  ['/auth/register', 'Register'],
  ['/inscription', 'RegisterCandidate'],
]

/** Lisibles par tous, connecté ou non (#224) : `silentAuth`, jamais `guest`. */
const OPEN_PAGES: Array<[string, string]> = [
  ['/parcours', 'Journey'],
  ['/methodologie', 'Methodology'],
  ['/offre', 'Offer'],
  ['/tarifs', 'Pricing'],
  ['/cabinets', 'Cabinets'],
  ['/cabinets/tarifs', 'CabinetPricing'],
  ['/qui-sommes-nous', 'AboutUs'],
  ['/contact', 'Contact'],
  ['/mentions-legales', 'LegalNotice'],
  ['/confidentialite', 'PrivacyPolicy'],
  ['/securite', 'Security'],
  ['/cgu', 'TermsOfService'],
  ['/cgv', 'TermsOfSale'],
]

const userOf = ({ user }: { user: User }) => user

/** Tous les comptes qui peuvent ouvrir une session, y compris ceux qu'un parcours retient. */
const ACCOUNTS: Array<[string, () => Promise<User>]> = [
  ['candidat', () => createCandidate().then(userOf)],
  [
    'candidat dont l’onboarding n’est pas terminé',
    () => createCandidate({ onboarded: false }).then(userOf),
  ],
  ['compte candidat sans fiche', () => createUser(USERS_ROLES.EMPLOYEE)],
  [
    'particulier dont l’adresse n’est pas vérifiée',
    () => createB2cCandidate({ onboarded: false }).then(userOf),
  ],
  ['conseiller', () => createAdvisor()],
  ['admin de cabinet', () => createAdmin()],
  ['expert', () => createUser(USERS_ROLES.EXPERT)],
  ['super admin', () => createSuperAdmin()],
]

/** `/particuliers` (ancienne URL de l'offre particuliers) : redirection permanente vers l'accueil. */
test.group('Redirection /particuliers (functional)', (group) => {
  group.each.setup(() => truncateDb())

  test('GET /particuliers redirige en 301 vers /', async ({ client }) => {
    const response = await client.get('/particuliers').redirects(0)

    response.assertStatus(301)
    response.assertHeader('location', '/')
  })
})

test.group('Pages publiques — invité (functional)', (group) => {
  group.each.setup(() => truncateDb())

  for (const [url, component] of [...GUEST_PAGES, ...OPEN_PAGES]) {
    test(`GET ${url} rend ${component}`, async ({ assert, client }) => {
      const response = await client.get(url).withInertia()

      const props = assertPage(assert, response, component, ['errors', 'flash', 'notifications'])
      assert.notProperty(props, 'user')
      // Barre latérale des conseillers seulement (#176).
      assert.notProperty(props, 'sidebarEmployees')
      assert.deepEqual(props.notifications, [])
    })
  }
})

test.group('Pages publiques — utilisateur connecté (functional)', (group) => {
  group.each.setup(() => truncateDb())

  for (const [account, createAccount] of ACCOUNTS) {
    test(`${account} : toutes les pages publiques répondent 200, sans redirection`, async ({
      assert,
      client,
    }) => {
      const user = await createAccount()

      for (const [url, component] of OPEN_PAGES) {
        const response = await client.get(url).loginAs(user).withInertia().redirects(0)

        assert.equal(response.status(), 200, url)
        const props = assertPage(assert, response, component, ['user'])
        assert.equal((props.user as { id: number }).id, user.id, url)
      }
    })

    test(`${account} : accueil, connexion et inscription redirigent vers /dashboard`, async ({
      assert,
      client,
    }) => {
      const user = await createAccount()

      for (const [url] of GUEST_PAGES) {
        const response = await client.get(url).loginAs(user).redirects(0)

        assert.equal(response.status(), 302, url)
        assert.equal(response.header('location'), '/dashboard', url)
      }
    })
  }

  test('la redirection guest conserve la query string', async ({ client }) => {
    const { user } = await createCandidate()

    const response = await client.get('/').qs({ ref: 'newsletter' }).loginAs(user).redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/dashboard?ref=newsletter')
  })

  test('le HTML servi à un connecté porte déjà « Mon espace », sans lien de connexion', async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate()

    const response = await client.get('/confidentialite').loginAs(user)
    const html = response.text()

    assert.include(html, 'Mon espace')
    assert.notInclude(html, 'href="/auth/login"')
  })

  test('requêtes SQL plafonnées : aucune pour un invité, props partagées seules sinon', async ({
    assert,
    client,
  }) => {
    const { user } = await createCandidate()
    const advisor = await createAdvisor()

    const guest = await countQueries(() => client.get('/confidentialite').withInertia())
    const candidate = await countQueries(() =>
      client.get('/confidentialite').loginAs(user).withInertia()
    )
    const team = await countQueries(() =>
      client.get('/confidentialite').loginAs(advisor).withInertia()
    )

    assert.equal(guest, 0)
    // Compte, fiche, droits, notifications (liste + non lues).
    assert.isAtMost(candidate, 5)
    // Compte, équipe plateforme, barre latérale bornée, notifications.
    assert.isAtMost(team, 5)
  })
})
