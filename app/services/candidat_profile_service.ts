import { CandidateProfileNotFoundError } from '#exceptions/candidate_data_errors'
import { CandidateActivationUnavailableError } from '#exceptions/employee_errors'
import { CandidateLicenseLimitReachedError } from '#exceptions/team_errors'
import Education from '#models/education'
import Employee from '#models/employee'
import EmployeeSkill from '#models/employee_skill'
import Experience from '#models/experience'
import User from '#models/user'
import { EmployeesService } from '#services/employees_service'
import { findOrCreateSkills } from '#services/skills_catalog_service'
import { EXPERIENCES_TYPES } from '#shared/constants/experience'
import { parseCareerDate } from '#shared/helpers/employee/career_items'
import { skillNameKey } from '#shared/helpers/skill_name'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'

type Payload = {
  name?: string
  /** `null` : champ vidé, à effacer ; absent : conservé (#226). */
  currentRole?: string | null
  targetRole?: string | null
  summary?: string | null
  experiences?: Array<{
    title?: string
    company?: string
    type?: string
    startDate?: string
    endDate?: string | null
    isCurrent?: boolean
    description?: string
  }>
  educations?: Array<{
    degree?: string
    school?: string
    startDate?: string
    endDate?: string | null
    isCurrent?: boolean
    description?: string
  }>
  skills?: Array<{
    name?: string
    level?: number
  }>
}

type UpdateOptions = {
  /**
   * Fin de l'onboarding : active la fiche (`EmployeesService.completeOnboarding`). Sans
   * licence libre, la saisie est enregistrée quand même, puis `CandidateActivationUnavailableError`.
   */
  forceOnboarded?: boolean
}

@inject()
export class CandidatProfileService {
  constructor(private employeesService: EmployeesService) {}

  private mapFrontExperienceTypeToDb(raw?: string | null): string | null {
    const value = (raw ?? '').trim()
    if (!value) return null

    const lower = value.toLowerCase()
    if (Object.values(EXPERIENCES_TYPES).includes(lower as any)) {
      return lower
    }

    switch (value) {
      case 'CDI':
        return EXPERIENCES_TYPES.CDI
      case 'CDD':
        return EXPERIENCES_TYPES.CDD
      case 'Alternance':
        return EXPERIENCES_TYPES.ALTERNANCE
      case 'Freelance':
        return EXPERIENCES_TYPES.FREELANCE
      case 'Stage':
        return EXPERIENCES_TYPES.OTHER
      default:
        return EXPERIENCES_TYPES.OTHER
    }
  }

  private normalizeLevel(level: unknown): number {
    const n = Number(level)
    if (Number.isNaN(n)) return 3
    return Math.min(5, Math.max(1, Math.round(n)))
  }

  /**
   * Updates the authenticated candidate's User + Employee, and optionally syncs arrays.
   * Arrays are synced "exactly" only when provided (delete + recreate).
   * L'adresse e-mail n'en fait pas partie : `EmailVerificationService.requestEmailChange`.
   */
  public async updateForUser(user: User, effectivePayload: Payload, options?: UpdateOptions) {
    const forceOnboarded = options?.forceOnboarded === true
    let activated = true

    // Compte, fiche et listes en une transaction, que des listes soient envoyées
    // ou non (#173) : jamais un nom enregistré sur le compte et pas sur la fiche.
    const saved = await db.transaction(async (trx) => {
      let employee = await Employee.query({ client: trx })
        .where('userId', user.id)
        .where('organizationId', user.organizationId)
        .first()
      if (!employee) throw new CandidateProfileNotFoundError()

      if (forceOnboarded) {
        // En premier : le verrou du cabinet se prend avant toute écriture.
        try {
          employee = await this.employeesService.completeOnboarding(employee, trx)
        } catch (error) {
          if (!(error instanceof CandidateLicenseLimitReachedError)) throw error
          activated = false
        }
      }

      // Update user
      if (effectivePayload.name !== undefined) {
        user.merge({ name: effectivePayload.name })
        await user.useTransaction(trx).save()
      }

      this.employeesService.applyUpdate(employee, {
        name: effectivePayload.name ?? employee.name,
        currentRole: effectivePayload.currentRole,
        targetRole: effectivePayload.targetRole,
        summary: effectivePayload.summary,
      })

      await employee.useTransaction(trx).save()

      if (effectivePayload.experiences !== undefined) {
        await Experience.query({ client: trx }).where('employeeId', employee.id).delete()
        // Ligne incomplète déjà refusée par le validateur : il ne reste ici que les lignes vides.
        for (const exp of effectivePayload.experiences ?? []) {
          const title = (exp.title ?? '').trim()
          const company = (exp.company ?? '').trim()
          const start = parseCareerDate(exp.startDate)
          if (!title || !company || !start) continue
          const end = parseCareerDate(exp.endDate ?? null)

          await Experience.create(
            {
              employeeId: employee.id,
              title,
              company,
              type: this.mapFrontExperienceTypeToDb(exp.type) as any,
              startDate: start,
              endDate: end,
              isCurrent: exp.isCurrent === true,
              description: (exp.description ?? '').trim() || null,
              sortOrder: null,
            },
            { client: trx }
          )
        }
      }

      if (effectivePayload.educations !== undefined) {
        await Education.query({ client: trx }).where('employeeId', employee.id).delete()
        for (const edu of effectivePayload.educations ?? []) {
          const degree = (edu.degree ?? '').trim()
          const school = (edu.school ?? '').trim()
          const start = parseCareerDate(edu.startDate)
          if (!degree || !school || !start) continue
          const end = parseCareerDate(edu.endDate ?? null)

          await Education.create(
            {
              employeeId: employee.id,
              degree,
              school,
              startDate: start,
              endDate: end,
              isCurrent: edu.isCurrent === true,
              description: (edu.description ?? '').trim() || null,
              sortOrder: null,
            },
            { client: trx }
          )
        }
      }

      if (effectivePayload.skills !== undefined) {
        await EmployeeSkill.query({ client: trx }).where('employeeId', employee.id).delete()
        const requested = (effectivePayload.skills ?? []).map((s) => ({
          name: String(s.name ?? ''),
          level: this.normalizeLevel(s.level),
        }))
        const skills = await findOrCreateSkills(trx, employee.organizationId, requested)
        // Une ligne par compétence : le dernier niveau saisi l'emporte.
        const levels = new Map(
          requested.map(({ name, level }) => [skillNameKey(name), level] as const)
        )
        levels.delete('')
        for (const [key, level] of levels) {
          await EmployeeSkill.create(
            {
              employeeId: employee.id,
              skillId: skills.get(key)!.id,
              level,
            },
            { client: trx }
          )
        }
      }

      return employee
    })

    // Après la validation : la saisie est conservée (#214).
    if (!activated) throw new CandidateActivationUnavailableError()

    return { user, employee: saved }
  }
}
