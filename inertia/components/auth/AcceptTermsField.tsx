import AppLink from '../ui/AppLink'

interface AcceptTermsFieldProps {
  id?: string
  checked: boolean
  onChange: (checked: boolean) => void
  error?: string
}

const LINK_CLASS = 'font-medium text-accent underline hover:no-underline'

/**
 * Case d'acceptation des CGU, commune aux inscriptions cabinet et particulier : obligatoire,
 * jamais cochée d'avance. Les textes s'ouvrent dans un nouvel onglet pour garder la saisie.
 */
export function AcceptTermsField({
  id = 'accept-terms',
  checked,
  onChange,
  error,
}: AcceptTermsFieldProps) {
  return (
    <div>
      <label className="flex items-start gap-3 text-sm text-ink-soft">
        <input
          id={id}
          type="checkbox"
          name="acceptTerms"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-hairline-strong accent-primary focus:ring-accent"
        />
        <span>
          J’ai lu et j’accepte les{' '}
          <AppLink href="/cgu" external className={LINK_CLASS}>
            conditions générales d’utilisation
          </AppLink>{' '}
          et la{' '}
          <AppLink href="/confidentialite" external className={LINK_CLASS}>
            politique de confidentialité
          </AppLink>
          .
        </span>
      </label>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
