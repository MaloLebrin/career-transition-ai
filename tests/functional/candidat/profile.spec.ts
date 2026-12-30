import { test } from '@japa/runner'
import { EducationFactory } from '#database/factories/education_factory'
import { ExperienceFactory } from '#database/factories/experience_factory'
import { NoteFactory } from '#database/factories/note_factory'
import { SkillFactory } from '#database/factories/skill_factory'
import Education from '#models/education'
import Employee from '#models/employee'
import User from '#models/user'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { NOTE_VISIBILITY } from '#shared/constants/note'
import { createAdvisor, createCandidate, createOrganization } from '#tests/support/actors'
import { assertPage } from '#tests/support/inertia_page'
import { assertFieldErrors, inertiaErrors } from '#tests/support/validation'
import { truncateDb } from '#tests/utils/db'
import { DateTime } from 'luxon'

/**
 * Profil candidat :
 * - `GET /dashboard/candidat/profile` (`EmployeesController.showProfileDashboard`),
 *   derrière `checkOnboarding()` ;
 * - `PUT /dashboard/candidat/profile` (`AuthController.updateProfileCandidat`),
 *   hors `checkOnboarding()`. L'adresse e-mail : `email_change.spec.ts`.
 */

const URL = '/dashboard/candidat/profile'
const PAGE = 'dashboard/employee/profile/Home'

test.group('Candidat — profil : page (GET)', (group) => {
  group.each.setup(() => truncateDb())

  test('rend la page avec la fiche, ses formations et expériences', async ({ client, assert }) => {
    const { user, employee } = await createCandidate()
    const education = await EducationFactory.merge({ employeeId: employee.id }).create()
    const experience = await ExperienceFactory.merge({ employeeId: employee.id }).create()

    const response = await client.get(URL).loginAs(user).withInertia()

    const props = assertPage(assert, response, PAGE, [
      'employeeId',
      'employee',
      'notes',
      'availableSkills',
    ])
    assert.equal(props.employeeId, employee.id)
    const dto = props.employee as {
      id: number
      educations: Array<{ id: number }>
      experiences: Array<{ id: number }>
    }
    assert.equal(dto.id, employee.id)
    assert.deepEqual(
      dto.educations.map((e) => e.id),
      [education.id]
    )
    assert.deepEqual(
      dto.experiences.map((e) => e.id),
      [experience.id]
    )
  })

  test('ne transmet jamais les notes du conseiller (advisorNotes) au candidat', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    employee.advisorNotes = 'Note confidentielle du conseiller'
    await employee.save()

    const response = await client.get(URL).loginAs(user).withInertia()

    const props = assertPage(assert, response, PAGE, ['employee'])
    assert.notProperty(props.employee as object, 'advisorNotes')
    assert.notInclude(JSON.stringify(props), 'Note confidentielle du conseiller')
  })

  test("n'expose que les notes partagées, sans droit d'édition", async ({ client, assert }) => {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })
    const base = { organizationId: employee.organizationId, employeeId: employee.id }
    const shared = await NoteFactory.merge({
      ...base,
      authorId: advisor.id,
      visibility: NOTE_VISIBILITY.SHARED,
      content: 'Note partagée',
    }).create()
    await NoteFactory.merge({
      ...base,
      authorId: advisor.id,
      visibility: NOTE_VISIBILITY.PRIVATE,
      content: 'Note privée',
    }).create()

    const response = await client.get(URL).loginAs(user).withInertia()

    const props = assertPage(assert, response, PAGE)
    const notes = props.notes as Array<{
      id: number
      content: string
      authorName: string
      canEdit: boolean
    }>
    assert.lengthOf(notes, 1)
    assert.equal(notes[0].id, shared.id)
    assert.equal(notes[0].content, 'Note partagée')
    assert.equal(notes[0].authorName, advisor.name ?? 'Unknown')
    assert.isFalse(notes[0].canEdit)
  })

  test("propose les compétences de l'organisation et globales, pas celles d'une autre", async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    const otherOrg = await createOrganization()
    const own = await SkillFactory.merge({
      organizationId: employee.organizationId,
      name: 'Budget',
    }).create()
    const global = await SkillFactory.merge({ organizationId: null, name: 'Anglais' }).create()
    await SkillFactory.merge({ organizationId: otherOrg.id, name: 'Secret' }).create()
    await SkillFactory.merge({
      organizationId: employee.organizationId,
      name: 'Archivée',
      deletedAt: DateTime.now(),
    }).create()

    const response = await client.get(URL).loginAs(user).withInertia()

    const props = assertPage(assert, response, PAGE)
    const skills = props.availableSkills as Array<{ id: number; name: string }>
    // Triées par nom.
    assert.deepEqual(
      skills.map((s) => s.id),
      [global.id, own.id]
    )
  })

  test("renvoie vers l'onboarding un candidat non onboardé", async ({ client }) => {
    const { user } = await createCandidate({ onboarded: false })

    const response = await client.get(URL).loginAs(user).redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/dashboard/candidat/onboarding')
  })

  test('refuse un conseiller (403)', async ({ client }) => {
    const advisor = await createAdvisor()

    const response = await client.get(URL).loginAs(advisor).redirects(0)

    response.assertStatus(403)
  })
})

test.group('Candidat — profil : mise à jour (PUT)', (group) => {
  group.each.setup(() => truncateDb())

  test("met à jour l'utilisateur et la fiche, puis redirige vers l'accueil", async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()

    const response = await client
      .put(URL)
      .loginAs(user)
      .json({
        name: 'Camille Martin',
        currentRole: 'Comptable',
        targetRole: 'Contrôleuse de gestion',
        summary: 'Reconversion vers le contrôle de gestion',
      })
      .header('referer', URL)
      .redirects(0)

    // Formulaire d'identité de la page profil (#70) : retour sur la page.
    response.assertStatus(302)
    response.assertHeader('location', URL)
    response.assertFlashMessage('success', 'Profil mis à jour.')

    await user.refresh()
    assert.equal(user.name, 'Camille Martin')

    await employee.refresh()
    assert.equal(employee.name, 'Camille Martin')
    assert.equal(employee.currentRole, 'Comptable')
    assert.equal(employee.targetRole, 'Contrôleuse de gestion')
    assert.equal(employee.summary, 'Reconversion vers le contrôle de gestion')
  })

  test('un payload partiel ne modifie que les champs fournis', async ({ client, assert }) => {
    const { user, employee } = await createCandidate()
    const before = { name: employee.name, currentRole: employee.currentRole }

    await client.put(URL).loginAs(user).json({ targetRole: 'Data analyst' }).redirects(0)

    await employee.refresh()
    assert.equal(employee.targetRole, 'Data analyst')
    assert.equal(employee.name, before.name)
    assert.equal(employee.currentRole, before.currentRole)
  })

  test('un tableau fourni remplace exactement les formations existantes', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    await EducationFactory.merge({ employeeId: employee.id, degree: 'Ancienne' }).create()

    await client
      .put(URL)
      .loginAs(user)
      .json({
        educations: [
          { degree: 'BTS', school: 'Lycée Voltaire', startDate: '2010-09', endDate: '2012-06' },
          // Ligne ajoutée mais jamais remplie : ignorée, sans erreur.
          { degree: '', school: '', startDate: '' },
        ],
      })
      .redirects(0)

    const educations = await Education.query().where('employeeId', employee.id)
    assert.lengthOf(educations, 1)
    assert.equal(educations[0].degree, 'BTS')
    assert.equal(educations[0].startDate.toISODate(), '2010-09-01')
    assert.equal(educations[0].endDate?.toISODate(), '2012-06-01')
  })

  test('un champ facultatif vidé est effacé, un champ absent est conservé (#226)', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    await employee
      .merge({ currentRole: 'Comptable', targetRole: 'Contrôleur', summary: 'Résumé' })
      .save()

    await client.put(URL).loginAs(user).json({ targetRole: '', summary: '  ' }).redirects(0)

    await employee.refresh()
    assert.isNull(employee.targetRole)
    assert.isEmpty(employee.summary ?? '')
    assert.equal(employee.currentRole, 'Comptable')

    await client.put(URL).loginAs(user).json({ currentRole: '' }).redirects(0)

    await employee.refresh()
    assert.equal(employee.currentRole, '')
  })

  test('le nom est obligatoire : le vider est refusé sous le champ (#226)', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()

    const response = await client
      .put(URL)
      .loginAs(user)
      .json({ name: '', targetRole: 'Autre' })
      .redirects(0)

    assertFieldErrors(assert, response, ['name'])
    assert.deepEqual(inertiaErrors(response).name, ['Indiquez votre nom complet.'])
    const reloaded = await Employee.findOrFail(employee.id)
    assert.equal(reloaded.name, employee.name)
    assert.notEqual(reloaded.targetRole, 'Autre')
  })

  test('refuse un champ invalide sans rien modifier', async ({ client, assert }) => {
    const { user } = await createCandidate()
    const name = user.name

    const response = await client
      .put(URL)
      .loginAs(user)
      .json({ name: 'Nouveau nom', skills: 'pas-un-tableau' })
      .redirects(0)

    assertFieldErrors(assert, response, ['skills'])
    await user.refresh()
    assert.equal(user.name, name)
  })

  test("reste accessible avant la fin de l'onboarding", async ({ client, assert }) => {
    const { user, employee } = await createCandidate({ onboarded: false })

    const response = await client
      .put(URL)
      .loginAs(user)
      .json({ currentRole: 'Vendeur' })
      .header('referer', '/dashboard/candidat')
      .redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/dashboard/candidat')
    const reloaded = await Employee.findOrFail(employee.id)
    assert.equal(reloaded.currentRole, 'Vendeur')
    assert.isFalse(reloaded.onboarded)
  })

  /** Régression #214 : `onboarded: true` remettait une fiche en pause ou archivée en « actif ». */
  for (const status of [EMPLOYEES_STATUS.ON_HOLD, EMPLOYEES_STATUS.COMPLETED]) {
    test(`ne change jamais le statut de la fiche (${status})`, async ({ client, assert }) => {
      const { user, employee } = await createCandidate({ onboarded: false })
      await employee.merge({ status }).save()

      await client
        .put(URL)
        .loginAs(user)
        .json({ currentRole: 'Vendeur', onboarded: true, status: 'active' })
        .redirects(0)

      await employee.refresh()
      assert.equal(employee.currentRole, 'Vendeur')
      assert.equal(employee.status, status)
      assert.isFalse(employee.onboarded)
    })
  }

  test('fiche archivée : session coupée, ni saisie ni statut enregistrés (#213)', async ({
    client,
    assert,
  }) => {
    const { user, employee } = await createCandidate()
    await employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED, currentRole: 'Avant' }).save()

    const response = await client
      .put(URL)
      .loginAs(user)
      .json({ currentRole: 'Vendeur' })
      .redirects(0)

    response.assertHeader('location', '/auth/login')
    await employee.refresh()
    assert.equal(employee.currentRole, 'Avant')
    assert.equal(employee.status, EMPLOYEES_STATUS.ARCHIVED)
  })

  test('refuse un conseiller (403)', async ({ client }) => {
    const advisor = await createAdvisor()

    const response = await client.put(URL).loginAs(advisor).json({ name: 'Intrus' }).redirects(0)

    response.assertStatus(403)
  })

  test('redirige un visiteur non connecté vers la connexion', async ({ client }) => {
    const response = await client.put(URL).json({ name: 'Anonyme' }).redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/auth/login')
  })
})
