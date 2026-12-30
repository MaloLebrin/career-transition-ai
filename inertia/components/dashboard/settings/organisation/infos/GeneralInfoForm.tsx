import { useForm } from '@inertiajs/react'
import { formatInAppTimeZone } from '#shared/helpers/date'
import { useEffect } from 'react'
import Button from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import Input from '~/components/ui/Input'
import { RefusalAlert } from '~/components/ui/RefusalAlert'
import { useRefusal } from '~/hooks/use_refusal'
import { Organization } from '~/types/organization'

interface GeneralInfoFormProps {
  organization: Organization
  /** Consultation seule (conseiller, expert) : la modification est réservée aux admins. */
  readOnly?: boolean
}

export const GeneralInfoForm = ({ organization: org, readOnly = false }: GeneralInfoFormProps) => {
  const orgForm = useForm({ name: '', slug: '' })
  const { refusal, whenAccepted } = useRefusal()

  useEffect(() => {
    if (org) orgForm.setData({ name: org.name, slug: org.slug })
  }, [org?.id])

  return (
    <Card className="space-y-8 p-10">
      <h3 className="text-xl font-black text-slate-900 flex items-center">
        <span className="w-8 h-8 bg-indigo-50 text-indigo-600 rounded-lg flex items-center justify-center mr-3">
          🏢
        </span>
        Informations Générales
      </h3>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (readOnly) return
          orgForm.put('/dashboard/conseiller/settings/organization', {
            // Le serveur peut enregistrer autre chose que la saisie (slug vidé = conservé).
            ...whenAccepted((page) => {
              const { name, slug } = page.props.organization as Organization
              orgForm.setData({ name, slug })
            }),
          })
        }}
        className="space-y-6"
      >
        <Input
          label="Nom du Cabinet"
          value={orgForm.data.name}
          onChange={(e) => orgForm.setData('name', e.target.value)}
          placeholder="Ex : Cabinet Horizon Paris"
          error={orgForm.errors.name}
          disabled={readOnly}
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Input
            label="Slug URL"
            value={orgForm.data.slug}
            onChange={(e) => orgForm.setData('slug', e.target.value)}
            placeholder="mon-cabinet"
            error={orgForm.errors.slug}
            disabled={readOnly}
          />
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-2">
              Date de création
            </label>
            <div className="p-4 bg-slate-50 border-2 border-transparent rounded-2xl font-bold text-sm text-slate-400">
              {formatInAppTimeZone(org.createdAt)}
            </div>
          </div>
        </div>

        <RefusalAlert message={refusal} />

        {readOnly ? (
          <p className="text-xs text-slate-500 font-medium">
            Seul un administrateur du cabinet peut modifier ces informations.
          </p>
        ) : (
          <div className="pt-4">
            <Button
              type="submit"
              isLoading={orgForm.processing}
              disabled={orgForm.processing}
              className="w-full shadow-indigo-100"
            >
              Mettre à jour les infos
            </Button>
          </div>
        )}
      </form>
    </Card>
  )
}
