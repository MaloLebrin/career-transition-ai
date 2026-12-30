import ContactRequest, {
  CONTACT_REQUEST_STATUSES,
  CONTACT_REQUEST_TYPES,
} from '#models/contact_request'
import { BaseSeeder } from '@adonisjs/lucid/seeders'

/** Adresse de démo inscrite à la liste d'attente des particuliers (#227). */
export const DEMO_WAITLIST_EMAIL = 'attente@demo-particulier.test'

export default class ContactRequestWaitlistSeeder extends BaseSeeder {
  async run() {
    await ContactRequest.firstOrCreate(
      { email: DEMO_WAITLIST_EMAIL },
      { type: CONTACT_REQUEST_TYPES.WAITLIST, status: CONTACT_REQUEST_STATUSES.PENDING }
    )
  }
}
