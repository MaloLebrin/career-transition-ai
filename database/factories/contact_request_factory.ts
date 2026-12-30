import ContactRequest, {
  CONTACT_REQUEST_STATUSES,
  CONTACT_REQUEST_TYPES,
} from '#models/contact_request'
import factory from '@adonisjs/lucid/factories'

export const ContactRequestFactory = factory
  .define(ContactRequest, ({ faker }) => {
    return {
      name: faker.person.fullName(),
      email: faker.internet.email().toLowerCase(),
      phone: null,
      organization: faker.company.name(),
      message: faker.lorem.paragraph(),
      type: faker.helpers.arrayElement([CONTACT_REQUEST_TYPES.CONTACT, CONTACT_REQUEST_TYPES.DEMO]),
      status: CONTACT_REQUEST_STATUSES.PENDING,
    }
  })
  /** Inscription à la liste d'attente : une adresse, rien d'autre. */
  .state('waitlist', (request) => {
    request.type = CONTACT_REQUEST_TYPES.WAITLIST
    request.name = null
    request.organization = null
    request.message = null
  })
  .build()
