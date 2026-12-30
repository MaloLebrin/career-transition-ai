import { useCallback, useState } from 'react'
import { EmployeeAdvisorActions } from '~/components/dashboard/employee/EmployeeAdvisorActions'
import AppLink from '~/components/ui/AppLink'
import Button from '~/components/ui/Button'
import Card from '~/components/ui/Card'
import type { Employee } from '~/types/employee'

interface EmployeeDetailHeaderProps {
  employeeId: string
  employee: Employee
}

/** En-tête de la fiche candidat : identité, liens, actions du conseiller et rapport PDF. */
export function EmployeeDetailHeader({ employeeId, employee }: EmployeeDetailHeaderProps) {
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)

  const handleDownloadPDF = useCallback(async () => {
    setIsGeneratingPDF(true)
    setPdfError(null)
    try {
      const { generateComprehensivePDF } = await import('~/services/pdf_service')
      await generateComprehensivePDF(employee)
    } catch (error) {
      // Erreur réelle conservée pour le diagnostic ; l'utilisateur voit un message générique.
      console.error('Génération du rapport PDF impossible', error)
      setPdfError('Le rapport PDF n’a pas pu être généré. Réessayez dans un instant.')
    } finally {
      setIsGeneratingPDF(false)
    }
  }, [employee])

  return (
    <Card className="p-8 flex flex-col md:flex-row md:flex-wrap md:justify-between md:items-center gap-6">
      <div className="flex items-center space-x-6">
        <div className="w-16 h-16 rounded-2xl bg-brand-sage/10 shadow-md shadow-brand-sage/10 flex items-center justify-center text-brand-sage font-bold text-xl">
          {employee.name[0]}
        </div>
        <div>
          <h2 className="text-2xl font-bold text-brand-navy">{employee.name}</h2>
          <p className="text-brand-navy/60 text-sm font-medium">{employee.currentRole}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <AppLink href={`/dashboard/conseiller/employees/${employeeId}/profile`}>
          <Button variant="outline" size="sm">
            Voir le profil
          </Button>
        </AppLink>
        <AppLink href={`/dashboard/conseiller/employees/${employeeId}/synthesis`}>
          <Button variant="outline" size="sm">
            Synthèse
          </Button>
        </AppLink>
        <EmployeeAdvisorActions
          employeeId={employeeId}
          status={employee.status}
          onboarded={employee.onboarded}
          accountType={employee.accountType}
        />
        <a
          // eslint-disable-next-line no-restricted-syntax -- téléchargement du dossier (binaire), pas une page Inertia
          href={`/dashboard/conseiller/employees/${employeeId}/dossier`}
          className="inline-flex items-center justify-center font-bold transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed border-2 border-brand-navy/10 text-brand-navy/60 hover:border-brand-navy hover:text-brand-navy px-4 py-2 text-sm rounded-xl gap-2"
        >
          <svg className="w-4 h-4 stroke-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
          Télécharger le dossier
        </a>
        <Button
          onClick={handleDownloadPDF}
          variant="emphasis"
          size="sm"
          isLoading={isGeneratingPDF}
          disabled={!employee.plan.some((step) => step.completed)}
          icon={
            <svg className="w-4 h-4 stroke-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
              />
            </svg>
          }
        >
          Rapport Expert
        </Button>
      </div>
      {pdfError && (
        <p
          role="alert"
          className="w-full rounded-xl bg-danger-soft p-3 text-sm font-bold text-danger md:basis-full"
        >
          {pdfError}
        </p>
      )}
    </Card>
  )
}
