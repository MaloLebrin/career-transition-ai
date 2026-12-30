import { useForm } from '@inertiajs/react'
import { CheckCircle2 } from 'lucide-react'
import React from 'react'
import { rateLimitError } from '#shared/helpers/rate_limit'
import AppLink from '~/components/ui/AppLink'
import Button from '~/components/ui/Button'
import Input from '~/components/ui/Input'

/**
 * Liste d'attente des particuliers (#227), affichée tant que leur inscription est fermée :
 * l'adresse e-mail seule, l'unique donnée nécessaire pour prévenir de l'ouverture.
 */
export function WaitlistForm() {
  const { data, setData, post, processing, errors, wasSuccessful, reset } = useForm({ email: '' })
  const throttled = rateLimitError(errors)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    post('/contact-requests/waitlist', { preserveScroll: true, onSuccess: () => reset() })
  }

  if (wasSuccessful) {
    return (
      <div role="status" className="flex flex-col items-center gap-4 py-8 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success">
          <CheckCircle2 size={24} aria-hidden="true" />
        </span>
        <p className="text-title-md">C’est noté !</p>
        <p className="max-w-sm text-sm text-muted">
          Nous vous écrirons dès que les inscriptions ouvriront.
        </p>
      </div>
    )
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit} noValidate>
      <Input
        name="email"
        label="Email"
        type="email"
        required
        value={data.email}
        onChange={(e) => setData('email', e.target.value)}
        error={errors.email}
        placeholder="votre@email.fr"
        autoComplete="email"
        showClearButton={false}
      />

      {throttled && (
        <p role="alert" className="text-sm text-danger">
          {throttled}
        </p>
      )}

      <Button type="submit" size="lg" isLoading={processing} className="w-full sm:w-auto">
        Me prévenir
      </Button>
      <p className="text-sm text-muted">
        Votre adresse sert uniquement à vous prévenir de l’ouverture. En savoir plus :{' '}
        <AppLink
          href="/confidentialite"
          external
          className="font-medium text-accent underline hover:no-underline"
        >
          politique de confidentialité
        </AppLink>
        .
      </p>
    </form>
  )
}
