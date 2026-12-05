import { test } from '@japa/runner'
import {
  SYNTHESIS_TEXT_MAX_LENGTH,
  updateSynthesisValidator,
} from '#validators/employee_synthesis/update_synthesis_validator'

test.group('updateSynthesisValidator', () => {
  test('accepte les trois textes, rognés', async ({ assert }) => {
    const result = await updateSynthesisValidator.validate({
      expertNotesInternal: '  Interne ',
      expertCommentsShared: 'Partagé',
      executiveSummaryOverride: 'Résumé',
    })
    assert.deepEqual(result, {
      expertNotesInternal: 'Interne',
      expertCommentsShared: 'Partagé',
      executiveSummaryOverride: 'Résumé',
    })
  })

  test('accepte des champs nuls ou absents', async ({ assert }) => {
    const result = await updateSynthesisValidator.validate({ expertNotesInternal: null })
    assert.deepEqual(result, { expertNotesInternal: null })
  })

  test('rejette un texte non textuel ou trop long', async ({ assert }) => {
    await assert.rejects(() => updateSynthesisValidator.validate({ expertCommentsShared: 42 }))
    await assert.rejects(() =>
      updateSynthesisValidator.validate({
        executiveSummaryOverride: 'a'.repeat(SYNTHESIS_TEXT_MAX_LENGTH + 1),
      })
    )
  })

  test('message en français pour un texte trop long', async ({ assert }) => {
    try {
      await updateSynthesisValidator.validate({
        expertNotesInternal: 'a'.repeat(SYNTHESIS_TEXT_MAX_LENGTH + 1),
      })
      assert.fail('aurait dû être refusé')
    } catch (error: any) {
      assert.match(error.messages[0].message, /^Ce texte dépasse 20\s000 caractères\.$/)
      assert.equal(error.messages[0].field, 'expertNotesInternal')
    }
  })
})
