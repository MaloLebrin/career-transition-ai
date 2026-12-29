import { AdvisorDto } from '#dtos/organization_dto'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import Organization from '#models/organization'
import User from '#models/user'
import { OnboardingMailService } from '#services/onboarding_mail_service'
import { TeamMembersService } from '#services/team_members_service'
import { UserEmailService } from '#services/user_email_service'
import { userToAdvisorDto } from '#shared/helpers/advisor/mappers'
import type { InviteAdvisorInput } from '#shared/types/advisor/invite_advisor'
import { inject } from '@adonisjs/core'
import db from '@adonisjs/lucid/services/db'
import { randomBytes } from 'node:crypto'

@inject()
export class AdvisorService {
  constructor(
    private onboardingMailService: OnboardingMailService,
    private team: TeamMembersService = new TeamMembersService(),
    private userEmails: UserEmailService = new UserEmailService()
  ) {}

  public async inviteAdvisor(input: InviteAdvisorInput): Promise<AdvisorDto> {
    const emailTaken = 'Cet email est déjà utilisé par un compte existant.'
    await this.userEmails.assertAvailable(input.email, { message: emailTaken })

    // Licence, compte et jeton en une transaction, sous le verrou de l'organisation
    // (#173) : deux invitations simultanées ne prennent pas la dernière licence, et
    // une invitation avortée ne laisse ni compte ni jeton. L'e-mail part après le commit.
    const tempPassword = randomBytes(32).toString('hex')
    const { user, token, organization } = await this.userEmails.guardWrite(
      () =>
        db.transaction(async (trx) => {
          await this.team.assertAdvisorSeatAvailable(input.organizationId, trx)
          const created = await User.create(
            {
              organizationId: input.organizationId,
              email: input.email,
              name: input.name,
              password: tempPassword,
              role: input.role,
            },
            { client: trx }
          )
          return {
            user: created,
            token: await OnboardingToken.createForUser(created.id, {
              purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
              client: trx,
            }),
            organization: await Organization.findOrFail(input.organizationId, { client: trx }),
          }
        }),
      { message: emailTaken }
    )

    await this.onboardingMailService.sendInviteAdvisorLink({
      user,
      organization,
      token,
    })
    return userToAdvisorDto(user)
  }
}
