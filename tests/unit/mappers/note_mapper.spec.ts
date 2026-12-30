import { mapNoteForTeam } from '#mappers/note_mapper'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

const note = {
  id: 1,
  content: 'À revoir',
  visibility: 'private',
  supportPlanStepId: null,
  exerciseResultId: 4,
  authorId: 7,
  author: { name: 'Conseillère Démo' },
  createdAt: DateTime.fromISO('2026-01-01T00:00:00.000Z', { zone: 'utc' }),
  updatedAt: DateTime.fromISO('2026-01-02T00:00:00.000Z', { zone: 'utc' }),
}

test.group('mapNoteForTeam', () => {
  test("modifiable par son auteur seulement, avec le nom de l'auteur", ({ assert }) => {
    assert.deepEqual(mapNoteForTeam(note as any, 7), {
      id: 1,
      content: 'À revoir',
      visibility: 'private',
      supportPlanStepId: null,
      exerciseResultId: 4,
      authorId: 7,
      authorName: 'Conseillère Démo',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      canEdit: true,
    } as any)
    assert.isFalse(mapNoteForTeam(note as any, 8).canEdit)
  })

  test('auteur supprimé : nom de repli', ({ assert }) => {
    assert.equal(mapNoteForTeam({ ...note, author: null } as any, 7).authorName, 'Unknown')
  })
})
