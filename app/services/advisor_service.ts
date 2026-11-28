import { AdvisorDto } from '#dtos/organization_dto'
import OnboardingToken from '#models/onboarding_token'
import Organization from '#models/organization'
import User from '#models/user'
import { OnboardingMailService } from '#services/onboarding_mail_service'
import { TeamMembersService } from '#services/team_members_service'
import { UserEmailService } from '#services/user_email_service'
import { userToAdvisorDto } from '#shared/helpers/advisor/mappers'
import type { InviteAdvisorInput } from '#shared/types/advisor/invite_advisor'
import { inject } from '@adonisjs/core'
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

    await this.team.assertAdvisorSeatAvailable(input.organizationId)

    const tempPassword = randomBytes(32).toString('hex')
    const user = await this.userEmails.guardWrite(
      () =>
        User.create({
          organizationId: input.organizationId,
          email: input.email,
          name: input.name,
          password: tempPassword,
          role: input.role,
        }),
      emailTaken
    )

    const token = await OnboardingToken.createForUser(user.id)
    const organization = await Organization.findOrFail(input.organizationId)

    await this.onboardingMailService.sendInviteAdvisorLink({
      user,
      organization,
      token,
    })
    return userToAdvisorDto(user)
  }
}
