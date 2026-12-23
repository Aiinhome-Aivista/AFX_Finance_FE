import { Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './components/common/ProtectedRoute'
import { useAuth } from './context/AuthContext'
import AuthPage from './pages/AuthPage'
import AppSelect from './pages/AppSelect'
import CompanyProfile from './pages/CompanyProfile'
import { needsCompanyProfile } from './lib/companyProfile'
import FinanceWorkspaceSelection from './pages/FinanceWorkspaceSelection'
import FinanceLanding from './pages/FinanceLanding'
import FmcgWorkspace from './pages/FmcgWorkspace'
import SupplyChainWorkspace from './pages/SupplyChainWorkspace'
import DomainOverview from './pages/DomainOverview'
import DomainGraph from './pages/DomainGraph'
import Customize from './pages/Customize'
import Finalize from './pages/Finalize'
import Telemetry from './pages/Telemetry'
import DigitalTwinExplorer from './pages/DigitalTwinExplorer'
import AnalystDashboard from './pages/AnalystDashboard'
import CiCdPlanPage from './pages/CiCdPlanPage'
import SecurityPlanPage from './pages/SecurityPlanPage'

const P = ({ children, allowedRoles, redirectTo }) => (
  <ProtectedRoute allowedRoles={allowedRoles} redirectTo={redirectTo}>
    {children}
  </ProtectedRoute>
)

/** Evaluated when the route renders (not when App renders), so a Skip that sets the
 *  sessionStorage flag and navigates here is seen immediately. */
function AppsGate() {
  const { user } = useAuth()
  return needsCompanyProfile(user)
    ? <Navigate to="/company-profile" replace state={{ onboarding: true }} />
    : <AppSelect />
}

/** /finance is the Data Architect's workspace landing. Data Analysts go straight to the Finance Workspace list
 *  (Published Workspaces): the grid of individual model cards is not shown to anyone any more. */
function FinanceHome() {
  const { isAnalyst } = useAuth()
  return isAnalyst ? <Navigate to="/finance/models" replace /> : <FinanceLanding />
}

export default function App() {
  const { user } = useAuth()
  const fallback = user ? '/apps' : '/login'

  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route
        path="/apps"
        element={
          <P allowedRoles={['data_architect', 'data_analyst']} redirectTo="/finance">
            <AppsGate />
          </P>
        }
      />
      <Route
        path="/company-profile"
        element={
          <P allowedRoles={['data_architect']} redirectTo="/finance">
            <CompanyProfile />
          </P>
        }
      />
      <Route
        path="/finance/models"
        element={
          <P allowedRoles={['data_architect', 'data_analyst']} redirectTo="/finance">
            <FinanceWorkspaceSelection />
          </P>
        }
      />
      <Route path="/finance" element={<P><FinanceHome /></P>} />
      <Route
        path="/supply-chain"
        element={
          <P allowedRoles={['data_architect']} redirectTo="/finance">
            <SupplyChainWorkspace />
          </P>
        }
      />
      <Route
        path="/fmcg"
        element={
          <P allowedRoles={['data_architect']} redirectTo="/finance">
            <SupplyChainWorkspace />
          </P>
        }
      />
      <Route
        path="/finance/:slug"
        element={
          <P allowedRoles={['data_architect']} redirectTo="/finance">
            <DomainGraph />
          </P>
        }
      />
      <Route
        path="/finance/:slug/graph"
        element={
          <P allowedRoles={['data_architect']} redirectTo="/finance">
            <DomainGraph />
          </P>
        }
      />
      <Route
        path="/finance/:slug/overview"
        element={
          <P allowedRoles={['data_architect']} redirectTo="/finance">
            <DomainOverview />
          </P>
        }
      />
      <Route
        path="/finance/:slug/customize"
        element={
          <P allowedRoles={['data_architect']} redirectTo="/finance">
            <DomainGraph />
          </P>
        }
      />
      <Route
        path="/finance/:slug/finalize"
        element={
          <P allowedRoles={['data_architect']} redirectTo="/finance">
            <Finalize />
          </P>
        }
      />
      <Route path="/finance/:slug/dashboard" element={<P><AnalystDashboard /></P>} />
      <Route path="/finance/:slug/twin" element={<P><DigitalTwinExplorer /></P>} />
      <Route path="/cicd" element={<P><CiCdPlanPage /></P>} />
      <Route path="/cicd-plan" element={<P><CiCdPlanPage /></P>} />
      <Route path="/security" element={<P><SecurityPlanPage /></P>} />
      <Route path="/security-plan" element={<P><SecurityPlanPage /></P>} />
      <Route
        path="/finance/:slug/telemetry"
        element={
          <P allowedRoles={['data_architect']} redirectTo="/finance">
            <DomainGraph />
          </P>
        }
      />
      <Route path="*" element={<Navigate to={fallback} replace />} />
    </Routes>
  )
}
