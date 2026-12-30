import type Note from '#models/note'

/** Note telle que les pages de l'équipe l'affichent ; `author` doit être préchargé. */
export function mapNoteForTeam(note: Note, viewerId: number) {
  return {
    id: note.id,
    content: note.content,
    visibility: note.visibility,
    supportPlanStepId: note.supportPlanStepId,
    exerciseResultId: note.exerciseResultId,
    authorId: note.authorId,
    authorName: note.author?.name ?? 'Unknown',
    createdAt: note.createdAt.toISO(),
    updatedAt: note.updatedAt.toISO(),
    canEdit: note.authorId === viewerId,
  }
}
