import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Organization from '#models/organization'

test.group('Organization slug hook', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('generates slug from name when creating', async ({ assert }) => {
    const org = await Organization.create({ name: 'My Company', logoUrl: null })

    assert.equal(org.slug, 'my-company')
  })

  test('ensures slug uniqueness by suffixing', async ({ assert }) => {
    const first = await Organization.create({ name: 'My Company', logoUrl: null })
    const second = await Organization.create({ name: 'My Company', logoUrl: null })

    assert.equal(first.slug, 'my-company')
    assert.notEqual(second.slug, first.slug)
    assert.isTrue(second.slug.startsWith('my-company-'))
  })

  test('does not override explicit slug', async ({ assert }) => {
    const explicitSlug = `custom-slug-${Date.now()}`
    const org = await Organization.create({
      name: 'Custom Org',
      slug: explicitSlug,
      logoUrl: null,
    })

    assert.equal(org.slug, explicitSlug)
  })

  test('nom sans caractère de slug : base de repli, jamais une chaîne vide (#223)', async ({
    assert,
  }) => {
    const first = await Organization.create({ name: '株式会社' })
    const second = await Organization.create({ name: '???' })

    assert.equal(first.slug, 'organisation')
    assert.equal(second.slug, 'organisation-2')
  })

  test('nom long : slug tronqué à la taille de la colonne, suffixe compris (#223)', async ({
    assert,
  }) => {
    const name = 'a'.repeat(255)
    const first = await Organization.create({ name })
    const second = await Organization.create({ name })

    assert.equal(second.slug, `${first.slug}-2`)
    assert.isAtMost(second.slug.length, 100)
  })

  test('la base libre est prise même si un slug plus long commence pareil (#223)', async ({
    assert,
  }) => {
    await Organization.create({ name: 'Cabinet Horizon Lyon' })
    const org = await Organization.create({ name: 'Cabinet Horizon' })
    assert.equal(org.slug, 'cabinet-horizon')
  })
})
