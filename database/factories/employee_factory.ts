import { uniqueFakeEmail } from '#database/support/fake_email'
import Employee from '#models/employee'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import factory from '@adonisjs/lucid/factories'

export const EmployeeFactory = factory
  .define(Employee, ({ faker }) => {
    return {
      organizationId: 0, // à surcharger
      advisorId: null, // à surcharger si besoin
      userId: null,
      name: faker.person.fullName(),
      email: uniqueFakeEmail(faker),
      currentRole: faker.person.jobTitle(),
      targetRole: faker.person.jobTitle(),
      summary: faker.lorem.paragraph(),
      advisorNotes: null,
      status: faker.helpers.arrayElement(['active', 'completed', 'on-hold']) as
        | 'active'
        | 'completed'
        | 'on-hold',
      // Fiche activée ; invité jamais activé : état `invited`.
      onboarded: true,
      accountType: ACCOUNT_TYPES.B2B,
    }
  })
  .state('invited', (employee) => {
    employee.status = EMPLOYEES_STATUS.ONBOARDING
    employee.onboarded = false
  })
  .build()
