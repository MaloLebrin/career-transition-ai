import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import CandidateExport from '#commands/candidate_export'
import CandidatePurge from '#commands/candidate_purge'
import ProcessPendingFileDeletionsJob from '#jobs/process_pending_file_deletions_job'
import { CandidatePaymentFactory } from '#database/factories/candidate_payment_factory'
import { ChatConversationFactory } from '#database/factories/chat_conversation_factory'
import { ChatMessageFactory } from '#database/factories/chat_message_factory'
import { ExerciseResultFactory } from '#database/factories/exercise_result_factory'
import { EmployeeSynthesisFactory } from '#database/factories/employee_synthesis_factory'
import { ExpertRequestFactory } from '#database/factories/expert_request_factory'
import { ExperienceFactory } from '#database/factories/experience_factory'
import { MediaFactory } from '#database/factories/media_factory'
import { NoteFactory } from '#database/factories/note_factory'
import { NotificationFactory } from '#database/factories/notification_factory'
import { PdfExportFactory } from '#database/factories/pdf_export_factory'
import ChatConversation from '#models/chat_conversation'
import ChatMessage from '#models/chat_message'
import Employee from '#models/employee'
import ExerciseResult from '#models/exercise_result'
import Experience from '#models/experience'
import CandidatePayment from '#models/candidate_payment'
import ExpertRequest from '#models/expert_request'
import Media from '#models/media'
import Notification from '#models/notification'
import PdfExport from '#models/pdf_export'
import PendingFileDeletion from '#models/pending_file_deletion'
import Note from '#models/note'
import { NotesService } from '#services/notes_service'
import User from '#models/user'
import { CloudinaryService } from '#services/cloudinary_service'
import { pdfExportKey, storePdf } from '#services/pdf_storage_service'
import {
  DEFAULT_EXPORT_OPTIONS,
  CANDIDATE_DATA_FILENAME,
  buildCandidateExportArchive,
  candidateDataSnapshot,
  loadCandidateForExport,
  previewCandidatePurge,
  purgeCandidate,
} from '#services/candidate_data_service'
import {
  createAdvisor,
  createB2cCandidate,
  createCandidate,
  type CandidateActor,
} from '#tests/support/actors'
import ace from '@adonisjs/core/services/ace'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import {
  type FakeCloudinary,
  restoreCloudinary,
  swapFakeCloudinary,
} from '#tests/support/fake_cloudinary'
import { NOTE_VISIBILITY } from '#shared/constants/note'
import { test } from '@japa/runner'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { DateTime } from 'luxon'

const TMP_DIR = app.tmpPath('tests-rgpd')

/** Candidat avec un peu de tout : exercice, expérience, PDF et document stockés, notification. */
async function seedCandidate(): Promise<
  CandidateActor & { pdfKey: string; documentKey: string; advisor: User }
> {
  const advisor = await createAdvisor()
  const actor = await createCandidate({ advisor })
  const { employee } = actor

  await ExerciseResultFactory.merge({ employeeId: employee.id }).create()
  await ExperienceFactory.merge({ employeeId: employee.id }).create()

  const pdfExport = await PdfExportFactory.merge({
    userId: advisor.id,
    organizationId: employee.organizationId,
    employeeId: employee.id,
  }).create()
  const pdfKey = pdfExportKey(employee.organizationId, pdfExport.id)
  await storePdf(pdfKey, new TextEncoder().encode('%PDF-1.4 test'))
  pdfExport.filePath = pdfKey
  await pdfExport.save()

  await NotificationFactory.merge({
    userId: advisor.id,
    title: `Analyse IA disponible : ${employee.name}`,
    meta: { employeeId: employee.id },
  }).create()

  // Document déposé (issue #50), présent dans le stockage (fake Cloudinary).
  const documentKey = `career-transition/dev/organizations/${employee.organizationId}/employees/${employee.id}/documents/doc_${employee.id}.pdf`
  const cloudinary = await app.container.make(CloudinaryService)
  await cloudinary.uploadBuffer(new TextEncoder().encode('%PDF-1.4 diplome'), {
    publicId: documentKey,
    resourceType: 'raw',
    deliveryType: 'authenticated',
  })
  await MediaFactory.merge({
    entityId: employee.id,
    organizationId: employee.organizationId,
    cloudinaryPublicId: documentKey,
    originalFilename: 'Diplôme 2020.pdf',
    uploadedById: actor.user.id,
  }).create()

  return { ...actor, pdfKey, documentKey, advisor }
}

/** Conversation de chat avec un message du candidat et la réponse d'un expert. */
async function seedChat(employee: Employee, candidateUserId: number, expertUserId: number) {
  const conversation = await ChatConversationFactory.merge({ employeeId: employee.id })
    .apply('active')
    .create()
  await ChatMessageFactory.merge({
    conversationId: conversation.id,
    authorUserId: candidateUserId,
    body: 'Bonjour, puis-je être accompagné ?',
  }).create()
  await ChatMessageFactory.merge({
    conversationId: conversation.id,
    authorUserId: expertUserId,
    body: 'Bien sûr, parlons-en.',
  })
    .apply('fromExpert')
    .create()
  return conversation
}

test.group('candidate_data_service | purge', (group) => {
  let cloud: FakeCloudinary
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    cloud = swapFakeCloudinary()
    return () => restoreCloudinary()
  })

  test('supprime la fiche, les données liées, le compte, le PDF et les documents stockés', async ({
    assert,
  }) => {
    const { employee, user, pdfKey, documentKey, advisor } = await seedCandidate()
    const other = await seedCandidate()

    const summary = await purgeCandidate(employee.id)

    assert.include(summary!, {
      employeeId: employee.id,
      exerciseResults: 1,
      experiences: 1,
      pdfExports: 1,
      notifications: 1,
      documents: 1,
      filesDeleted: 2,
      userDeleted: true,
    })
    assert.isNull(await Employee.find(employee.id))
    assert.isNull(await User.find(user.id))
    assert.lengthOf(await ExerciseResult.query().where('employeeId', employee.id), 0)
    assert.lengthOf(await Experience.query().where('employeeId', employee.id), 0)
    assert.lengthOf(await PdfExport.query().where('employeeId', employee.id), 0)
    assert.lengthOf(await Notification.query().where('userId', advisor.id), 0)
    assert.isFalse(cloud.has(pdfKey))
    assert.isFalse(cloud.has(documentKey))
    assert.lengthOf(await Media.query().where('entityId', employee.id), 0)

    // Le conseiller et l'autre candidat ne sont pas touchés.
    assert.isNotNull(await User.find(advisor.id))
    assert.isNotNull(await Employee.find(other.employee.id))
    assert.isNotNull(await User.find(other.user.id))
    assert.lengthOf(await ExerciseResult.query().where('employeeId', other.employee.id), 1)
    assert.lengthOf(await Notification.query().where('userId', other.advisor.id), 1)
    assert.isTrue(cloud.has(other.pdfKey))
    assert.isTrue(cloud.has(other.documentKey))
    assert.lengthOf(await Media.query().where('entityId', other.employee.id), 1)
  })

  test('stockage indisponible : la base est purgée, les fichiers restent comptés à part', async ({
    assert,
  }) => {
    const { employee } = await seedCandidate()
    cloud.destroy = async () => {
      throw new Error('cloudinary down')
    }

    const summary = await purgeCandidate(employee.id)

    assert.equal(summary!.filesDeleted, 0)
    assert.isNull(await Employee.find(employee.id))
    assert.lengthOf(await Media.query().where('entityId', employee.id), 0)
  })

  test('#195 : `confirm` refusé → rien n’est touché ; accepté → effacé ; rejoué → null', async ({
    assert,
  }) => {
    const { employee, user, pdfKey, documentKey } = await seedCandidate()

    assert.isNull(await purgeCandidate(employee.id, { confirm: async () => false }))
    assert.isNotNull(await Employee.find(employee.id))
    assert.isNotNull(await User.find(user.id))
    assert.isTrue(cloud.has(pdfKey))
    assert.isTrue(cloud.has(documentKey))
    assert.lengthOf(await PendingFileDeletion.all(), 0)

    assert.isNotNull(await purgeCandidate(employee.id, { confirm: async () => true }))
    assert.isNull(await User.find(user.id))
    assert.isNull(await purgeCandidate(employee.id, { confirm: async () => true }))
  })

  test('#175 : un PDF dont la suppression échoue est inscrit dans l’outbox, puis retiré par le job', async ({
    assert,
  }) => {
    const { employee, pdfKey, documentKey } = await seedCandidate()
    cloud.failingDestroys.add(pdfKey)

    const summary = await purgeCandidate(employee.id)

    // La ligne `pdf_exports` est partie en cascade : seule l'outbox garde la trace du fichier.
    assert.equal(summary!.filesDeleted, 1)
    assert.lengthOf(await PdfExport.query().where('employeeId', employee.id), 0)
    assert.isTrue(cloud.has(pdfKey))
    assert.isFalse(cloud.has(documentKey))
    const pending = await PendingFileDeletion.all()
    assert.deepEqual(
      pending.map((row) => row.publicId),
      [pdfKey]
    )
    assert.equal(pending[0].attempts, 1)

    cloud.failingDestroys.clear()
    await ProcessPendingFileDeletionsJob.dispatch({}).run()

    assert.isFalse(cloud.has(pdfKey))
    assert.lengthOf(await PendingFileDeletion.all(), 0)
  })

  test('#175 : un document dont la suppression échoue reste aussi dans l’outbox', async ({
    assert,
  }) => {
    const { employee, documentKey } = await seedCandidate()
    cloud.failingDestroys.add(documentKey)

    await purgeCandidate(employee.id)

    const pending = await PendingFileDeletion.all()
    assert.deepEqual(
      pending.map((row) => row.publicId),
      [documentKey]
    )
  })

  test('#175 : si la base échoue, aucun fichier n’est supprimé ni inscrit', async ({ assert }) => {
    const { employee, pdfKey, documentKey, user } = await seedCandidate()
    // Fait échouer la transaction après l'inscription dans l'outbox.
    const originalDelete = User.prototype.delete
    User.prototype.delete = async function () {
      throw new Error('db down')
    }

    try {
      await assert.rejects(() => purgeCandidate(employee.id), 'db down')
    } finally {
      User.prototype.delete = originalDelete
    }

    assert.isNotNull(await Employee.find(employee.id))
    assert.isNotNull(await User.find(user.id))
    assert.isTrue(cloud.has(pdfKey))
    assert.isTrue(cloud.has(documentKey))
    assert.lengthOf(await PendingFileDeletion.all(), 0)
  })

  test('#175 : une clé hors exports n’est jamais supprimée ; un export en cours garde sa clé attendue', async ({
    assert,
  }) => {
    const { employee, advisor } = await seedCandidate()
    const legacy = await PdfExportFactory.merge({
      userId: advisor.id,
      organizationId: employee.organizationId,
      employeeId: employee.id,
      filePath: 'exports/ancien.pdf',
    }).create()
    const inFlight = await PdfExportFactory.merge({
      userId: advisor.id,
      organizationId: employee.organizationId,
      employeeId: employee.id,
      filePath: null,
    }).create()
    const legacyKey = pdfExportKey(employee.organizationId, legacy.id)
    const inFlightKey = pdfExportKey(employee.organizationId, inFlight.id)

    const summary = await purgeCandidate(employee.id)

    assert.equal(summary!.pdfExports, 3)
    assert.equal(summary!.filesDeleted, 2)
    assert.notInclude(
      cloud.destroyed.map((a) => a.publicId),
      'exports/ancien.pdf'
    )
    // Clés attendues (fichier absent pour l'instant) gardées pendant le délai de grâce.
    const pending = await PendingFileDeletion.query().orderBy('publicId')
    assert.sameMembers(
      pending.map((row) => row.publicId),
      [legacyKey, inFlightKey]
    )

    // Le job d'export en vol téléverse son PDF après la purge : le passage suivant le supprime.
    await storePdf(inFlightKey, new TextEncoder().encode('%PDF-1.4 tardif'))
    await ProcessPendingFileDeletionsJob.dispatch({}).run()
    assert.isFalse(cloud.has(inFlightKey))
  })

  test('#175 : notes supprimées par le conseiller absentes de la base, les autres purgées avec la fiche', async ({
    assert,
  }) => {
    const { employee, advisor } = await seedCandidate()
    const deleted = await NoteFactory.merge({
      organizationId: employee.organizationId,
      employeeId: employee.id,
      authorId: advisor.id,
      visibility: NOTE_VISIBILITY.SHARED,
      content: 'Note effacée',
    }).create()
    await NoteFactory.merge({
      organizationId: employee.organizationId,
      employeeId: employee.id,
      authorId: advisor.id,
      visibility: NOTE_VISIBILITY.SHARED,
      content: 'Note conservée',
    }).create()

    await new NotesService().delete(deleted)
    const loaded = await loadCandidateForExport(employee.id)
    const snapshot = candidateDataSnapshot(loaded!)

    // Suppression réelle : rien de caché en base hors de l'export.
    assert.deepEqual(
      snapshot.notes.map((n) => n.content),
      ['Note conservée']
    )
    assert.lengthOf(await Note.query().where('employeeId', employee.id), 1)

    const summary = await purgeCandidate(employee.id)
    assert.equal(summary!.notes, 1)
    assert.lengthOf(await Note.query().where('employeeId', employee.id), 0)
  })

  test('particulier (#106) : demandes d’accompagnement supprimées, paiements conservés anonymisés', async ({
    assert,
  }) => {
    const { employee, user } = await createB2cCandidate({ paid: true })
    await ExpertRequestFactory.merge({
      employeeId: employee.id,
      organizationId: employee.organizationId,
    }).create()
    const [payment] = await CandidatePayment.query().where('employeeId', employee.id)

    const preview = await previewCandidatePurge(employee.id)
    assert.include(preview!, { expertRequests: 1, paymentsAnonymized: 1, userDeleted: true })

    const summary = await purgeCandidate(employee.id)

    assert.include(summary!, { expertRequests: 1, paymentsAnonymized: 1 })
    assert.isNull(await Employee.find(employee.id))
    assert.isNull(await User.find(user.id))
    assert.lengthOf(await ExpertRequest.query().where('employeeId', employee.id), 0)
    const kept = await CandidatePayment.findOrFail(payment.id)
    assert.isNull(kept.employeeId)
    assert.isNull(kept.userId)
    assert.equal(kept.status, 'paid')
    assert.equal(kept.amountCents, payment.amountCents)
    assert.notInclude(JSON.stringify(kept.serialize()), employee.email)
    assert.notInclude(JSON.stringify(kept.serialize()), employee.name)
  })

  test('chat : la conversation et ses messages partent avec la fiche', async ({ assert }) => {
    const { employee, user, advisor } = await seedCandidate()
    const other = await seedCandidate()
    const conversation = await seedChat(employee, user.id, advisor.id)
    const otherConversation = await seedChat(other.employee, other.user.id, other.advisor.id)

    await purgeCandidate(employee.id)

    assert.isNull(await ChatConversation.find(conversation.id))
    assert.lengthOf(await ChatMessage.query().where('conversationId', conversation.id), 0)
    assert.isNotNull(await ChatConversation.find(otherConversation.id))
    assert.lengthOf(await ChatMessage.query().where('conversationId', otherConversation.id), 2)
    assert.isNotNull(await User.find(advisor.id))
  })

  test("ne supprime jamais un compte qui n'a pas le rôle candidat", async ({ assert }) => {
    const advisor = await createAdvisor()
    const { employee } = await createCandidate()
    employee.userId = advisor.id
    await employee.save()

    const summary = await purgeCandidate(employee.id)

    assert.isFalse(summary!.userDeleted)
    assert.isNull(await Employee.find(employee.id))
    assert.isNotNull(await User.find(advisor.id))
  })

  test("l'aperçu ne supprime rien", async ({ assert }) => {
    const { employee, pdfKey } = await seedCandidate()

    const preview = await previewCandidatePurge(employee.id)

    assert.equal(preview!.exerciseResults, 1)
    assert.equal(preview!.documents, 1)
    assert.equal(preview!.filesDeleted, 2)
    assert.isNotNull(await Employee.find(employee.id))
    assert.isTrue(cloud.has(pdfKey))
  })

  test('renvoie null pour un candidat introuvable', async ({ assert }) => {
    assert.isNull(await purgeCandidate(999_999_999))
    assert.isNull(await previewCandidatePurge(999_999_999))
  })
})

test.group('candidate_data_service | export', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })
  group.teardown(() => rm(TMP_DIR, { recursive: true, force: true }))

  test('restitue profil, compte et exercices, sans mot de passe', async ({ assert }) => {
    const { employee, user } = await seedCandidate()

    const loaded = await loadCandidateForExport(employee.id)
    const snapshot = candidateDataSnapshot(loaded!)
    const json = JSON.stringify(snapshot)

    assert.equal(snapshot.candidate.email, employee.email)
    assert.equal(snapshot.account?.email, user.email)
    assert.lengthOf(snapshot.exerciseResults, 1)
    assert.lengthOf(snapshot.experiences, 1)
    assert.deepEqual(snapshot.payments, [])
    assert.notInclude(json, 'password')
    assert.notInclude(json, user.password)
  })

  test('l’export contient la nouvelle tentative non validée d’un exercice (#217)', async ({
    assert,
  }) => {
    const { employee } = await createCandidate()
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      data: { openness: 8 },
      attemptData: { openness: 3 },
    })
      .apply('attempted')
      .create()

    const { exerciseResults } = candidateDataSnapshot((await loadCandidateForExport(employee.id))!)
    assert.deepEqual(exerciseResults[0].data, { openness: 8 })
    assert.deepEqual(exerciseResults[0].attemptData, { openness: 3 })
    assert.isString(exerciseResults[0].attemptUpdatedAt)
  })

  test('l’export contient le plan d’action du ciblage (#236)', async ({ assert }) => {
    const { employee } = await createCandidate()
    const targets = [
      { id: 't1', name: 'AFPA', actions: [{ id: 'a1', label: 'Appeler', done: true }] },
    ]
    await ExerciseResultFactory.merge({
      employeeId: employee.id,
      data: { targets } as any,
    }).create()

    const { exerciseResults } = candidateDataSnapshot((await loadCandidateForExport(employee.id))!)
    assert.deepEqual(exerciseResults[0].data, { targets } as any)
  })

  test('l’export d’un particulier liste ses paiements du forfait (#94)', async ({ assert }) => {
    const { employee } = await createB2cCandidate({ paid: true })

    const loaded = await loadCandidateForExport(employee.id)
    const snapshot = candidateDataSnapshot(loaded!)

    assert.lengthOf(snapshot.payments, 1)
    assert.equal(snapshot.payments[0].status, 'paid')
    assert.equal(snapshot.payments[0].provider, 'stripe')
    assert.isNotNull(snapshot.payments[0].paidAt)
    assert.match(snapshot.payments[0].stripeCheckoutSessionId ?? '', /^cs_test_/)
    // Motif de révocation et renonciation au droit de rétractation exportés (#109).
    assert.property(snapshot.payments[0], 'revokeReason')
    assert.property(snapshot.payments[0], 'withdrawalWaivedAt')
    assert.isNotNull(snapshot.payments[0].withdrawalWaivedAt)
    // Code promo Stripe (#139) : remise, libellé et id exportés.
    assert.equal(snapshot.payments[0].discountCents, 0)
    assert.isNull(snapshot.payments[0].promoCode)
    assert.isNull(snapshot.payments[0].stripePromotionCodeId)
  })

  test('l’export d’un particulier porte la remise et le code promo du forfait (#139)', async ({
    assert,
  }) => {
    const { employee } = await createB2cCandidate()
    await CandidatePaymentFactory.merge({
      employeeId: employee.id,
      userId: employee.userId,
      organizationId: employee.organizationId,
    })
      .apply('discounted')
      .create()

    const loaded = await loadCandidateForExport(employee.id)
    const snapshot = candidateDataSnapshot(loaded!)

    assert.lengthOf(snapshot.payments, 1)
    assert.equal(snapshot.payments[0].amountCents, 3920)
    assert.equal(snapshot.payments[0].discountCents, 980)
    assert.equal(snapshot.payments[0].promoCode, 'BIENVENUE20')
    assert.match(snapshot.payments[0].stripePromotionCodeId ?? '', /^promo_test_/)
  })

  test('l’export couvre type de compte, CGU, e-mail vérifié, effacement, synthèses et notifications', async ({
    assert,
  }) => {
    const { employee, user } = await createB2cCandidate({ emailVerified: true })
    user.termsVersion = '2026-10-01'
    await user.save()
    employee.erasureRequestedAt = DateTime.now()
    await employee.save()
    await EmployeeSynthesisFactory.merge({
      organizationId: employee.organizationId,
      employeeId: employee.id,
      expertNotesInternal: 'Note interne expert',
      expertCommentsShared: 'Commentaire partagé',
    }).create()
    await NotificationFactory.merge({ userId: user.id, title: 'Résultats débloqués' }).create()
    const loaded = await loadCandidateForExport(employee.id)

    const snapshot = candidateDataSnapshot(loaded!)
    assert.equal(snapshot.candidate.accountType, 'b2c')
    assert.isNotNull(snapshot.candidate.erasureRequestedAt)
    assert.equal(snapshot.account?.termsVersion, '2026-10-01')
    assert.isNotNull(snapshot.account?.emailVerifiedAt)
    assert.lengthOf(snapshot.syntheses, 1)
    assert.equal(snapshot.syntheses[0].expertCommentsShared, 'Commentaire partagé')
    assert.equal(snapshot.syntheses[0].expertNotesInternal, 'Note interne expert')
    assert.deepEqual(
      snapshot.notifications.map((n) => n.title),
      ['Résultats débloqués']
    )

    // Notes internes de l'expert : même politique que les notes privées (#97).
    const withheld = candidateDataSnapshot(loaded!, [], { includePrivateNotes: false })
    assert.isNull(withheld.syntheses[0].expertNotesInternal)
    assert.equal(withheld.syntheses[0].expertCommentsShared, 'Commentaire partagé')
  })

  test('notes (#97) : les partagées dans `notes`, les privées à part, exclues sur demande', async ({
    assert,
  }) => {
    const { employee, advisor } = await seedCandidate()
    await NoteFactory.merge({
      organizationId: employee.organizationId,
      employeeId: employee.id,
      authorId: advisor.id,
      visibility: NOTE_VISIBILITY.SHARED,
      content: 'Note partagée avec le candidat',
    }).create()
    await NoteFactory.merge({
      organizationId: employee.organizationId,
      employeeId: employee.id,
      authorId: advisor.id,
      visibility: NOTE_VISIBILITY.PRIVATE,
      content: 'Appréciation interne du conseiller',
    }).create()
    const loaded = await loadCandidateForExport(employee.id)

    const included = candidateDataSnapshot(loaded!, [], { includePrivateNotes: true })
    assert.deepEqual(
      included.notes.map((n) => n.content),
      ['Note partagée avec le candidat']
    )
    assert.deepEqual(
      included.advisorPrivateNotes?.map((n) => n.content),
      ['Appréciation interne du conseiller']
    )
    assert.equal(included.advisorPrivateNotesWithheld, 0)

    const excluded = candidateDataSnapshot(loaded!, [], { includePrivateNotes: false })
    assert.deepEqual(
      excluded.notes.map((n) => n.content),
      ['Note partagée avec le candidat']
    )
    assert.isNull(excluded.advisorPrivateNotes)
    assert.equal(excluded.advisorPrivateNotesWithheld, 1)
    assert.notInclude(JSON.stringify(excluded), 'Appréciation interne du conseiller')

    // Sans option : la politique par défaut (`PRIVATE_NOTES_IN_EXPORT`).
    const byDefault = candidateDataSnapshot(loaded!)
    assert.equal(
      byDefault.advisorPrivateNotes === null,
      !DEFAULT_EXPORT_OPTIONS.includePrivateNotes
    )
  })

  test('l’export d’un particulier liste ses demandes d’accompagnement (#106)', async ({
    assert,
  }) => {
    const { employee } = await createB2cCandidate({ paid: true })
    await ExpertRequestFactory.merge({
      employeeId: employee.id,
      organizationId: employee.organizationId,
      message: 'Je veux construire mon plan.',
    })
      .apply('declined')
      .create()

    const loaded = await loadCandidateForExport(employee.id)
    const snapshot = candidateDataSnapshot(loaded!)

    assert.lengthOf(snapshot.expertRequests, 1)
    assert.include(snapshot.expertRequests[0], {
      status: 'declined',
      message: 'Je veux construire mon plan.',
      declineReason: 'Aucun expert disponible pour le moment',
    })
    assert.isNotNull(snapshot.expertRequests[0].createdAt)
    assert.isNotNull(snapshot.expertRequests[0].handledAt)
  })

  test('l’export restitue les messages du chat dans l’ordre, sans identité d’expert', async ({
    assert,
  }) => {
    const { employee, user, advisor } = await seedCandidate()
    await seedChat(employee, user.id, advisor.id)

    const snapshot = candidateDataSnapshot((await loadCandidateForExport(employee.id))!)

    assert.deepEqual(
      snapshot.chatMessages.map((m) => [m.authorRole, m.body]),
      [
        ['candidate', 'Bonjour, puis-je être accompagné ?'],
        ['expert', 'Bien sûr, parlons-en.'],
      ]
    )
    assert.isNotNull(snapshot.chatMessages[0].createdAt)
    assert.notInclude(JSON.stringify(snapshot.chatMessages), advisor.email)
  })

  test('l’export sans conversation de chat renvoie une liste vide', async ({ assert }) => {
    const { employee } = await seedCandidate()
    const snapshot = candidateDataSnapshot((await loadCandidateForExport(employee.id))!)
    assert.deepEqual(snapshot.chatMessages, [])
  })

  test('l’archive contient la liste et le contenu des documents déposés', async ({ assert }) => {
    const { employee } = await seedCandidate()
    const [document] = await Media.query().where('entityId', employee.id)

    const loaded = await loadCandidateForExport(employee.id)
    const chunks: Buffer[] = []
    for await (const chunk of await buildCandidateExportArchive(loaded!)) {
      chunks.push(Buffer.from(chunk))
    }
    const zip = Buffer.concat(chunks).toString('latin1')

    assert.include(zip, `documents/${document.id}_Dipl`)
    assert.include(zip, CANDIDATE_DATA_FILENAME)
    const snapshot = candidateDataSnapshot(loaded!, [document])
    assert.deepEqual(snapshot.documents, [
      {
        kind: document.kind,
        originalFilename: 'Diplôme 2020.pdf',
        bytes: document.bytes,
        createdAt: document.createdAt.toISO(),
        file: `documents/${document.id}_Diplôme 2020.pdf`,
      },
    ])
  })
})

test.group('commandes candidate:export et candidate:purge', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(() => {
    swapFakeCloudinary()
    return () => restoreCloudinary()
  })
  // Sortie des commandes capturée plutôt qu'affichée (assertLog disponible).
  group.setup(() => {
    ace.ui.switchMode('raw')
    return () => ace.ui.switchMode('normal')
  })
  group.teardown(() => rm(TMP_DIR, { recursive: true, force: true }))

  test('candidate:export écrit un ZIP contenant donnees.json', async ({ assert }) => {
    const { employee } = await seedCandidate()
    const out = join(TMP_DIR, `export-${employee.id}.zip`)

    const command = await ace.create(CandidateExport, [String(employee.id), `--out=${out}`])
    await command.exec()

    command.assertSucceeded()
    const zip = await readFile(out)
    assert.equal(zip.subarray(0, 2).toString(), 'PK')
    assert.include(zip.toString('latin1'), CANDIDATE_DATA_FILENAME)
  })

  test('candidate:export --without-private-notes écarte les notes privées (#97)', async ({
    assert,
  }) => {
    const { employee } = await seedCandidate()
    const out = join(TMP_DIR, `export-sans-notes-${employee.id}.zip`)

    const command = await ace.create(CandidateExport, [
      String(employee.id),
      `--out=${out}`,
      '--without-private-notes',
    ])
    await command.exec()

    command.assertSucceeded()
    command.assertLogMatches(/notes privées des conseillers exclues/)
    const zip = await readFile(out)
    assert.equal(zip.subarray(0, 2).toString(), 'PK')
  })

  test('candidate:purge --force supprime le candidat', async ({ assert }) => {
    const { employee } = await seedCandidate()

    const command = await ace.create(CandidatePurge, [String(employee.id), '--force'])
    await command.exec()

    command.assertSucceeded()
    assert.isNull(await Employee.find(employee.id))
  })

  /** #213 : sans libre-service, les droits RGPD d'un candidat archivé passent par ces commandes. */
  test('candidat archivé : export puis purge fonctionnent, compte compris', async ({ assert }) => {
    const { employee, user } = await seedCandidate()
    await employee.merge({ status: EMPLOYEES_STATUS.ARCHIVED }).save()
    const out = join(TMP_DIR, `archive-${employee.id}.zip`)

    const exportCommand = await ace.create(CandidateExport, [String(employee.id), `--out=${out}`])
    await exportCommand.exec()
    exportCommand.assertSucceeded()
    const zip = await readFile(out)
    assert.equal(zip.subarray(0, 2).toString(), 'PK')

    const purgeCommand = await ace.create(CandidatePurge, [String(employee.id), '--force'])
    await purgeCommand.exec()
    purgeCommand.assertSucceeded()
    assert.isNull(await Employee.find(employee.id))
    assert.isNull(await User.find(user.id))
  })

  test('candidate:purge affiche les compteurs des demandes et des paiements conservés (#106)', async ({
    assert,
  }) => {
    const { employee } = await createB2cCandidate({ paid: true })
    await ExpertRequestFactory.merge({
      employeeId: employee.id,
      organizationId: employee.organizationId,
    }).create()

    const command = await ace.create(CandidatePurge, [String(employee.id), '--force'])
    await command.exec()

    command.assertSucceeded()
    command.assertLogMatches(/1 demande\(s\) d'accompagnement supprimée\(s\)/)
    command.assertLogMatches(/1 paiement\(s\) conservé\(s\) comme pièce comptable/)
    assert.isNull(await Employee.find(employee.id))
    assert.lengthOf(await CandidatePayment.query().whereNull('employeeId'), 1)
  })

  test('candidate:purge sans confirmation ne supprime rien', async ({ assert }) => {
    const { employee } = await seedCandidate()

    const command = await ace.create(CandidatePurge, [String(employee.id)])
    command.prompt.trap('Confirmer la suppression définitive ?').reject()
    await command.exec()

    command.assertSucceeded()
    assert.isNotNull(await Employee.find(employee.id))
  })

  test('les deux commandes échouent pour un candidat introuvable', async () => {
    const exportCommand = await ace.create(CandidateExport, ['999999999'])
    await exportCommand.exec()
    exportCommand.assertFailed()

    const purgeCommand = await ace.create(CandidatePurge, ['999999999', '--force'])
    await purgeCommand.exec()
    purgeCommand.assertFailed()
  })
})
