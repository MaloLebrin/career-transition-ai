export const NOTE_VISIBILITY = {
  PRIVATE: 'private',
  SHARED: 'shared',
} as const

export type NoteVisibility = (typeof NOTE_VISIBILITY)[keyof typeof NOTE_VISIBILITY]

export const noteVisibilityValues = Object.values(NOTE_VISIBILITY)

/** Qui lit la note, affiché dans les formulaires (#230). Une note privée reste dans l'export RGPD. */
export const NOTE_READERS_NOTICES: Record<NoteVisibility, string> = {
  [NOTE_VISIBILITY.PRIVATE]:
    "Vous seul pouvez lire cette note dans l'application : ni l'accompagné, ni vos collègues, ni l'administrateur. Elle figure toutefois dans l'export de ses données si l'accompagné le demande.",
  [NOTE_VISIBILITY.SHARED]:
    "Cette note sera visible par l'accompagné dans son espace personnel, et par les membres de l'équipe qui ont accès à sa fiche.",
}
