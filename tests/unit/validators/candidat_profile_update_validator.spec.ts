import { test } from '@japa/runner'
import { candidatProfileUpdateValidator } from '#validators/profile/candidat_profile_update_validator'

test.group('candidatProfileUpdateValidator', () => {
  test('accepts empty payload', async ({ assert }) => {
    const result = await candidatProfileUpdateValidator.validate({})
    assert.deepEqual(result, {})
  })

  test('accepts basic profile fields', async ({ assert }) => {
    const result = await candidatProfileUpdateValidator.validate({
      name: 'Jean Dupont',
      currentRole: 'Développeur',
      targetRole: 'Lead',
      summary: 'Résumé',
    })

    assert.equal(result.name, 'Jean Dupont')
    assert.equal(result.currentRole, 'Développeur')
    assert.equal(result.targetRole, 'Lead')
    assert.equal(result.summary, 'Résumé')
  })

  test('accepts onboarding arrays (lenient strings)', async ({ assert }) => {
    const result = await candidatProfileUpdateValidator.validate({
      experiences: [
        {
          title: 'Dev',
          company: 'ACME',
          type: 'CDI',
          startDate: '2024-01',
          endDate: '2025-02-01',
          isCurrent: false,
          description: 'Missions',
        },
      ],
      educations: [
        {
          degree: 'Master',
          school: 'Uni',
          startDate: '2018-09-01',
          endDate: null,
          isCurrent: true,
          description: '',
        },
      ],
      skills: [{ name: 'TypeScript', level: 4 }],
    })

    assert.lengthOf(result.experiences!, 1)
    assert.lengthOf(result.educations!, 1)
    assert.lengthOf(result.skills!, 1)
    assert.equal(result.skills![0].name, 'TypeScript')
    assert.equal(result.skills![0].level, 4)
  })

  test('écarte l’adresse e-mail : elle a sa propre demande, confirmée par lien', async ({
    assert,
  }) => {
    const result = await candidatProfileUpdateValidator.validate({
      name: 'Jean Dupont',
      email: 'nouvelle@example.com',
    })
    assert.deepEqual(result, { name: 'Jean Dupont' })
  })

  /** Messages par champ, tels que le formulaire les reçoit (#226). */
  async function errorsFor(payload: object) {
    const [error] = await candidatProfileUpdateValidator.tryValidate(payload as never)
    return Object.fromEntries(
      (error?.messages ?? []).map(({ field, message }: { field: string; message: string }) => [
        field,
        message,
      ])
    )
  }

  test('champ facultatif vidé : `null` conservé ; nom vidé : refusé', async ({ assert }) => {
    const cleared = { currentRole: null, targetRole: null, summary: null }
    assert.deepEqual(await candidatProfileUpdateValidator.validate(cleared), cleared)
    assert.deepEqual(await errorsFor({ name: null }), { name: 'Indiquez votre nom complet.' })
    assert.deepEqual(await errorsFor({ name: '  ' }), { name: 'Indiquez votre nom complet.' })
  })

  test('ligne incomplète ou sans date lisible : refusée sous son champ', async ({ assert }) => {
    const errors = await errorsFor({
      experiences: [
        { title: 'Dev', company: 'ACME', startDate: '2024-01' },
        { title: 'Dev', company: 'ACME', startDate: 'été 2018' },
      ],
      educations: [{ degree: 'Licence' }],
    })

    assert.sameMembers(Object.keys(errors), [
      'experiences.1.startDate',
      'educations.0.school',
      'educations.0.startDate',
    ])
    assert.include(errors['experiences.1.startDate'], 'été 2018')
  })

  test('ligne entièrement vide : acceptée, le service l’ignore', async ({ assert }) => {
    assert.deepEqual(await errorsFor({ experiences: [{}], educations: [{ degree: '' }] }), {})
  })

  test('écarte le statut et l’onboarding (#214)', async ({ assert }) => {
    const result = await candidatProfileUpdateValidator.validate({
      name: 'Jean Dupont',
      onboarded: true,
      status: 'active',
    })
    assert.deepEqual(result, { name: 'Jean Dupont' })
  })
})
