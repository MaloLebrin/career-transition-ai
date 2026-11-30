import type { Page } from '@playwright/test'
import { field } from './forms.js'
import { visit } from './hydration.js'

/** Formulaire `/auth/login` (`components/auth/LoginPage.tsx`). */
export class LoginPage {
  constructor(private readonly page: Page) {}

  async goto() {
    await visit(this.page, '/auth/login')
  }

  async submit(credentials: { email: string; password: string }) {
    await field(this.page, 'Email').fill(credentials.email)
    await field(this.page, 'Mot de passe').fill(credentials.password)
    await this.page.getByRole('button', { name: 'Se connecter' }).click()
  }

  async login(credentials: { email: string; password: string }) {
    await this.goto()
    await this.submit(credentials)
  }
}
