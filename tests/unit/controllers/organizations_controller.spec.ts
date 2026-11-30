import { test } from '@japa/runner'
import OrganizationsController from '#controllers/organizations_controller'
import type { OrganizationDto } from '#dtos/organization_dto'

type UpdateCall = { organizationId: number; payload: { name?: string; slug?: string } }

class FakeOrganizationsService {
  public calls: Array<{ id: number }> = []
  public result: OrganizationDto | null = null
  public updateCalls: UpdateCall[] = []

  async getById(id: number): Promise<OrganizationDto | null> {
    this.calls.push({ id })
    return this.result
  }

  async update(
    organizationId: number,
    payload: { name?: string; slug?: string }
  ): Promise<OrganizationDto> {
    this.updateCalls.push({ organizationId, payload })
    return {
      id: organizationId,
      name: payload.name ?? 'Cabinet',
      slug: payload.slug ?? 'cabinet',
      createdAt: '',
    }
  }
}

type InviteAdvisorCall = { organizationId: number; name: string; email: string; role: string }

/** Les actions testées ici ne lisent pas l'adresse en attente (#143). */
const fakeEmailVerification = { pendingEmailFor: async () => null } as any

class FakeAdvisorService {
  public inviteAdvisorCalls: InviteAdvisorCall[] = []
  public inviteAdvisorError: Error | null = null

  async inviteAdvisor(input: InviteAdvisorCall) {
    this.inviteAdvisorCalls.push(input)
    if (this.inviteAdvisorError) throw this.inviteAdvisorError
    return { id: 1, ...input }
  }
}

function makeSession() {
  const flashes: Array<[string, string]> = []
  return {
    flashes,
    flash(key: string, value: string) {
      this.flashes.push([key, value])
    },
  }
}

function makeResponse() {
  let redirectUrl = ''
  return {
    status: '',
    redirectUrl,
    redirect(url: string) {
      this.redirectUrl = url
      return this
    },
  }
}

test.group('OrganizationsController.updateFromDashboard', () => {
  test('calls service.update then redirects with flash', async ({ assert }) => {
    const service = new FakeOrganizationsService()
    const controller = new OrganizationsController(
      service as any,
      new FakeAdvisorService() as any,
      fakeEmailVerification
    )
    const session = makeSession()
    const response = makeResponse()

    const payload = { name: 'Updated Cabinet', slug: 'updated-slug' }

    await controller.updateFromDashboard({
      auth: { getUserOrFail: () => ({ organizationId: 17 }) },
      request: { validateUsing: () => Promise.resolve(payload) },
      response: response as any,
      session: session as any,
    } as any)

    assert.lengthOf(service.updateCalls, 1)
    assert.equal(service.updateCalls[0].organizationId, 17)
    assert.deepEqual(service.updateCalls[0].payload, payload)
    assert.deepEqual(session.flashes, [['success', 'Cabinet mis à jour.']])
    assert.equal(response.redirectUrl, '/dashboard/conseiller/settings')
  })
})

test.group('OrganizationsController.storeAdvisorFromDashboard', () => {
  test('calls service.inviteAdvisor then redirects with success flash', async ({ assert }) => {
    const service = new FakeOrganizationsService()
    const advisorService = new FakeAdvisorService()
    const controller = new OrganizationsController(
      service as any,
      advisorService as any,
      fakeEmailVerification
    )
    const session = makeSession()
    const response = makeResponse()

    const payload = {
      name: 'New Advisor',
      email: 'advisor@example.com',
      role: 'advisor' as const,
    }

    await controller.storeAdvisorFromDashboard({
      auth: { getUserOrFail: () => ({ organizationId: 42 }) },
      request: {
        validateUsing: () => Promise.resolve(payload),
        protocol: () => 'https',
        hostname: () => 'example.test',
      },
      response: response as any,
      session: session as any,
    } as any)

    assert.lengthOf(advisorService.inviteAdvisorCalls, 1)
    assert.equal(advisorService.inviteAdvisorCalls[0].organizationId, 42)
    assert.equal(advisorService.inviteAdvisorCalls[0].name, payload.name)
    assert.equal(advisorService.inviteAdvisorCalls[0].email, payload.email)
    assert.equal(advisorService.inviteAdvisorCalls[0].role, payload.role)
    assert.deepEqual(session.flashes, [['success', 'Collaborateur invité.']])
    assert.equal(response.redirectUrl, '/dashboard/conseiller/settings')
  })
})
