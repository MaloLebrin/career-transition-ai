import type { APIRequestContext } from '@playwright/test'
import type { CapturedMail } from '../server/mail_outbox.js'
import type { E2eAccount } from '../server/scenarios.js'

export type { CapturedMail, E2eAccount }

/** Scénarios exposés par `POST /__e2e/scenarios/:name` (tests/e2e/server/scenarios.ts). */
export interface ScenarioResults {
  'one-per-role': {
    organizationId: number
    candidate: E2eAccount
    advisor: E2eAccount
    admin: E2eAccount
    superAdmin: E2eAccount
    b2c: E2eAccount
  }
  'advisor': { advisor: E2eAccount }
  'b2b-candidate': { advisor: E2eAccount; candidate: E2eAccount }
  'b2c-candidate': { expert: E2eAccount; candidate: E2eAccount }
  'b2c-with-expert': { expert: E2eAccount; candidate: E2eAccount }
  'b2c-synthesis': { expert: E2eAccount; candidate: E2eAccount }
  'platform-chat': {
    admin: E2eAccount
    expert: E2eAccount
    colleague: E2eAccount
    candidate: E2eAccount
    conversationId: number
  }
  'super-admin-organizations': {
    superAdmin: E2eAccount
    admin: E2eAccount
    candidate: E2eAccount
    prefix: string
    withAdmin: string
    withoutAdmin: string
    empty: string
  }
  'super-admin': { superAdmin: E2eAccount }
  'blocked-contact': { email: string }
  'cabinet-full': { organizationName: string; candidate: E2eAccount; superAdmin: E2eAccount }
  'advisor-team': {
    admin: E2eAccount
    advisor: E2eAccount
    colleague: E2eAccount
    mine: E2eAccount
    theirs: E2eAccount
    orphan: E2eAccount
  }
  'advisor-with-candidates': { advisor: E2eAccount; zoeEmail: string }
  'advisor-candidate-results': { advisor: E2eAccount; candidate: E2eAccount }
  'advisor-failed-pdf': { advisor: E2eAccount; candidate: E2eAccount }
  'b2b-synthesis': { advisor: E2eAccount; candidate: E2eAccount }
  'b2b-long-profile': { advisor: E2eAccount; candidate: E2eAccount }
  'b2b-with-plan': { advisor: E2eAccount; candidate: E2eAccount }
  'b2b-invited': {
    advisor: E2eAccount
    candidate: { email: string; name: string; employeeId: number }
  }
}

/** Client des routes de pilotage `/__e2e/*` du serveur E2E. */
export class HarnessClient {
  constructor(private readonly request: APIRequestContext) {}

  private async json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T> {
    if (!response.ok()) {
      throw new Error(
        `Harnais E2E : ${response.url()} → ${response.status()} ${await response.text()}`
      )
    }
    return (await response.json()) as T
  }

  async scenario<N extends keyof ScenarioResults>(
    name: N,
    params: Record<string, unknown> = {}
  ): Promise<ScenarioResults[N]> {
    return this.json(await this.request.post(`/__e2e/scenarios/${name}`, { data: params }))
  }

  async mails(to?: string): Promise<CapturedMail[]> {
    return this.json(await this.request.get('/__e2e/mails', { params: to ? { to } : {} }))
  }

  /** Dernier e-mail reçu par `to` dont le sujet correspond, ou `undefined`. */
  async lastMail(to: string, subject?: RegExp): Promise<CapturedMail | undefined> {
    const mails = await this.mails(to)
    return mails.filter((mail) => !subject || subject.test(mail.subject)).at(-1)
  }

  /** Chemin du lien reçu par `to` dont l'URL contient `marker` (ex. `/onboarding/`). */
  async linkPath(to: string, marker: string): Promise<string> {
    const mails = await this.mails(to)
    const link = mails
      .flatMap((mail) => mail.links)
      .filter((url) => url.includes(marker))
      .at(-1)
    if (!link) throw new Error(`Aucun lien « ${marker} » dans les e-mails de ${to}`)
    return new URL(link).pathname
  }

  async expirePasswordResets(email: string): Promise<void> {
    await this.json(await this.request.post('/__e2e/password-resets/expire', { data: { email } }))
  }

  async clearRateLimits(): Promise<void> {
    await this.json(await this.request.post('/__e2e/rate-limits/clear'))
  }

  async expireStripeSession(sessionId: string): Promise<void> {
    await this.json(await this.request.post(`/__e2e/stripe/sessions/${sessionId}/expire`))
  }

  async payStripeSession(sessionId: string): Promise<{ successUrl: string }> {
    return this.json(await this.request.post(`/__e2e/stripe/sessions/${sessionId}/pay`))
  }
}
