import { Toaster } from "@/components/ui/toaster"
import { Toaster as SonnerToaster } from "@/components/ui/sonner"
import { useEffect } from 'react';
import { applyBranding } from '@/lib/branding';
import { base44 } from '@/api/base44Client';
import RoleGuard from '@/components/auth/RoleGuard';
import { PAGE_PERMISSIONS } from '@/lib/pagePermissions';
import ConsentDialog from '@/components/legal/ConsentDialog';
import { useConsent } from '@/components/legal/useConsent';
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import NavigationTracker from '@/lib/NavigationTracker'
import OneSignalClickHandler from '@/components/notifications/OneSignalClickHandler'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes, Navigate, useNavigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import EventLanding from './pages/EventLanding';
import AccountingDashboard from './pages/AccountingDashboard';
import AccountingCashbook from './pages/AccountingCashbook';
import AccountingReceipts from './pages/AccountingReceipts';
import AccountingReceiptStats from './pages/AccountingReceiptStats';
import AccountingPayables from './pages/AccountingPayables';
import AccountingExport from './pages/AccountingExport';
import ExternalBusiness from './pages/ExternalBusiness';
import AccountingFixedCosts from './pages/AccountingFixedCosts';

import TeamHub from './pages/TeamHub';
import BetriebHub from './pages/BetriebHub';
import Zuverdienst from './pages/Zuverdienst';
import GuestHub from './pages/GuestHub';
import AccountingBank from './pages/AccountingBank';
import BusinessCard from './pages/BusinessCard';
import ModuleCenter from './pages/ModuleCenter';
// DisplayManager wurde in die Events-Seite integriert (TvPlaylistSection).
// Route /DisplayManager leitet auf /Events weiter.
import Display from './pages/Display';
import Incidents from './pages/Incidents';
import IncidentDetail from './pages/IncidentDetail';

import DataQuality from './pages/DataQuality';
import StaffingAnalysis from './pages/StaffingAnalysis';
import MinijobCheck from './pages/MinijobCheck';
import RevenueHistory from './pages/RevenueHistory';
import SalesAnalysis from './pages/SalesAnalysis';
import MenuReview from './pages/MenuReview';
import LieferscheinScanner from './pages/LieferscheinScanner';
import Storage from './pages/Storage';
import ExternalJobs from './pages/ExternalJobs';
import Vouchers from './pages/Vouchers';
import GaesteAnfragen from './pages/GaesteAnfragen';
import ReservationRequests from './pages/ReservationRequests';
import ReserviertSchilder from './pages/ReserviertSchilder';
import Reibung from './pages/Reibung';
import Notifications from './pages/Notifications';
import TeamNotes from './pages/TeamNotes';

const { Pages, CorePages, SpecialPagesWithLayout, PublicPages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

function BrandingLoader() {
  useEffect(() => {
    const cached = queryClientInstance.getQueryData(['company-info']);
    if (cached?.[0]?.branding_color) {
      applyBranding({ primaryHex: cached[0].branding_color, logoUrl: cached[0].logo_url, barName: cached[0].company_name });
      return;
    }
    base44.entities.CompanyInfo.list().then(records => {
      queryClientInstance.setQueryData(['company-info'], records);
      const company = records?.[0];
      if (company?.branding_color) {
        applyBranding({
          primaryHex: company.branding_color,
          logoUrl: company.logo_url,
          barName: company.company_name,
        });
      }
    }).catch(() => {});
  }, []);
  return null;
}

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, isAuthenticated, navigateToLogin } = useAuth();
  const { needsNewConsent, saveConsent, isLoading: isConsentLoading } = useConsent();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <div className="w-7 h-7 border-2 border-track border-t-primary rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // App is public (App Visibility = Public): public pages are rendered outside
  // AuthenticatedApp in the top-level Routes. Everything inside AuthenticatedApp
  // requires a logged-in user — redirect unauthenticated visitors to login so
  // they never land on a blank RoleGuard screen.
  if (!isLoadingPublicSettings && !isLoadingAuth && !isAuthenticated) {
    navigateToLogin();
    return null;
  }

  // Render the main app
  return (
    <>
    <BrandingLoader />
    <Routes>
      {/* Main landing page — guarded: non-dashboard roles redirect to MeinTag */}
      <Route path="/" element={
        <LayoutWrapper currentPageName={mainPageKey}>
          <RoleGuard permission="canViewDashboard">
            <MainPage />
          </RoleGuard>
        </LayoutWrapper>
      } />

      {/* Core pages: all with layout + role guard */}
      {Object.entries(CorePages).map(([path, Page]) => {
        const requiredPerm = PAGE_PERMISSIONS[path];
        return (
          <Route
            key={path}
            path={`/${path}`}
            element={
              <LayoutWrapper currentPageName={path}>
                {requiredPerm ? (
                  <RoleGuard permission={requiredPerm}>
                    <Page />
                  </RoleGuard>
                ) : (
                  <Page />
                )}
              </LayoutWrapper>
            }
          />
        );
      })}

      {/* Special pages: all with layout + role guard */}
      {Object.entries(SpecialPagesWithLayout).map(([path, Page]) => {
        const requiredPerm = PAGE_PERMISSIONS[path];
        return (
          <Route
            key={path}
            path={`/${path}`}
            element={
              <LayoutWrapper currentPageName={path}>
                {requiredPerm ? (
                  <RoleGuard permission={requiredPerm}>
                    <Page />
                  </RoleGuard>
                ) : (
                  <Page />
                )}
              </LayoutWrapper>
            }
          />
        );
      })}

      {/* Dynamic employee profile route */}
      <Route path="/EmployeeProfile/:id" element={
        <LayoutWrapper currentPageName="EmployeeProfile">
          <RoleGuard permission="canViewEmployees">
            <SpecialPagesWithLayout.EmployeeProfile />
          </RoleGuard>
        </LayoutWrapper>
      } />



      {/* Digitale Visitenkarte — für alle Mitarbeiter */}
      <Route path="/BusinessCard" element={
        <LayoutWrapper currentPageName="BusinessCard">
          <BusinessCard />
        </LayoutWrapper>
      } />

      {/* Redirect old EmployeeHome links to Dashboard */}
      <Route path="/EmployeeHome" element={<Navigate to="/" replace />} />

      {/* Redirect /Shifts → /Calendar (Calendar ist jetzt der vollständige Schichtplan) */}
      <Route path="/Shifts" element={<Navigate to="/Calendar" replace />} />


      {/* Redirect old SeatingChart route to GuestHub */}
      <Route path="/SeatingChart" element={<Navigate to="/GuestHub" replace />} />

      {/* Redirect alte Urlaub-Seite → MyArea (Tab urlaub) — konsolidiert am 07.10. */}
      <Route path="/Vacation" element={<Navigate to="/MyArea?tab=urlaub" replace />} />
      <Route path="/MyVacation" element={<Navigate to="/MyArea?tab=urlaub" replace />} />
      <Route path="/Urlaub" element={<Navigate to="/MyArea?tab=urlaub" replace />} />

      {/* Zeiterfassung — /TimeManagement und /TimeTracking rendern beide TimeTracking */}
      <Route path="/TimeManagement" element={
        <LayoutWrapper currentPageName="TimeManagement">
          <RoleGuard permission="canViewOwnTimeEntries">
            <Pages.TimeTracking />
          </RoleGuard>
        </LayoutWrapper>
      } />

      {/* Mein Tag — jetzt auf Dashboard umgeleitet */}

      {/* Modulcenter — Admin Modulverwaltung */}
      <Route path="/ModuleCenter" element={
        <LayoutWrapper currentPageName="ModuleCenter">
          <RoleGuard permission="canViewSettings">
            <ModuleCenter />
          </RoleGuard>
        </LayoutWrapper>
      } />

      {/* Datenqualität */}
      <Route path="/DataQuality" element={
        <LayoutWrapper currentPageName="DataQuality">
          <RoleGuard permission="isManager">
            <DataQuality />
          </RoleGuard>
        </LayoutWrapper>
      } />

      {/* Personalplanungs-Analyse — Manager-only (Warum?-Link aus SmartStaffingSuggestions) */}
      <Route path="/StaffingAnalysis" element={
        <LayoutWrapper currentPageName="StaffingAnalysis">
          <RoleGuard permission="isManager">
            <StaffingAnalysis />
          </RoleGuard>
        </LayoutWrapper>
      } />

      {/* Minijob-Check — Monatsverdienst gegen die Verdienstgrenze */}
      <Route path="/MinijobCheck" element={
        <LayoutWrapper currentPageName="MinijobCheck">
          <RoleGuard permission="canViewMinijob">
            <MinijobCheck />
          </RoleGuard>
        </LayoutWrapper>
      } />


      {/* Umsatz-Historie — Mehrjahresauswertung inkl. Z-Abschlags-Import */}
      <Route path="/RevenueHistory" element={
        <LayoutWrapper currentPageName="RevenueHistory">
          <RoleGuard permission="isManager">
            <RevenueHistory />
          </RoleGuard>
        </LayoutWrapper>
      } />

      {/* Verkaufs-Analyse — Zeitraum-Auswertung, nur Manager/Admin */}
      <Route path="/SalesAnalysis" element={
        <LayoutWrapper currentPageName="SalesAnalysis">
          <RoleGuard permission={['isManager', 'canViewAnalytics']}>
            <SalesAnalysis />
          </RoleGuard>
        </LayoutWrapper>
      } />

      {/* Gutscheine — Manager: Vollansicht · Team: Einlöse-Ansicht
          (Rollen-Gating passiert in Vouchers.jsx, damit alle Rollen die Route erreichen) */}
      <Route path="/Vouchers" element={
        <LayoutWrapper currentPageName="Vouchers">
          <Vouchers />
        </LayoutWrapper>
      } />

      {/* Notizen vom Chef — vollflächige Liste (Heute-Zeile öffnet bevorzugt das Sheet) */}
      <Route path="/TeamNotes" element={
        <LayoutWrapper currentPageName="TeamNotes">
          <RoleGuard permission="canViewTodos">
            <TeamNotes />
          </RoleGuard>
        </LayoutWrapper>
      } />

      {/* Benachrichtigungen — für alle Rollen (auch Ziel von Push-Deep-Links) */}
      <Route path="/Notifications" element={
        <LayoutWrapper currentPageName="Notifications">
          <Notifications />
        </LayoutWrapper>
      } />
      <Route path="/notifications" element={
        <LayoutWrapper currentPageName="Notifications">
          <Notifications />
        </LayoutWrapper>
      } />

      {/* Buchhaltungsmodul — nur für Manager */}
      <Route path="/AccountingDashboard" element={<LayoutWrapper currentPageName="AccountingDashboard"><RoleGuard permission="canViewAccounting"><AccountingDashboard /></RoleGuard></LayoutWrapper>} />
      <Route path="/AccountingCashbook" element={<LayoutWrapper currentPageName="AccountingCashbook"><RoleGuard permission="canViewAccountingCashbook"><AccountingCashbook /></RoleGuard></LayoutWrapper>} />
      <Route path="/AccountingReceipts" element={<LayoutWrapper currentPageName="AccountingReceipts"><RoleGuard permission="canViewAccountingReceipts"><AccountingReceipts /></RoleGuard></LayoutWrapper>} />
      <Route path="/AccountingReceiptStats" element={<LayoutWrapper currentPageName="AccountingReceiptStats"><RoleGuard permission="canViewAccountingCashbook"><AccountingReceiptStats /></RoleGuard></LayoutWrapper>} />
      <Route path="/AccountingPayables" element={<LayoutWrapper currentPageName="AccountingPayables"><RoleGuard permission="canViewAccountingCreditors"><AccountingPayables /></RoleGuard></LayoutWrapper>} />
      <Route path="/AccountingCreditors" element={<Navigate to="/AccountingPayables" replace />} />
      <Route path="/ExternalBusiness" element={<LayoutWrapper currentPageName="ExternalBusiness"><RoleGuard permission="canViewAccounting"><ExternalBusiness /></RoleGuard></LayoutWrapper>} />
      <Route path="/AccountingExport" element={<LayoutWrapper currentPageName="AccountingExport"><RoleGuard permission="canExportAccounting"><AccountingExport /></RoleGuard></LayoutWrapper>} />
      <Route path="/AccountingFixedCosts" element={<LayoutWrapper currentPageName="AccountingFixedCosts"><RoleGuard permission="canViewAccounting"><AccountingFixedCosts /></RoleGuard></LayoutWrapper>} />
      <Route path="/AccountingLiabilities" element={<Navigate to="/AccountingPayables" replace />} />
      <Route path="/AccountingBank" element={<LayoutWrapper currentPageName="AccountingBank"><RoleGuard permission="canViewAccounting"><AccountingBank /></RoleGuard></LayoutWrapper>} />

      {/* Catch-all */}
      <Route path="/ExternalJobs" element={<LayoutWrapper currentPageName="ExternalJobs"><RoleGuard permission="canViewEvents"><ExternalJobs /></RoleGuard></LayoutWrapper>} />
      <Route path="/TeamHub" element={<LayoutWrapper currentPageName="TeamHub"><RoleGuard permission="canViewShifts"><TeamHub /></RoleGuard></LayoutWrapper>} />

      <Route path="/MenuReview" element={<LayoutWrapper currentPageName="MenuReview"><RoleGuard permission="canViewDrinkMenu"><MenuReview /></RoleGuard></LayoutWrapper>} />
      <Route path="/LieferscheinScanner" element={<LayoutWrapper currentPageName="LieferscheinScanner"><RoleGuard permission="canViewWarehouse"><LieferscheinScanner /></RoleGuard></LayoutWrapper>} />
      <Route path="/Storage" element={<LayoutWrapper currentPageName="Storage"><RoleGuard permission="canViewWarehouse"><Storage /></RoleGuard></LayoutWrapper>} />
      <Route path="/BetriebHub" element={<LayoutWrapper currentPageName="BetriebHub"><RoleGuard permission="canViewReservations"><BetriebHub /></RoleGuard></LayoutWrapper>} />
      {/* Zuverdienst: Zugang regelt die Seite selbst (Manager + CompanyInfo.zuverdienst_employee_id) */}
      <Route path="/Zuverdienst" element={<LayoutWrapper currentPageName="Zuverdienst"><Zuverdienst /></LayoutWrapper>} />
      <Route path="/GuestHub" element={<LayoutWrapper currentPageName="GuestHub"><RoleGuard permission="canViewReservations"><GuestHub /></RoleGuard></LayoutWrapper>} />
      <Route path="/ReserviertSchilder" element={<LayoutWrapper currentPageName="GuestHub"><RoleGuard permission="canViewReservations"><ReserviertSchilder /></RoleGuard></LayoutWrapper>} />
      {/* Gäste-Anfragen — Eingang der Gästeseite (Wusa-Bestellungen + Reservierungen) */}
      <Route path="/GaesteAnfragen" element={<LayoutWrapper currentPageName="GaesteAnfragen"><RoleGuard permission="canViewReservations"><GaesteAnfragen /></RoleGuard></LayoutWrapper>} />
      {/* Reservierungsanfragen der Gästeseite — nur Manager/Admin */}
      <Route path="/ReservationRequests" element={<LayoutWrapper currentPageName="ReservationRequests"><RoleGuard permission="isManager"><ReservationRequests /></RoleGuard></LayoutWrapper>} />
      <Route path="/Display" element={<Display />} />
      <Route path="/DisplayManager" element={<Navigate to="/Events" replace />} />
      <Route path="/ShiftSwaps" element={<Navigate to="/MyShifts" replace />} />
      <Route path="/incidents" element={<LayoutWrapper currentPageName="Incidents"><RoleGuard permission="canReportIncident"><Incidents /></RoleGuard></LayoutWrapper>} />
      <Route path="/incidents/:id" element={<LayoutWrapper currentPageName="IncidentDetail"><RoleGuard permission="isManager"><IncidentDetail /></RoleGuard></LayoutWrapper>} />
      {/* Reibungs-Log — Auswertung nur für Manager (gleicher Guard wie Offene Posten) */}
      <Route path="/Reibung" element={<LayoutWrapper currentPageName="Reibung"><RoleGuard permission="canViewAccountingCreditors"><Reibung /></RoleGuard></LayoutWrapper>} />
      <Route path="*" element={<PageNotFound />} />
    </Routes>

    {/* Consent Dialog */}
    <ConsentDialog
      open={needsNewConsent}
      onConsent={saveConsent}
      isLoading={isConsentLoading}
    />
    </>
  );
}


// Vollbild-Display — Auth ohne Layout-Wrapper
const DisplayFullscreen = () => {
  const { currentUser, isLoadingAuth } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!isLoadingAuth && !currentUser) navigate('/login');
  }, [isLoadingAuth, currentUser]);
  if (isLoadingAuth) return null;
  return <Display />;
};

// Redirect-Komponente für alte /PublicDrinkMenu-Links (bereits gedruckte QR-Codes).
// Leitet inkl. Query-String auf die neue SAVO Lounge Website weiter.
function PublicDrinkMenuRedirect() {
  useEffect(() => {
    const qs = window.location.search || '';
    window.location.replace(`https://savo-lounge-live.base44.app/getraenke${qs}`);
  }, []);
  return null;
}

function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <NavigationTracker />
          <OneSignalClickHandler />
          <Routes>
            {/* Public pages (NO auth check, rendered outside AuthenticatedApp) */}
            {/* /PublicDrinkMenu wurde auf die neue SAVO Lounge Website umgestellt.
                Redirect (inkl. Query-Params) erhält bereits gedruckte QR-Codes. */}
            <Route path="/PublicDrinkMenu" element={<PublicDrinkMenuRedirect />} />
            <Route path="/Event/:id" element={<EventLanding />} />
            <Route path="/StorageLocationScan/:id" element={<PublicPages.StorageLocationScan />} />

            {/* All authenticated pages */}
            <Route path="*" element={<AuthenticatedApp />} />
          </Routes>
        </Router>
        <Toaster />
        <SonnerToaster />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App