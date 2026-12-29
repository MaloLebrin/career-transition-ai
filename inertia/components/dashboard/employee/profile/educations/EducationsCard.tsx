import { PlusIcon } from 'lucide-react'
import { DateTime } from 'luxon'
import { useMemo, useState } from 'react'
import { EducationForm } from '~/components/dashboard/employee/profile/educations/EducationForm'
import { EducationItem } from '~/components/dashboard/employee/profile/educations/EducationItem'
import Button from '~/components/ui/Button'
import { EmployeeData } from '~/types/employee'
import Card from '../../../../ui/Card'

interface EducationsCardProps {
  employee: EmployeeData
}

export const EducationsCard = ({ employee }: EducationsCardProps) => {
  const [isAdding, setIsAdding] = useState(false)

  const educations = useMemo(() => {
    return employee.educations.sort((a, b) => {
      return DateTime.fromISO(b.startDate).diff(DateTime.fromISO(a.startDate)).toMillis()
    })
  }, [employee.educations])

  return (
    <Card className="sm:p-10 rounded-[40px]">
      <div className="flex flex-col items-start gap-4 mb-8 sm:mb-0 sm:flex-row sm:justify-between sm:gap-6">
        <h2 className="text-sm font-bold text-brand-navy/40 uppercase tracking-[0.2em] sm:mb-8">
          Formations
        </h2>
        <Button size="xs" onClick={() => setIsAdding(true)} disabled={isAdding}>
          <PlusIcon className="w-4 h-4 mr-1" />
          Ajouter une formation
        </Button>
      </div>

      {/* Formulaire d'ajout hors de la liste : il doit s'afficher aussi quand
          elle est vide (sinon la première saisie est impossible). */}
      {isAdding && (
        <div className="mb-10">
          <EducationForm
            education={{
              degree: '',
              school: '',
              startDate: '',
              endDate: null,
              description: '',
              isCurrent: false,
              sortOrder: null,
            }}
            onCancel={() => setIsAdding(false)}
            onSuccess={() => setIsAdding(false)}
          />
        </div>
      )}
      {educations.length === 0 ? (
        !isAdding && <p className="text-brand-navy/50 italic">Aucune formation renseignée.</p>
      ) : (
        <ul className="space-y-8">
          {educations.map((edu) => (
            <EducationItem key={edu.id} education={edu} />
          ))}
        </ul>
      )}
    </Card>
  )
}
