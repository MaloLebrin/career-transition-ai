import { changePasswordValidator } from '#validators/auth/change_password_validator'
import { onboardingSetPasswordValidator } from '#validators/auth/onboarding_set_password_validator'
import { registerCandidateValidator } from '#validators/auth/auth_register_candidate_validator'
import { registerValidator } from '#validators/auth/auth_register_validator'
import { resetPasswordValidator } from '#validators/auth/reset_password_validator'
import { PASSWORD_MIN_LENGTH } from '#shared/constants/password'
import { test } from '@japa/runner'

/** Chaque formulaire où un mot de passe est créé ou changé applique la même longueur (#227). */
const VALIDATORS = [
  { name: 'inscription cabinet', validator: registerValidator },
  { name: 'inscription particulier', validator: registerCandidateValidator },
  { name: 'réinitialisation', validator: resetPasswordValidator },
  { name: 'activation', validator: onboardingSetPasswordValidator },
  { name: 'changement connecté', validator: changePasswordValidator },
]

test.group('Mot de passe créé ou changé : une seule longueur minimale', () => {
  test('{name}')
    .with(VALIDATORS)
    .run(async ({ assert }, { validator }) => {
      const passwordErrors = async (password: string) => {
        const [error] = await validator.tryValidate({
          password,
          password_confirmation: password,
          current_password: 'abcdef',
        } as never)
        const messages: { field: string; rule: string }[] = error?.messages ?? []
        return messages.filter(({ field }) => field === 'password').map(({ rule }) => rule)
      }

      assert.deepEqual(await passwordErrors('a'.repeat(PASSWORD_MIN_LENGTH - 1)), ['minLength'])
      assert.deepEqual(await passwordErrors('b'.repeat(PASSWORD_MIN_LENGTH)), [])
    })
})
