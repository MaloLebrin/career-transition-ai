import { OrganizationFactory } from '#database/factories/organization_factory'
import Skill from '#models/skill'
import { availableSkills, findOrCreateSkills } from '#services/skills_catalog_service'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

/** Les ajouts simultanés sont couverts par `tests/functional/concurrency/skills.spec.ts`. */
test.group('findOrCreateSkills (#226)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  const find = (organizationId: number, ...names: string[]) =>
    db.transaction((trx) =>
      findOrCreateSkills(
        trx,
        organizationId,
        names.map((name) => ({ name }))
      )
    )

  test('le catalogue global prime sur la compétence du cabinet', async ({ assert }) => {
    const org = await OrganizationFactory.create()
    await Skill.create({ organizationId: org.id, name: 'Gestion de projet', category: null })
    const shared = await Skill.create({
      organizationId: null,
      name: 'Gestion de Projet',
      category: null,
    })

    const skills = await find(org.id, '  gestion   DE projet ')
    assert.equal(skills.get('gestion de projet')?.id, shared.id)
  })

  test('réutilise celle du cabinet, jamais celle d’un autre', async ({ assert }) => {
    const [org, other] = await OrganizationFactory.createMany(2)
    const own = await Skill.create({ organizationId: org.id, name: 'Écoute', category: null })
    await Skill.create({ organizationId: other.id, name: 'Audit', category: null })

    // Lettre accentuée comprise : la casse est comparée par Postgres.
    const skills = await find(org.id, 'ÉCOUTE', 'audit')
    assert.equal(skills.get('écoute')?.id, own.id)
    assert.equal(skills.get('audit')?.organizationId, org.id)
  })

  test('doublons déjà en base : la plus ancienne, sans fusion', async ({ assert }) => {
    const org = await OrganizationFactory.create()
    const first = await Skill.create({ organizationId: org.id, name: 'Excel', category: null })
    await Skill.create({ organizationId: org.id, name: 'excel', category: null })

    const skills = await find(org.id, 'EXCEL')
    assert.equal(skills.get('excel')?.id, first.id)
    assert.lengthOf(await Skill.query().where('organizationId', org.id), 2)
  })

  test('crée une seule compétence par nom, rognée, et ignore les noms vides', async ({
    assert,
  }) => {
    const org = await OrganizationFactory.create()
    const skills = await find(
      org.id,
      ' Analyse  de données ',
      'ANALYSE DE DONNÉES',
      ' ',
      'C++',
      'C'
    )

    assert.sameMembers([...skills.keys()], ['analyse de données', 'c++', 'c'])
    const created = await Skill.query().where('organizationId', org.id)
    assert.lengthOf(created, 3)
    // « C++ » et « C » donnent le même slug de base : départagés dans la transaction.
    assert.lengthOf([...new Set(created.map((skill) => skill.slug))], 3)
  })
})

test.group('availableSkills (#245)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('catalogue global et cabinet, triés ; ni autre cabinet ni compétence supprimée', async ({
    assert,
  }) => {
    const [org, other] = await OrganizationFactory.createMany(2)
    const add = (organizationId: number | null, name: string, deletedAt: DateTime | null = null) =>
      Skill.create({ organizationId, name, category: null, deletedAt })
    const shared = await add(null, 'zz-global')
    const own = await add(org.id, 'aa-cabinet')
    const foreign = await add(other.id, 'aa-autre')
    const deleted = await add(org.id, 'aa-supprimee', DateTime.now())

    const skills = await availableSkills(org.id)
    const ids = skills.map((skill) => skill.id)

    assert.isBelow(ids.indexOf(own.id), ids.indexOf(shared.id))
    assert.include(ids, own.id)
    assert.notInclude(ids, foreign.id)
    assert.notInclude(ids, deleted.id)
  })
})
