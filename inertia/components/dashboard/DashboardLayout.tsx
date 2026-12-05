import { isConseillerDashboardRole, isSuperAdmin } from '#shared/helpers/roles'
import { Transmit } from '@adonisjs/transmit-client'
import React, { useEffect, useState } from 'react'
import { useAuth } from '../../hooks/use_auth'
import { ErrorBoundary } from '../errors/ErrorBoundary'
import Layout from '../layout/Layout'
import { AdvisorSidebar } from './AdvisorSidebar'
import { CandidateSidebar } from './CandidateSidebar'
import { ImpersonationBanner } from './ImpersonationBanner'

interface DashboardLayoutProps {
  children: React.ReactNode
  /** For advisor: selected employee id to highlight in sidebar. From route /dashboard/conseiller/employees/:id */
  selectedEmployeeId?: string | null
  /** Hide the sidebar (useful for exercise pages that need full width) */
  hideSidebar?: boolean
  /** Show the candidate menu on the left (opt-in, candidate pages only) */
  candidateSidebar?: boolean
}

/**
 * Grille menu + contenu : colonne de menu fixe (17 rem). Sur grand écran, la grille déborde dans la
 * marge gauche du conteneur centré (jusqu'à 5 rem) : le menu se décale à gauche et le contenu
 * garde sa largeur. 80 rem / 96 rem = largeurs du conteneur de `Layout` (xl / 2xl).
 */
const sidebarGridClass =
  'grid grid-cols-1 lg:grid-cols-[17rem_minmax(0,1fr)] gap-6 flex-1 min-h-0 ' +
  'xl:ml-[calc(-1_*_clamp(0rem,(100vw_-_80rem)/2,5rem))] ' +
  '2xl:ml-[calc(-1_*_clamp(0rem,(100vw_-_96rem)/2,5rem))]'

const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  children,
  selectedEmployeeId = null,
  hideSidebar = false,
  candidateSidebar = false,
}) => {
  const { user, logout } = useAuth()
  const [pdfJobStatuses, setPdfJobStatuses] = useState<Record<number, string>>({})

  const userRole = user?.role || 'employee'
  const isAdvisor = isConseillerDashboardRole(userRole)
  const superAdmin = isSuperAdmin(userRole)
  // Le super admin a sa propre navigation (liens de supervision de la sidebar).
  const showSidebar = (isAdvisor || superAdmin) && !hideSidebar

  useEffect(() => {
    if (!user || !showSidebar) return

    const transmit = new Transmit({
      baseUrl: window.location.origin,
    })
    const subscription = transmit.subscription(`users/${user.id}/pdf-exports`)
    let unsubscribe: (() => void) | null = null

    subscription
      .create()
      .then(() => {
        unsubscribe = subscription.onMessage((data: any) => {
          const status = String(data?.status)
          const id = Number(data?.id)
          if (!id) return
          setPdfJobStatuses((prev) => ({ ...prev, [id]: status }))
        })
      })
      .catch(() => {})

    return () => {
      if (unsubscribe) unsubscribe()
      subscription.delete().catch(() => {})
      transmit.close()
    }
  }, [showSidebar, user?.id])

  if (!user) {
    return null
  }

  // Une page qui casse n'emporte ni l'en-tête ni le menu (#178).
  const content = <ErrorBoundary variant="section">{children}</ErrorBoundary>

  return (
    <Layout userRole={userRole} onRoleChange={() => {}} onLogout={logout} userName={user.name}>
      <ImpersonationBanner />
      {showSidebar ? (
        <div className={sidebarGridClass}>
          <AdvisorSidebar
            selectedEmployeeId={selectedEmployeeId}
            showSuperAdminLinks={superAdmin}
            activePdfJobsCount={
              Object.values(pdfJobStatuses).filter((s) => s === 'pending' || s === 'processing')
                .length
            }
          />
          <div className="min-w-0">{content}</div>
        </div>
      ) : candidateSidebar && !isAdvisor && !superAdmin ? (
        <div className={sidebarGridClass}>
          <CandidateSidebar />
          <div className="min-w-0">{content}</div>
        </div>
      ) : (
        content
      )}
    </Layout>
  )
}

export default DashboardLayout
