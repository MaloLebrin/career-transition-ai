import {
  OrganizationSlugAlreadyUsedError,
  OrganizationSlugInvalidError,
} from '#exceptions/organization_errors'
import OrganizationNameAlreadyUsedException from '#exceptions/organization_name_already_used_exception'
import Organization from '#models/organization'
import { createOrganization, updateOrganization } from '#services/organization_identity_service'
import type { OrganizationIdentityInput } from '#shared/types/organization/identity'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

const create = (input: { name: string; slug?: string }, options?: { nameField?: string }) =>
  db.transaction((trx) => createOrganization(trx, input, options))

const update = (id: number, input: OrganizationIdentityInput) =>
  db.transaction((trx) =>
    updateOrganization(trx, () => Organization.findOrFail(id, { client: trx }), input)
  )

test.group('organization_identity_service — nom (#223)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('création : casse et espaces de bord ignorés, accents compris', async ({ assert }) => {
    // Ligne antérieure à la règle, enregistrée avec des espaces.
    await Organization.create({ name: ' Cabinet Élan ' })

    const error = await create({ name: 'CABINET élan' }, { nameField: 'organizationName' }).catch(
      (reason) => reason
    )

    assert.instanceOf(error, OrganizationNameAlreadyUsedException)
    assert.equal(error.field, 'organizationName')
    const other = await create({ name: '  Cabinet Autre ' })
    assert.equal(other.name, 'Cabinet Autre')
  })

  test('renommage : nom d’une autre organisation refusé, casse de son propre nom permise', async ({
    assert,
  }) => {
    const org = await create({ name: 'Cabinet Horizon' })
    await create({ name: 'Cabinet Pris' })

    await assert.rejects(
      () => update(org.id, { name: 'cabinet PRIS' }),
      OrganizationNameAlreadyUsedException
    )
    const renamed = await update(org.id, { name: 'CABINET HORIZON' })
    assert.equal(renamed.name, 'CABINET HORIZON')
    assert.equal(renamed.slug, 'cabinet-horizon')
  })

  test('doublon déjà en base : la fiche reste modifiable sans changer de nom', async ({
    assert,
  }) => {
    await Organization.create({ name: 'Cabinet X', slug: 'x-1' })
    const duplicate = await Organization.create({ name: 'cabinet x', slug: 'x-2' })

    const updated = await update(duplicate.id, { name: 'cabinet x', slug: 'x-nouveau' })

    assert.equal(updated.slug, 'x-nouveau')
    const recased = await update(duplicate.id, { name: 'CABINET X' })
    assert.equal(recased.name, 'CABINET X')
  })
})

test.group('organization_identity_service — slug (#223)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('slug saisi déjà pris : erreur sous `slug`, à la création comme à la modification', async ({
    assert,
  }) => {
    await create({ name: 'Premier', slug: 'pris' })
    const org = await create({ name: 'Second' })

    const error = await create({ name: 'Troisième', slug: ' pris ' }).catch((reason) => reason)
    assert.instanceOf(error, OrganizationSlugAlreadyUsedError)
    assert.equal(error.field, 'slug')
    assert.equal(error.status, 409)
    await assert.rejects(() => update(org.id, { slug: 'pris' }), OrganizationSlugAlreadyUsedError)
    assert.isNull(await Organization.findBy('name', 'Troisième'))
  })

  test('slug vide : généré à la création, conservé à la modification', async ({ assert }) => {
    const org = await create({ name: 'Cabinet Horizon', slug: '  ' })
    assert.equal(org.slug, 'cabinet-horizon')
    const updated = await update(org.id, { slug: '  ' })
    assert.equal(updated.slug, 'cabinet-horizon')
  })

  test('renommage : slug conservé, généré ou personnalisé, casse comprise (#272)', async ({
    assert,
  }) => {
    const generated = await create({ name: 'Cabinet Horizon' })
    const custom = await create({ name: 'Cabinet Élan', slug: 'mon-slug' })

    const renamed = await update(generated.id, { name: 'Cabinet Atlas', slug: 'cabinet-horizon' })
    assert.equal(renamed.slug, 'cabinet-horizon')
    const recased = await update(custom.id, { name: 'CABINET Élan', slug: 'mon-slug' })
    assert.equal(recased.slug, 'mon-slug')
    const emptied = await update(custom.id, { name: 'Cabinet Boréal', slug: '' })
    assert.equal(emptied.slug, 'mon-slug')
  })

  test('slug saisi au mauvais format : erreur sous `slug` (#272)', async ({ assert }) => {
    const org = await create({ name: 'Cabinet Horizon' })
    const invalid = ['Majuscule', 'avec espace', 'élan', 'a--b', '-bord', 'bord-', 'a/b']

    const errors = await Promise.all(
      invalid.flatMap((slug) => [
        create({ name: `Cabinet ${slug}`, slug }).catch((reason) => reason),
        update(org.id, { slug }).catch((reason) => reason),
      ])
    )

    assert.lengthOf(errors, invalid.length * 2)
    assert.isTrue(errors.every((error) => error instanceof OrganizationSlugInvalidError))
    assert.equal(errors[0].field, 'slug')
    assert.equal(errors[0].status, 422)
  })

  test('ancien slug hors format : conservé tant qu’il n’est pas modifié (#272)', async ({
    assert,
  }) => {
    const org = await Organization.create({ name: 'Ancien', slug: 'Ancien Slug' })
    const updated = await update(org.id, { name: 'Nouveau', slug: 'Ancien Slug' })
    assert.equal(updated.name, 'Nouveau')
    assert.equal(updated.slug, 'Ancien Slug')
  })
})
