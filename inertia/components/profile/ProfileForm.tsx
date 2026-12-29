import { useForm } from '@inertiajs/react'
import { useEffect, useRef } from 'react'
import { PendingEmailNotice } from '~/components/profile/PendingEmailNotice'
import Button from '~/components/ui/Button'
import Input from '~/components/ui/Input'
import { UserSession } from '~/types/auth'

interface ProfileFormProps {
  user: UserSession
  setSuccess: (success: boolean) => void
  /** Nouvelle adresse en attente de confirmation par lien (#143). */
  pendingEmail?: string | null
}

const EMAIL_CHANGE_CANCEL_URL = '/dashboard/conseiller/profile/email-change'

export const ProfileForm = ({ user, setSuccess, pendingEmail = null }: ProfileFormProps) => {
  const profileForm = useForm({ name: '', email: '', current_password: '' })
  const successTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const isNewEmail = (email: string) =>
    email.trim().toLowerCase() !== user.email.trim().toLowerCase()
  const emailChanged = profileForm.data.email !== '' && isNewEmail(profileForm.data.email)

  useEffect(() => {
    if (user) {
      profileForm.setData({ name: user.name, email: user.email, current_password: '' })
    }
  }, [user?.id])

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        // Le succès d'un envoi précédent ne doit pas rester à côté du résultat de celui-ci.
        clearTimeout(successTimer.current)
        setSuccess(false)
        profileForm.put('/dashboard/conseiller/profile', {
          onSuccess: () => {
            // L'adresse ne change qu'après le clic sur le lien (#143) : le champ revient à l'actuelle.
            profileForm.setData((data) => ({ ...data, email: user.email, current_password: '' }))
            setSuccess(true)
            successTimer.current = setTimeout(() => setSuccess(false), 3000)
          },
          onError: () => profileForm.reset('current_password'),
        })
      }}
      className="space-y-6"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Input
          label="Nom complet"
          value={profileForm.data.name}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            profileForm.setData('name', e.target.value)
          }
          placeholder="Votre nom"
          error={profileForm.errors.name}
        />
        <Input
          label="Email professionnel"
          value={profileForm.data.email}
          onChange={(e) => {
            const email = e.target.value
            // Adresse remise à l'actuelle : le mot de passe n'est plus demandé, ni envoyé.
            profileForm.setData((data) => ({
              ...data,
              email,
              current_password: isNewEmail(email) ? data.current_password : '',
            }))
          }}
          placeholder="votre@email.fr"
          type="email"
          error={profileForm.errors.email}
          hint="Une nouvelle adresse ne remplace l’actuelle qu’après un clic sur le lien de confirmation que nous lui envoyons."
        />
      </div>

      {emailChanged && (
        <Input
          label="Mot de passe actuel"
          type="password"
          autoComplete="current-password"
          required
          maxLength={255}
          value={profileForm.data.current_password}
          onChange={(e) => profileForm.setData('current_password', e.target.value)}
          error={profileForm.errors.current_password}
          hint="Demandé pour changer d’adresse e-mail."
        />
      )}

      {pendingEmail && (
        <PendingEmailNotice pendingEmail={pendingEmail} cancelUrl={EMAIL_CHANGE_CANCEL_URL} />
      )}

      <div className="pt-2">
        <Button
          type="submit"
          isLoading={profileForm.processing}
          disabled={profileForm.processing}
          variant="secondary"
          className="w-full"
        >
          Mettre à jour mon profil
        </Button>
      </div>
    </form>
  )
}
