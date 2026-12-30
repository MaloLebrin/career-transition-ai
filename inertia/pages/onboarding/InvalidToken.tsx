import { Head } from '@inertiajs/react'
import { TriangleAlert } from 'lucide-react'
import { INVITATION_AUDIENCES, type InvitationAudience } from '#shared/helpers/invitation_audience'
import { AuthShell } from '~/components/auth/AuthShell'
import AppLink from '~/components/ui/AppLink'
import { buttonClassName } from '~/components/ui/Button'

interface InvalidTokenProps {
  expired?: boolean
  /** Public du lien, `null` quand le lien est inconnu. */
  audience?: InvitationAudience | null
}

/** À qui s'adresser si aucun e-mail n'arrive (compte archivé ou désactivé compris, sans le dire). */
const CONTACTS: Record<InvitationAudience, string> = {
  [INVITATION_AUDIENCES.CANDIDATE]: 'votre conseiller',
  [INVITATION_AUDIENCES.TEAM]: 'l’administrateur de votre organisation',
}

function reason(expired: boolean, known: boolean) {
  if (expired) return 'Ce lien d’activation a expiré.'
  if (known) return 'Ce lien a déjà servi, ou un lien plus récent l’a remplacé.'
  return 'Ce lien est incomplet, a déjà servi ou n’existe plus.'
}

/**
 * Lien d'activation qui ne sert plus (#227). « Mot de passe oublié » débloque la situation, même
 * pour un compte jamais activé : le lien reçu permet de choisir son premier mot de passe.
 */
export default function InvalidToken({ expired = false, audience = null }: InvalidTokenProps) {
  const title = expired ? 'Lien expiré' : 'Lien invalide'
  const contact = audience ? CONTACTS[audience] : 'la personne qui vous a invité'

  return (
    <>
      <Head title={title} />
      <AuthShell
        title={title}
        subtitle={reason(expired, audience !== null)}
        icon={<TriangleAlert size={24} />}
        iconTone="warning"
        accent="warm"
        companion="think"
      >
        <div className="space-y-6 text-center">
          <p className="text-sm text-ink-soft">
            Demandez un nouveau lien avec « Mot de passe oublié » : il permet aussi de choisir un
            premier mot de passe. Si vous ne recevez rien, contactez {contact}.
          </p>
          <div className="flex flex-col gap-3">
            <AppLink href="/auth/forgot-password" className={buttonClassName()}>
              Mot de passe oublié
            </AppLink>
            <AppLink href="/auth/login" className={buttonClassName({ variant: 'outline' })}>
              Aller à la connexion
            </AppLink>
          </div>
        </div>
      </AuthShell>
    </>
  )
}
