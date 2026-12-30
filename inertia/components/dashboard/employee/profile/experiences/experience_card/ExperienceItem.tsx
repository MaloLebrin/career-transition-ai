import { router } from '@inertiajs/react'
import { useState } from 'react'
import { ProfileItemActions } from '~/components/dashboard/employee/profile/ProfileItemActions'
import ConfirmModal, { type ConfirmModalState } from '~/components/ui/ConfirmModal'
import type { EmployeeData } from '~/types/employee'
import { formatDate } from '../../../../../../../shared/helpers/date'
import { ExperienceForm } from '../ExperienceForm'

interface ExperienceItemProps {
  experience: EmployeeData['experiences'][0]
  isEditing: boolean
  setIsEditing: (isEditing: boolean) => void
}

export const ExperienceItem = ({ experience, isEditing, setIsEditing }: ExperienceItemProps) => {
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [deleteState, setDeleteState] = useState<ConfirmModalState>('idle')

  return (
    <li
      className={`relative pb-10 last:pb-0 border-b border-brand-navy/5 last:border-0 ${!isEditing ? 'flex flex-col gap-4 sm:flex-row sm:gap-6' : ''}`}
    >
      {isEditing ? (
        <div className="flex-1">
          <ExperienceForm
            experience={experience}
            onCancel={() => setIsEditing(false)}
            onSuccess={() => setIsEditing(false)}
          />
        </div>
      ) : (
        <>
          <div className="w-12 h-12 rounded-2xl bg-brand-sage/10 flex items-center justify-center shrink-0">
            <span className="text-brand-sage font-bold text-sm">XP</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-2">
              <h3 className="text-xl font-bold text-brand-navy">{experience.title}</h3>
              {experience.type && (
                <span className="text-xs font-bold text-brand-navy/40 uppercase px-2 py-0.5 rounded-full bg-brand-navy/5">
                  {experience.type}
                </span>
              )}
            </div>
            <p className="text-brand-sage font-semibold mt-1">{experience.company}</p>
            <p className="text-brand-navy/50 text-sm mt-1">
              {formatDate(experience.startDate)}
              {experience.endDate &&
                ` – ${experience.isCurrent ? "aujourd'hui" : formatDate(experience.endDate)}`}
            </p>
            {experience.description && (
              <p className="text-brand-navy/70 mt-4 leading-relaxed">{experience.description}</p>
            )}
          </div>

          {/* Sur mobile, à droite de la pastille « XP » : le titre garde toute la largeur. */}
          <ProfileItemActions
            itemLabel={`l’expérience ${experience.title}`}
            onEdit={() => setIsEditing(true)}
            onDelete={() => setIsDeleteOpen(true)}
            className="absolute right-0 top-1 sm:static"
          />

          <ConfirmModal
            isOpen={isDeleteOpen}
            title="Supprimer l'expérience"
            description="Cette action est définitive."
            variant="danger"
            state={deleteState}
            confirmLabel="Supprimer"
            onCancel={() => {
              if (deleteState === 'loading') return
              setIsDeleteOpen(false)
              setDeleteState('idle')
            }}
            onConfirm={() => {
              if (!experience.id) return
              setDeleteState('loading')
              router.delete('/dashboard/candidat/experiences', {
                data: { id: experience.id },
                onSuccess: () => {
                  setDeleteState('success')
                  setIsDeleteOpen(false)
                  setDeleteState('idle')
                },
                onError: () => {
                  setDeleteState('error')
                },
              })
            }}
            errorMessage="Impossible de supprimer l'expérience. Réessaie."
          />
        </>
      )}
    </li>
  )
}
