import { useForm } from '@inertiajs/react'
import { AlertCircle } from 'lucide-react'
import React from 'react'
import { PASSWORD_HINT } from '#shared/constants/password'
import { rateLimitError } from '#shared/helpers/rate_limit'
import AppLink from '../ui/AppLink'
import Button from '../ui/Button'
import Input from '../ui/Input'
import { AcceptTermsField } from './AcceptTermsField'
import { AuthShell } from './AuthShell'

export interface RegisterCandidatePageProps {
  /** Message d'erreur global (flash : e-mail déjà utilisé…). */
  error: string | null
}

/**
 * Inscription d'un particulier (#93, `/inscription`) : compte candidat créé
 * seul, sans cabinet. Les erreurs de champ viennent du serveur (`useForm`),
 * la case CGU est obligatoire et renvoie vers `/cgu`, lisible sans quitter
 * le formulaire (nouvel onglet, lien natif via `external`).
 */
export default function RegisterCandidatePage({ error }: RegisterCandidatePageProps) {
  const { data, setData, post, processing, errors } = useForm({
    name: '',
    email: '',
    password: '',
    acceptTerms: false,
  })
  const throttled = rateLimitError(errors)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    // Accepté : la page suivante s'ouvre en haut, bandeau de vérification visible (#236).
    post('/auth/register/candidat', { preserveScroll: 'errors' })
  }

  return (
    <AuthShell
      title="Créer mon compte"
      subtitle="Commencez votre bilan de transition : les exercices Motivations et Valeurs sont gratuits."
      footer={
        <div className="space-y-2">
          <p>
            Vous avez déjà un compte ?{' '}
            <AppLink
              href="/auth/login"
              className="font-medium text-accent underline hover:no-underline"
            >
              Se connecter
            </AppLink>
          </p>
          <p>
            Vous êtes un cabinet ?{' '}
            <AppLink
              href="/cabinets"
              className="font-medium text-accent underline hover:no-underline"
            >
              Espace cabinet
            </AppLink>
          </p>
        </div>
      }
    >
      {(error || throttled) && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-lg border border-danger/20 bg-danger-soft p-4 text-sm text-danger animate-shake"
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <p>{error ?? throttled}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <Input
          name="name"
          label="Nom complet"
          autoComplete="name"
          placeholder="Camille Durand"
          required
          value={data.name}
          onChange={(e) => setData('name', e.target.value)}
          error={errors.name}
        />
        <Input
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="votre@email.fr"
          required
          value={data.email}
          onChange={(e) => setData('email', e.target.value)}
          error={errors.email}
        />
        <Input
          name="password"
          label="Mot de passe"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          required
          value={data.password}
          onChange={(e) => setData('password', e.target.value)}
          error={errors.password}
          hint={PASSWORD_HINT}
        />

        <AcceptTermsField
          checked={data.acceptTerms}
          onChange={(checked) => setData('acceptTerms', checked)}
          error={errors.acceptTerms}
        />

        <p className="text-sm text-muted">
          Compte particulier : vous avancez seul, et pourrez demander l’accompagnement d’un expert
          plus tard.
        </p>

        <Button type="submit" className="w-full" size="lg" isLoading={processing}>
          Créer mon compte
        </Button>
      </form>
    </AuthShell>
  )
}
