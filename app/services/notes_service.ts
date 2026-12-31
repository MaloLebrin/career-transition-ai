import {
  NoteForbiddenError,
  NoteLinkedResourceNotFoundError,
  NoteNotFoundError,
} from '#exceptions/note_errors'
import Employee from '#models/employee'
import Note from '#models/note'
import type User from '#models/user'
import { teamEmployeeScope } from '#services/team_employee_scope_service'
import { USERS_ROLES, type UserRole } from '#shared/types/advisor/roles'
import type { CreateNoteInput, NoteLinks, UpdateNoteInput } from '#shared/types/note/inputs'
import { NOTE_VISIBILITY } from '#shared/constants/note'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

/**
 * Notes de suivi posées par les conseillers sur un candidat.
 *
 * Toutes les lectures sont bornées à l'organisation de l'utilisateur, et la
 * fiche cible à son périmètre d'équipe (`teamEmployeeScope`, #167) : une
 * ressource hors de portée lève `NoteNotFoundError` (404), jamais un 403 qui en
 * confirmerait l'existence.
 *
 * Note privée (#230) : lue, modifiée et supprimée par son auteur seulement,
 * l'admin du cabinet compris parmi ceux qui ne la voient pas. Le filtre est dans
 * la requête (`readableNotesScope`), jamais dans la page.
 */
const NOTE_AUTHOR_ROLES: readonly UserRole[] = [
  USERS_ROLES.ADVISOR,
  USERS_ROLES.EXPERT,
  USERS_ROLES.ADMIN,
]

/** Notes que `user` peut lire : les partagées, et les siennes. */
export function readableNotesScope(user: Pick<User, 'id'>) {
  return (query: any) => {
    query.where((scope: any) =>
      scope.where('visibility', NOTE_VISIBILITY.SHARED).orWhere('authorId', user.id)
    )
  }
}

export class NotesService {
  /**
   * Notes d'une fiche affichées à un membre de l'équipe, les plus récentes
   * d'abord, auteur préchargé. `links` les restreint à un rendez-vous ou à des
   * résultats d'exercice. `employeeId` vient d'une fiche déjà lue dans le
   * périmètre de `user`.
   */
  public async listForTeam(
    user: Pick<User, 'id'>,
    employeeId: number,
    links?: NoteLinks
  ): Promise<Note[]> {
    return Note.query()
      .where('employeeId', employeeId)
      .where(readableNotesScope(user))
      .if(links, (query) => query.where((scope) => this.linkedTo(scope, links!)))
      .preload('author')
      .orderBy('createdAt', 'desc')
  }

  /**
   * Notes partagées d'une fiche, les plus récentes d'abord, auteur préchargé :
   * page de profil, celle que le candidat voit aussi.
   */
  public async listShared(employeeId: number): Promise<Note[]> {
    return Note.query()
      .where('employeeId', employeeId)
      .where('visibility', NOTE_VISIBILITY.SHARED)
      .preload('author')
      .orderBy('createdAt', 'desc')
  }

  /**
   * Détache de résultats sur le point d'être supprimés les notes privées des
   * autres membres (#230) : la clé étrangère les effacerait en cascade, alors que
   * seul leur auteur peut les supprimer. Il les retrouve parmi les notes de la fiche.
   */
  public async detachPrivateNotesOfOthers(
    user: Pick<User, 'id'>,
    exerciseResultIds: number[],
    trx: TransactionClientContract
  ): Promise<void> {
    await Note.query({ client: trx })
      .whereIn('exerciseResultId', exerciseResultIds)
      .where('visibility', NOTE_VISIBILITY.PRIVATE)
      .whereNot('authorId', user.id)
      .update({ exerciseResultId: null })
  }

  private linkedTo(scope: any, { supportPlanStepId, exerciseResultIds }: NoteLinks) {
    if (supportPlanStepId) scope.orWhere('supportPlanStepId', supportPlanStepId)
    if (exerciseResultIds) scope.orWhereIn('exerciseResultId', exerciseResultIds)
  }

  /**
   * Candidat sur lequel `user` peut écrire une note.
   *
   * Les conseillers, les experts de la plateforme (sur leurs particuliers
   * assignés) et les admins d'organisation rédigent des notes : le middleware
   * `advisorOrAdmin()` laisse aussi passer le super admin, d'où ce contrôle
   * métier.
   */
  public async getEmployeeForNewNote(user: User, employeeId: number): Promise<Employee> {
    if (!NOTE_AUTHOR_ROLES.includes(user.role)) {
      throw new NoteForbiddenError('Only advisors can create notes')
    }

    const employee = await Employee.query()
      .where('id', employeeId)
      .where(teamEmployeeScope(user))
      .first()

    if (!employee) {
      throw new NoteNotFoundError('Candidat introuvable.')
    }

    return employee
  }

  /**
   * Crée la note. L'étape et le résultat d'exercice éventuellement liés doivent
   * appartenir au candidat.
   */
  public async create(user: User, employee: Employee, input: CreateNoteInput): Promise<Note> {
    if (input.supportPlanStepId) {
      const step = await employee
        .related('supportPlanSteps')
        .query()
        .where('id', input.supportPlanStepId)
        .first()
      if (!step) {
        throw new NoteLinkedResourceNotFoundError('Étape introuvable.')
      }
    }

    if (input.exerciseResultId) {
      const result = await employee
        .related('exerciseResults')
        .query()
        .where('id', input.exerciseResultId)
        .first()
      if (!result) {
        throw new NoteLinkedResourceNotFoundError('Résultat introuvable.')
      }
    }

    return Note.create({
      organizationId: user.organizationId,
      employeeId: employee.id,
      authorId: user.id,
      content: input.content,
      visibility: input.visibility,
      supportPlanStepId: input.supportPlanStepId ?? null,
      exerciseResultId: input.exerciseResultId ?? null,
    })
  }

  /**
   * Note dont `user` est l'auteur, sur une fiche de son
   * périmètre d'équipe (`teamEmployeeScope`, #167). Toute autre note — d'un
   * collègue, d'une autre organisation, ou d'un candidat réassigné à un
   * autre conseiller — est introuvable (404), sans confirmer qu'elle existe.
   */
  public async getEditableNote(user: User, noteId: number): Promise<Note> {
    const note = await Note.query()
      .where('id', noteId)
      .where('organizationId', user.organizationId)
      .where('authorId', user.id)
      .whereIn('employeeId', Employee.query().select('id').where(teamEmployeeScope(user)))
      .first()

    if (!note) {
      throw new NoteNotFoundError()
    }

    return note
  }

  /** Modification partielle : les champs absents sont conservés. */
  public async update(note: Note, input: UpdateNoteInput): Promise<Note> {
    if (input.content !== undefined) {
      note.content = input.content
    }
    if (input.visibility !== undefined) {
      note.visibility = input.visibility
    }
    return note.save()
  }

  /**
   * Suppression définitive (#175) : une note effacée ne reste pas en base,
   * hors de l'export RGPD et sans durée de conservation.
   */
  public async delete(note: Note): Promise<void> {
    await note.delete()
  }
}
