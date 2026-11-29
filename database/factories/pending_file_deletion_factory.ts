import PendingFileDeletion from '#models/pending_file_deletion'
import { MEDIA_DELIVERY_TYPES, MEDIA_RESOURCE_TYPES } from '#shared/constants/media'
import factory from '@adonisjs/lucid/factories'

export const PendingFileDeletionFactory = factory
  .define(PendingFileDeletion, ({ faker }) => {
    return {
      publicId: `career-transition/dev/organizations/${faker.number.int({ min: 1, max: 9999 })}/exports/pdf_export_${faker.string.uuid()}.pdf`,
      resourceType: MEDIA_RESOURCE_TYPES.RAW,
      deliveryType: MEDIA_DELIVERY_TYPES.AUTHENTICATED,
      attempts: 0,
      lastAttemptAt: null,
    }
  })
  .build()
