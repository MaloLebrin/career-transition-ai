import { ChatConversationFactory } from '#database/factories/chat_conversation_factory'
import { ChatMessageFactory } from '#database/factories/chat_message_factory'
import { EducationFactory } from '#database/factories/education_factory'
import { ContactRequestFactory } from '#database/factories/contact_request_factory'
import { EmployeeFactory } from '#database/factories/employee_factory'
import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { ExpertRequestFactory } from '#database/factories/expert_request_factory'
import { PdfExportFactory } from '#database/factories/pdf_export_factory'
import { EMPLOYEE_SYNTHESIS_SHARE_STATUSES } from '#models/employee_synthesis'
import { EXERCICE_RESULTS_TYPES } from '#shared/constants/exercises'
import { PDF_EXPORT_FAILED_MESSAGE, PDF_EXPORT_STATUSES } from '#shared/constants/pdf_export'
import { ExperienceFactory } from '#database/factories/experience_factory'
import { EmployeeSkillFactory } from '#database/factories/employee_skill_factory'
import { MediaFactory } from '#database/factories/media_factory'
import { NoteFactory } from '#database/factories/note_factory'
import { SkillFactory } from '#database/factories/skill_factory'
import { SupportPlanStepExerciseFactory } from '#database/factories/support_plan_step_exercise_factory'
import { SupportPlanStepFactory } from '#database/factories/support_plan_step_factory'
import BlockedContactEmail from '#models/blocked_contact_email'
import { EmployeesService } from '#services/employees_service'
import { SupportPlanCompletionService } from '#services/support_plan_completion_service'
import type User from '#models/user'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { EXPERIENCES_TYPES } from '#shared/constants/experience'
import { MAX_LICENSES_ADVISORS, MAX_LICENSES_CANDIDATES } from '#shared/constants/organisation'
import { NOTE_VISIBILITY } from '#shared/constants/note'
import { USERS_ROLES } from '#shared/types/advisor/roles'
import {
  createAdmin,
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  createInHouseExpert,
  createOrganization,
  createPlatformOrganization,
  createSuperAdmin,
  createUser,
} from '#tests/support/actors'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import { randomUUID } from 'node:crypto'
import { DateTime } from 'luxon'

/** Mot de passe de tous les comptes créés par les scénarios (`UserFactory`). */
export const E2E_PASSWORD = 'password'

/** Compte rendu à Playwright : de quoi se connecter et viser les bonnes URL. */
export interface E2eAccount {
  id: number
  email: string
  name: string
  role: string
  organizationId: number
  password: string
  employeeId?: number
}

/** Adresse longue et insécable : une page qui la laisse déborder s'élargit sur mobile. */
function longEmail() {
  return `alexandrina.vandenbroucke.${randomUUID().slice(0, 12)}@cabinet.example.test`
}

function account(user: User, employeeId?: number): E2eAccount {
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? user.email,
    role: user.role,
    organizationId: user.organizationId,
    password: E2E_PASSWORD,
    ...(employeeId === undefined ? {} : { employeeId }),
  }
}

type Scenario = (params: Record<string, unknown>) => Promise<Record<string, unknown>>

/**
 * Jeux de données nommés, créés à la demande par `POST /__e2e/scenarios/:name`.
 * Chaque appel crée des comptes neufs (e-mails Faker uniques) : les specs
 * tournent en parallèle sans se marcher dessus ni vider la base.
 */
export const SCENARIOS: Record<string, Scenario> = {
  /** Un compte par rôle : candidat B2B (suivi par le conseiller), conseiller, admin, super admin, particulier. */
  async 'one-per-role'() {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const admin = await createAdmin(organization)
    const candidate = await createCandidate({ organization, advisor })
    const superAdmin = await createSuperAdmin()
    const b2c = await createB2cCandidate({ emailVerified: true })
    return {
      organizationId: organization.id,
      candidate: account(candidate.user, candidate.employee.id),
      advisor: account(advisor),
      admin: account(admin),
      superAdmin: account(superAdmin),
      b2c: account(b2c.user, b2c.employee.id),
    }
  },

  /**
   * Conseiller d'un cabinet neuf, sans candidat. `{ disabled: true }` : compte désactivé ;
   * `{ longEmail: true }` : adresse longue et insécable, pour la mise en page sur mobile.
   */
  async 'advisor'(params) {
    const advisor = await createAdvisor()
    if (params.longEmail === true) {
      await advisor.merge({ email: longEmail() }).save()
    }
    if (params.disabled === true) {
      advisor.disabledAt = DateTime.now()
      await advisor.save()
    }
    return { advisor: account(advisor) }
  },

  /**
   * Équipe de la plateforme et un particulier qui a écrit : conversation prise par
   * `expert`, ou tenue par la fiche (`{ followed: true }`). La plateforme est commune à
   * toutes les specs : viser ces comptes par leur e-mail et le candidat par son id.
   */
  async 'platform-chat'(params) {
    const admin = await createAdmin(await createPlatformOrganization())
    const expert = await createInHouseExpert()
    const colleague = await createInHouseExpert()
    const followed = params.followed === true
    const { user, employee } = await createB2cCandidate({
      emailVerified: true,
      ...(followed ? { expert } : {}),
    })
    const conversation = await ChatConversationFactory.apply('active')
      .merge({ employeeId: employee.id, assignedExpertUserId: followed ? null : expert.id })
      .create()
    await ChatMessageFactory.merge({
      conversationId: conversation.id,
      authorUserId: user.id,
      body: 'Bonjour, par où commencer mon projet ?',
    }).create()
    return {
      admin: account(admin),
      expert: account(expert),
      colleague: account(colleague),
      candidate: account(user, employee.id),
      conversationId: conversation.id,
    }
  },

  /**
   * Cabinet à deux conseillers (#230) : un candidat chacun, un troisième sans
   * conseiller, et sur celui de `advisor` une note privée de l'admin, une du
   * conseiller et une partagée. Le candidat de `colleague` a un export PDF.
   */
  async 'advisor-team'() {
    const organization = await createOrganization()
    const named = async (user: User, name: string) => user.merge({ name }).save()
    const admin = await named(await createAdmin(organization), 'Dominique Caron')
    const advisor = await named(await createAdvisor(organization), 'Camille Durand')
    const colleague = await named(await createAdvisor(organization), 'Alex Martin')
    const candidateOf = async (owner: User, name: string) => {
      const { user, employee } = await createCandidate({ organization, advisor: owner })
      await user.merge({ name }).save()
      await employee.merge({ name, currentRole: 'Comptable' }).save()
      return { user, employee }
    }
    const mine = await candidateOf(advisor, 'Claire Moreau')
    const theirs = await candidateOf(colleague, 'Hugo Bernard')
    const orphan = await candidateOf(advisor, 'Inès Laurent')
    await orphan.employee.merge({ advisorId: null }).save()

    const note = (author: User, visibility: 'private' | 'shared', content: string) =>
      NoteFactory.merge({
        organizationId: organization.id,
        employeeId: mine.employee.id,
        authorId: author.id,
        visibility,
        content,
      }).create()
    await note(admin, NOTE_VISIBILITY.PRIVATE, 'Privée admin : point budget à prévoir.')
    await note(advisor, NOTE_VISIBILITY.PRIVATE, 'Privée conseiller : hésite entre deux pistes.')
    await note(advisor, NOTE_VISIBILITY.SHARED, 'Préparez trois exemples concrets.')
    await PdfExportFactory.merge({
      userId: colleague.id,
      organizationId: organization.id,
      employeeId: theirs.employee.id,
      status: PDF_EXPORT_STATUSES.FAILED,
      errorMessage: PDF_EXPORT_FAILED_MESSAGE,
    }).create()

    return {
      admin: account(admin),
      advisor: account(advisor),
      colleague: account(colleague),
      mine: account(mine.user, mine.employee.id),
      theirs: account(theirs.user, theirs.employee.id),
      orphan: account(orphan.user, orphan.employee.id),
    }
  },

  /** Cabinet dont les licences d'équipe sont toutes prises : un administrateur et ses conseillers. */
  async 'cabinet-licences'() {
    const organization = await createOrganization()
    const admin = await createAdmin(organization)
    await admin.merge({ name: 'Dominique Caron' }).save()
    const [advisor] = await Promise.all(
      Array.from({ length: MAX_LICENSES_ADVISORS - 1 }, () => createAdvisor(organization))
    )
    await advisor.merge({ name: 'Camille Durand' }).save()
    return { admin: account(admin), advisor: account(advisor), seats: MAX_LICENSES_ADVISORS }
  },

  /** Demande de contact en attente dans la boîte du super admin. */
  async 'contact-request'() {
    const suffix = randomUUID().slice(0, 8)
    const request = await ContactRequestFactory.merge({
      name: `Camille Martin ${suffix}`,
      email: longEmail(),
      message: 'Bonjour, je souhaite équiper mon cabinet.',
    }).create()
    return {
      superAdmin: account(await createSuperAdmin()),
      name: request.name,
      email: request.email,
    }
  },

  /** Deux cabinets au nom repérable et leurs exercices terminés : 2 pour `busy`, 1 pour `quiet`. */
  async 'exercises-usage'() {
    const prefix = `Cabinet Usage ${randomUUID().slice(0, 8)}`
    const cabinet = async (suffix: string, types: readonly string[]) => {
      const organization = await createOrganization()
      await organization.merge({ name: `${prefix} ${suffix}` }).save()
      const { employee } = await createCandidate({ organization })
      await ExerciseResultFactory.merge(
        types.map((type) => ({ employeeId: employee.id, type: type as never }))
      )
        .apply('analyzed')
        .createMany(types.length)
      return organization.name
    }
    const { VALUES, DISC } = EXERCICE_RESULTS_TYPES
    return {
      superAdmin: account(await createSuperAdmin()),
      busy: await cabinet('Nord', [VALUES, DISC]),
      quiet: await cabinet('Sud', [VALUES]),
    }
  },

  /** Particulier au forfait qui attend un expert (demande `pending`), et un expert éligible. */
  async 'expert-request'() {
    const expert = await createInHouseExpert()
    const { user, employee } = await createB2cCandidate({ paid: true, emailVerified: true })
    await user.merge({ email: longEmail() }).save()
    await employee.merge({ email: user.email }).save()
    await ExpertRequestFactory.merge({
      employeeId: employee.id,
      organizationId: employee.organizationId,
      message: 'Je souhaite préparer un entretien.',
    }).create()
    return {
      superAdmin: account(await createSuperAdmin()),
      expert: account(expert),
      candidate: account(user, employee.id),
    }
  },

  /** Adresse bloquée depuis la boîte des demandes de contact (`{ email }`). */
  async 'blocked-contact'(params) {
    const email = String(params.email ?? '').toLowerCase()
    if (!email) throw new Error('blocked-contact : `email` requis')
    await BlockedContactEmail.create({ email, blockedByUserId: null })
    return { email }
  },

  /**
   * Candidat B2B onboardé (ou non : `{ onboarded: false }`) et son conseiller.
   * `{ withHistory: true }` : une expérience et une formation déjà saisies.
   */
  async 'b2b-candidate'(params) {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const candidate = await createCandidate({
      organization,
      advisor,
      onboarded: params.onboarded !== false,
    })
    if (params.withHistory === true) {
      await ExperienceFactory.merge({
        employeeId: candidate.employee.id,
        title: 'Assistante comptable',
        company: 'Cabinet Durand',
      }).create()
      await EducationFactory.merge({
        employeeId: candidate.employee.id,
        degree: 'BTS Comptabilité',
        school: 'Lycée Jean Moulin',
      }).create()
    }
    return {
      advisor: account(advisor),
      candidate: account(candidate.user, candidate.employee.id),
    }
  },

  /**
   * Candidat B2B au profil rempli de textes longs (nom, adresse, parcours,
   * compétence, document, note partagée) : vérifie la mise en page sur mobile.
   */
  async 'b2b-long-profile'() {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const { user, employee } = await createCandidate({ organization, advisor })
    const name = 'Marie-Antoinette Vandenbroucke-Montgolfière'
    const email = `marie-antoinette.vandenbroucke-montgolfiere.${randomUUID().slice(0, 12)}@example.test`
    await user.merge({ name, email }).save()
    await employee
      .merge({
        name,
        email,
        currentRole: 'Responsable administrative et financière',
        targetRole: 'Directrice du développement international',
        summary:
          'Portfolio : https://example.test/portfolio/realisations-professionnelles-internationales',
      })
      .save()
    await ExperienceFactory.merge({
      employeeId: employee.id,
      title: 'Électromécanicienne-automaticienne de maintenance',
      company: 'Établissements Vandenbroucke',
      type: EXPERIENCES_TYPES.CDI,
      description:
        'Détails : https://example.test/projets/modernisation-des-lignes-de-production-automatisees',
    }).create()
    await EducationFactory.merge({
      employeeId: employee.id,
      degree: 'Licence professionnelle Électrotechnique-automatismes',
      school: 'Institut universitaire de technologie',
      description:
        'Mémoire : https://example.test/memoires/optimisation-energetique-des-sites-industriels',
    }).create()
    const skill = await SkillFactory.merge({
      organizationId: organization.id,
      name: 'Accompagnement interprofessionnel et interculturel',
    }).create()
    await EmployeeSkillFactory.merge({
      employeeId: employee.id,
      skillId: skill.id,
      level: 4,
    }).create()
    await MediaFactory.merge({
      entityId: employee.id,
      organizationId: organization.id,
      originalFilename: 'curriculum-vitae-responsable-administrative-et-financiere-2026.pdf',
      uploadedById: user.id,
    }).create()
    await NoteFactory.merge({
      organizationId: organization.id,
      employeeId: employee.id,
      authorId: advisor.id,
      visibility: NOTE_VISIBILITY.SHARED,
      content: 'À lire : https://example.test/ressources/preparer-son-entretien-professionnel',
    }).create()
    return { advisor: account(advisor), candidate: account(user, employee.id) }
  },

  /**
   * Candidat B2B invité par son conseiller, comme depuis « + Nouveau candidat » :
   * `EmployeesService.create(..., { sendInvite: true })` crée compte et fiche et
   * envoie le lien d'onboarding (boîte mail du harnais). Pas encore onboardé.
   */
  async 'b2b-invited'() {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const employees = await app.container.make(EmployeesService)
    const email = `candidat.${randomUUID().slice(0, 12)}@example.test`
    const employee = await employees.create(
      {
        organizationId: organization.id,
        advisorId: advisor.id,
        name: 'Claire Moreau',
        email,
        currentRole: 'Comptable',
      },
      { sendInvite: true }
    )
    return {
      advisor: account(advisor),
      candidate: { email, name: 'Claire Moreau', employeeId: employee.id },
    }
  },

  /**
   * Cabinet sans licence libre, ni conseiller ni candidat (#214) ; `candidate` y a
   * été invité puis archivé avant la fin de son onboarding.
   */
  async 'cabinet-full'() {
    const organization = await createOrganization()
    await createAdmin(organization)
    for (let i = 1; i < MAX_LICENSES_ADVISORS; i++) await createAdvisor(organization)
    await EmployeeFactory.merge({
      organizationId: organization.id,
      status: EMPLOYEES_STATUS.ACTIVE,
    }).createMany(MAX_LICENSES_CANDIDATES)
    const { user, employee } = await createCandidate({ organization, onboarded: false })
    await employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
    return {
      organizationName: organization.name,
      candidate: account(user, employee.id),
      superAdmin: account(await createSuperAdmin()),
    }
  },

  /**
   * Candidat B2B dont le plan porte deux rendez-vous ouverts, sans exercice :
   * le RDV 1 a eu lieu avant-hier, le RDV 2 est dans dix jours (#237).
   */
  async 'b2b-appointments'() {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const candidate = await createCandidate({ organization, advisor })
    const morning = DateTime.now()
      .setZone('Europe/Paris')
      .set({ hour: 10, minute: 0, second: 0, millisecond: 0 })
    const common = {
      employeeId: candidate.employee.id,
      advisorId: advisor.id,
      title: null,
      isLocked: false,
    }
    await SupportPlanStepFactory.merge([
      {
        ...common,
        sortOrder: 0,
        scheduledAt: morning.minus({ days: 2 }),
        instructions: 'Premier échange sur votre parcours.',
        locationOrLink: 'Salle 3',
      },
      {
        ...common,
        sortOrder: 1,
        scheduledAt: morning.plus({ days: 10 }),
        instructions: 'Préparez deux pistes de métier.',
        locationOrLink: 'https://meet.example.test/rdv',
      },
    ]).createMany(2)
    return { advisor: account(advisor), candidate: account(candidate.user, candidate.employee.id) }
  },

  /**
   * Candidat B2B onboardé avec un plan d'accompagnement : une étape ouverte
   * portant `unlocked` (types d'exercice) et, si `locked` est fourni, une étape
   * verrouillée portant ces exercices-là. `completed` (`{ type: données }`) :
   * résultats déjà terminés et analysés (#217).
   */
  async 'b2b-with-plan'(params) {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const candidate = await createCandidate({ organization, advisor })
    const addStep = async (title: string, types: unknown, isLocked: boolean, sortOrder: number) => {
      const exerciseTypes = Array.isArray(types) ? types.map(String) : []
      if (exerciseTypes.length === 0) return
      const step = await SupportPlanStepFactory.merge({
        employeeId: candidate.employee.id,
        advisorId: advisor.id,
        title,
        isLocked,
        sortOrder,
      }).create()
      await SupportPlanStepExerciseFactory.merge(
        exerciseTypes.map((exerciseType, index) => ({
          supportPlanStepId: step.id,
          exerciseType: exerciseType as never,
          sortOrder: index,
        }))
      ).createMany(exerciseTypes.length)
    }
    await addStep('Bilan de départ', params.unlocked, false, 0)
    await addStep('Projet professionnel', params.locked, true, 1)
    const completed = Object.entries(
      (params.completed ?? {}) as Record<string, Record<string, unknown>>
    )
    if (completed.length > 0) {
      await ExerciseResultFactory.merge(
        completed.map(([type, data]) => ({
          employeeId: candidate.employee.id,
          type: type as never,
          data,
        }))
      )
        .apply('analyzed')
        .createMany(completed.length)
      // Comme l'application : un exercice terminé recalcule ses étapes (#219).
      const completion = new SupportPlanCompletionService()
      await db.transaction(async (trx) => {
        for (const [type] of completed) {
          await completion.recomputeForExercise(candidate.employee.id, type as never, trx)
        }
      })
    }
    return {
      advisor: account(advisor),
      candidate: account(candidate.user, candidate.employee.id),
    }
  },

  /**
   * Candidat B2B dont la synthèse est partagée (`{ shared: false }` : brouillon).
   * Les notes internes du conseiller ne doivent jamais apparaître côté candidat.
   */
  async 'b2b-synthesis'(params) {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const candidate = await createCandidate({ organization, advisor })
    const shared = params.shared !== false
    await EmployeeSynthesisFactory.merge({
      organizationId: organization.id,
      employeeId: candidate.employee.id,
      shareStatus: shared
        ? EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED
        : EMPLOYEE_SYNTHESIS_SHARE_STATUSES.DRAFT,
      sharedAt: shared ? DateTime.now() : null,
      sharedByUserId: shared ? advisor.id : null,
      expertCommentsShared: shared ? 'Très beau parcours, cap sur le contrôle de gestion.' : null,
      expertNotesInternal: 'NOTE-INTERNE-CONFIDENTIELLE',
      executiveSummaryOverride: shared ? 'Profil rigoureux, orienté résultats.' : null,
    }).create()
    return {
      advisor: account(advisor),
      candidate: account(candidate.user, candidate.employee.id),
    }
  },

  /**
   * Conseiller qui suit `count` candidats (25 par page de liste) : « Candidat
   * E2E 01 »… plus une candidate au nom repérable, « Zoé Lambert », pour la
   * recherche. Fiches sans compte (« En attente » d'accompagnement), actives.
   */
  async 'advisor-with-candidates'(params) {
    const count = Math.max(0, Number(params.count ?? 3))
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const tag = randomUUID().slice(0, 8)
    const rows = Array.from({ length: count }, (_, index) => {
      const isZoe = index === 0
      return {
        organizationId: organization.id,
        advisorId: advisor.id,
        userId: null,
        name: isZoe ? 'Zoé Lambert' : `Candidat E2E ${String(index + 1).padStart(2, '0')}`,
        email: isZoe ? `zoe.${tag}@example.test` : `candidat${index + 1}.${tag}@example.test`,
        status: EMPLOYEES_STATUS.ACTIVE,
        onboarded: true,
      }
    })
    if (count > 0) await EmployeeFactory.merge(rows).createMany(count)
    return { advisor: account(advisor), zoeEmail: `zoe.${tag}@example.test` }
  },

  /**
   * Candidat onboardé avec des résultats d'exercices complétés : Valeurs
   * (analysées) et Personnalité (analyse IA en échec, relançable). Son plan ouvre
   * ces deux exercices : après une réinitialisation, il peut les refaire.
   */
  async 'advisor-candidate-results'() {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const candidate = await createCandidate({ organization, advisor })
    await ExerciseResultFactory.merge({
      employeeId: candidate.employee.id,
      type: EXERCICE_RESULTS_TYPES.VALUES,
      data: {
        selectedValues: ["L'autonomie", 'La bienveillance', 'La réalisation'],
        peopleExercise: [{ name: 'Simone Veil', values: 'Courage et justice' }],
      },
    })
      .apply('analyzed')
      .create()
    await ExerciseResultFactory.merge({
      employeeId: candidate.employee.id,
      type: EXERCICE_RESULTS_TYPES.PERSONALITY,
      data: {
        openness: 8,
        conscientiousness: 7,
        extraversion: 4,
        agreeableness: 6,
        neuroticism: 3,
      },
    })
      .apply('analysisFailed')
      .create()
    const step = await SupportPlanStepFactory.merge({
      employeeId: candidate.employee.id,
      advisorId: advisor.id,
      title: 'Bilan de départ',
      isLocked: false,
    }).create()
    await SupportPlanStepExerciseFactory.merge([
      { supportPlanStepId: step.id, exerciseType: EXERCICE_RESULTS_TYPES.VALUES, sortOrder: 0 },
      {
        supportPlanStepId: step.id,
        exerciseType: EXERCICE_RESULTS_TYPES.PERSONALITY,
        sortOrder: 1,
      },
    ]).createMany(2)
    return { advisor: account(advisor), candidate: account(candidate.user, candidate.employee.id) }
  },

  /** Synthèse partagée dont le dernier export PDF a échoué (relançable / supprimable). */
  async 'advisor-failed-pdf'() {
    const organization = await createOrganization()
    const advisor = await createAdvisor(organization)
    const candidate = await createCandidate({ organization, advisor })
    await EmployeeSynthesisFactory.merge({
      organizationId: organization.id,
      employeeId: candidate.employee.id,
      shareStatus: EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED,
      sharedAt: DateTime.now(),
      sharedByUserId: advisor.id,
      expertNotesInternal: 'NOTE-INTERNE-CONFIDENTIELLE',
    }).create()
    await PdfExportFactory.merge({
      userId: advisor.id,
      organizationId: organization.id,
      employeeId: candidate.employee.id,
      advisorUserId: advisor.id,
      status: PDF_EXPORT_STATUSES.FAILED,
      errorMessage: PDF_EXPORT_FAILED_MESSAGE,
      startedAt: DateTime.now().minus({ minutes: 2 }),
      finishedAt: DateTime.now().minus({ minutes: 1 }),
    }).create()
    return { advisor: account(advisor), candidate: account(candidate.user, candidate.employee.id) }
  },

  /**
   * Particulier B2C (`paid`, `emailVerified` en option) et un expert interne. `{ archived: true }` :
   * fiche archivée ; `{ completed: true }` : un exercice du forfait déjà terminé et analysé.
   */
  async 'b2c-candidate'(params) {
    const expert = await createInHouseExpert()
    const candidate = await createB2cCandidate({
      paid: params.paid === true,
      emailVerified: params.emailVerified !== false,
    })
    if (params.archived === true) {
      await candidate.employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
    }
    if (params.completed === true) {
      await ExerciseResultFactory.merge({
        employeeId: candidate.employee.id,
        type: EXERCICE_RESULTS_TYPES.PERSONALITY,
        data: {
          openness: 8,
          conscientiousness: 7,
          extraversion: 4,
          agreeableness: 6,
          neuroticism: 3,
        },
        qualitativeAnalysis: 'ANALYSE-RESERVEE-AU-FORFAIT',
      })
        .apply('analyzed')
        .create()
    }
    return {
      expert: account(expert),
      candidate: account(candidate.user, candidate.employee.id),
    }
  },

  /**
   * Particulier (`paid` en option) suivi par un expert de la plateforme (rôle
   * `expert`, #218). `withPlan` : un RDV ouvert (un exercice offert, un du
   * forfait) et un RDV verrouillé, tous deux datés ; sinon aucun plan.
   */
  async 'b2c-with-expert'(params) {
    const expert = await createUser(USERS_ROLES.EXPERT, await createPlatformOrganization())
    const { user, employee } = await createB2cCandidate({
      expert,
      paid: params.paid === true,
      emailVerified: true,
    })
    if (params.withPlan === true) {
      const followed = { employeeId: employee.id, advisorId: expert.id, title: null }
      const [opened] = await SupportPlanStepFactory.merge([
        {
          ...followed,
          isLocked: false,
          sortOrder: 0,
          scheduledAt: DateTime.fromISO('2030-01-15T10:00', { zone: 'Europe/Paris' }),
          instructions: 'Faites le point sur vos motivations avant notre échange.',
          locationOrLink: 'https://meet.example.test/rdv',
        },
        {
          ...followed,
          isLocked: true,
          sortOrder: 1,
          scheduledAt: DateTime.fromISO('2030-01-29T14:30', { zone: 'Europe/Paris' }),
          instructions: 'Nous construirons votre plan d’action.',
          locationOrLink: 'Visio',
        },
      ]).createMany(2)
      const proposed = [EXERCICE_RESULTS_TYPES.MOTIVATION, EXERCICE_RESULTS_TYPES.DISC]
      await SupportPlanStepExerciseFactory.merge(
        proposed.map((exerciseType, sortOrder) => ({
          supportPlanStepId: opened.id,
          exerciseType,
          sortOrder,
        }))
      ).createMany(proposed.length)
    }
    return { expert: account(expert), candidate: account(user, employee.id) }
  },

  /**
   * Particulier au forfait réglé, suivi par un expert qui a rédigé sa synthèse
   * (partagée, ou brouillon : `{ shared: false }`).
   */
  async 'b2c-synthesis'(params) {
    const expert = await createInHouseExpert()
    const { user, employee } = await createB2cCandidate({ paid: true, expert })
    const shared = params.shared !== false
    await EmployeeSynthesisFactory.merge({
      organizationId: employee.organizationId,
      employeeId: employee.id,
      shareStatus: shared
        ? EMPLOYEE_SYNTHESIS_SHARE_STATUSES.SHARED
        : EMPLOYEE_SYNTHESIS_SHARE_STATUSES.DRAFT,
      sharedAt: shared ? DateTime.now() : null,
      sharedByUserId: shared ? expert.id : null,
      expertCommentsShared: 'Très beau parcours, cap sur le contrôle de gestion.',
      executiveSummaryOverride: 'Profil rigoureux, orienté résultats.',
    }).create()
    return { expert: account(expert), candidate: account(user, employee.id) }
  },

  /**
   * Trois cabinets au nom commun (`prefix`, à chercher dans la liste) : un avec
   * administrateur, un dont l'administrateur est désactivé et le plus ancien compte
   * un candidat (#229), un vide (seul supprimable).
   */
  async 'super-admin-organizations'() {
    const prefix = `Cabinet Fictif ${randomUUID().slice(0, 8)}`
    const named = async (suffix: string) => {
      const organization = await createOrganization()
      return organization.merge({ name: `${prefix} ${suffix}` }).save()
    }

    const withAdmin = await named('Avec admin')
    await createCandidate({ organization: withAdmin })
    const admin = await createAdmin(withAdmin)
    await admin.merge({ name: 'Dominique Caron' }).save()

    const withoutAdmin = await named('Sans admin')
    const { user: candidate } = await createCandidate({ organization: withoutAdmin })
    await candidate.merge({ name: 'Alex Martin' }).save()
    const former = await createAdmin(withoutAdmin)
    await former.merge({ name: 'Camille Durand', disabledAt: DateTime.now() }).save()

    const empty = await named('Vide')
    return {
      superAdmin: account(await createSuperAdmin()),
      admin: account(admin),
      candidate: account(candidate),
      prefix,
      withAdmin: withAdmin.name,
      withoutAdmin: withoutAdmin.name,
      empty: empty.name,
    }
  },

  async 'super-admin'() {
    return { superAdmin: account(await createSuperAdmin()) }
  },
}

export const SCENARIO_NAMES = Object.keys(SCENARIOS)

/** Rôles acceptés par la connexion rapide, pour un message d'erreur lisible. */
export const KNOWN_ROLES = Object.values(USERS_ROLES)
