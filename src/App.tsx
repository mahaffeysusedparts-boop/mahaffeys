import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate, useSearchParams, useLocation } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import { LoadingSpinner } from "./components/layout/LoadingSpinner";
import { AppErrorBoundary } from "./components/common/AppErrorBoundary";
import { OfflineBanner } from "./components/layout/OfflineBanner";
import { LocalPreviewBanner } from "./components/layout/LocalPreviewBanner";
import { MobileQuickActions } from "./components/layout/MobileQuickActions";
import "./print.css";

const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const OfficeTvPage = lazy(() => import("./pages/OfficeTvPage"));
const IntakePage = lazy(() => import("./pages/IntakePage"));
const BinInspectionPage = lazy(() => import("./pages/BinInspectionPage"));
const MaterialBinsPage = lazy(() => import("./pages/MaterialBinsPage"));
const MaterialBinPage = lazy(() => import("./pages/MaterialBinPage"));
const MaterialBinPrintPage = lazy(() => import("./pages/MaterialBinPrintPage"));
const PublicInventoryPage = lazy(() => import("./pages/PublicInventoryPage"));
const PublicVehicleDetailPage = lazy(() => import("./pages/PublicVehicleDetailPage"));
function RetiredVehiclesRedirect() {
  const [params] = useSearchParams();
  const vin = params.get("vin");
  if (vin) return <Navigate to={`/inventory/vehicle/${encodeURIComponent(vin)}`} replace />;
  const search = params.get("search");
  if (search) return <Navigate to={`/inventory?search=${encodeURIComponent(search)}`} replace />;
  return <Navigate to="/inventory" replace />;
}
const PublicPartsPricesPage = lazy(() => import('./pages/PublicPartsPricesPage'));
const TicketsPage = lazy(() => import("./pages/TicketsPage"));
const WeightTicketsPage = lazy(() => import("./pages/WeightTicketsPage"));
const CustomersPage = lazy(() => import("./pages/CustomersPage"));
const LeadsPage = lazy(() => import("./pages/LeadsPage"));
const CompliancePage = lazy(() =>
  import("./pages/CompliancePage").then((module) => ({ default: module.CompliancePage })),
);
const ContainersPage = lazy(() => import("./pages/ContainersPage"));
const CashDrawerPage = lazy(() => import("./pages/CashDrawerPage"));
const YardMapPage = lazy(() => import("./pages/YardMapPage"));
const PullAPartPage = lazy(() => import("./pages/PullAPartPage"));
const VehicleRecordPage = lazy(() => import("./pages/VehicleRecordPage"));
const CamerasPage = lazy(() => import("./pages/CamerasPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const CustomerSignupPage = lazy(() => import("./pages/CustomerSignupPage"));
const CustomerLoginPage = lazy(() => import("./pages/CustomerLoginPage"));
const CustomerPortalPage = lazy(() => import("./pages/CustomerPortalPage"));
const CustomerClaimPage = lazy(() => import("./pages/CustomerClaimPage"));
const PendingApprovalPage = lazy(() => import("./pages/PendingApprovalPage"));
const ShipmentsPage = lazy(() => import("./pages/ShipmentsPage"));
const CopartPage = lazy(() => import("./pages/CopartPage"));
const TeamOpsPage = lazy(() => import("./pages/TeamOpsPage"));
const EmployeeProfilePage = lazy(() => import("./pages/EmployeeProfilePage"));
const OperationsPage = lazy(() => import("./pages/OperationsPage"));
const FleetPage = lazy(() => import("./pages/FleetPage"));
const MachinePage = lazy(() => import("./pages/MachinePage"));
const LearnPage = lazy(() => import("./pages/LearnPage"));
const WorkspacePage = lazy(() => import("./pages/WorkspacePage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

function StaffChrome() {
  const location = useLocation();
  if (location.pathname === "/tv") return null;
  return (
    <div className="staff-chrome">
      <LocalPreviewBanner />
      <OfflineBanner />
    </div>
  );
}

function StaffQuickActions() {
  const location = useLocation();
  if (location.pathname === "/tv") return null;
  return <MobileQuickActions />;
}

/** Wraps a page in the error boundary + role-aware protected route. */
function guarded(page: React.ReactNode, pageKey?: Parameters<typeof ProtectedRoute>[0]["page"], requireAdmin = false) {
  return (
    <AppErrorBoundary>
      <ProtectedRoute page={pageKey} requireAdmin={requireAdmin}>
        {page}
      </ProtectedRoute>
    </AppErrorBoundary>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner position="top-right" />
        <BrowserRouter>
          <div className="app-status-bar-fill" aria-hidden="true" />
          <StaffChrome />
          <Suspense fallback={<LoadingSpinner />}>
            <Routes>
              {/* PUBLIC AUTH ROUTES */}
              <Route path="/setup" element={<LoginPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/pending-approval" element={<PendingApprovalPage />} />
              <Route path="/customer/signup" element={<CustomerSignupPage />} />
              <Route path="/customer/login" element={<CustomerLoginPage />} />
              <Route path="/customer/portal" element={<CustomerPortalPage />} />
              <Route path="/customer/claim" element={<CustomerClaimPage />} />

              {/* PUBLIC YARD PARTS CATALOG EXCEPTION (Guest Accessible) */}
              <Route path="/inventory" element={<PublicInventoryPage />} />
              <Route path="/inventory/vehicle/:vin" element={<PublicVehicleDetailPage />} />
              <Route path="/vehicles" element={<RetiredVehiclesRedirect />} />
              <Route path="/parts-prices" element={<PublicPartsPricesPage />} />

              {/* PROTECTED WORKSTATION ROUTES - Wrapped with Error Boundary */}
              <Route path="/" element={guarded(<DashboardPage />, "dashboard")} />
              <Route path="/dashboard" element={guarded(<DashboardPage />, "dashboard")} />
              <Route path="/tv" element={guarded(<OfficeTvPage />, "office-tv")} />
              <Route path="/intake" element={guarded(<IntakePage />, "intake")} />
              <Route path="/bin-inspection" element={guarded(<BinInspectionPage />, "bin-inspection")} />
              <Route path="/bins" element={guarded(<MaterialBinsPage />, "bins")} />
              <Route path="/bins/print" element={guarded(<MaterialBinPrintPage />, "bins")} />
              <Route path="/bins/:code" element={guarded(<MaterialBinPage />)} />
              <Route path="/pull-a-part" element={guarded(<PullAPartPage />, "pull-a-part")} />
              <Route path="/yard-vehicles/:id" element={guarded(<VehicleRecordPage />, "pull-a-part")} />
              <Route path="/compliance" element={guarded(<CompliancePage />, "compliance")} />
              <Route path="/cameras" element={guarded(<CamerasPage />, "cameras")} />
              <Route path="/tickets" element={guarded(<TicketsPage />, "tickets")} />
              <Route path="/weight-tickets" element={guarded(<WeightTicketsPage />, "tickets")} />
              <Route path="/pricing" element={guarded(<WorkspacePage kind="pricing" />, "pricing")} />
              <Route path="/containers" element={guarded(<ContainersPage />, "containers")} />
              <Route path="/cash-drawer" element={guarded(<CashDrawerPage />, "cash-drawer")} />
              <Route path="/yard-map" element={guarded(<YardMapPage />, "yard-map")} />
              <Route path="/customers" element={guarded(<CustomersPage />, "customers")} />
              <Route path="/leads" element={guarded(<LeadsPage />, "leads")} />
              <Route path="/users" element={guarded(<Navigate to="/settings?section=users" replace />, "users", true)} />
              <Route path="/system-status" element={guarded(<Navigate to="/analytics?section=health" replace />, "system-status")} />
              <Route path="/server-admin" element={guarded(<Navigate to="/settings?section=server" replace />, "server-admin", true)} />
              <Route path="/reports" element={guarded(<Navigate to="/analytics?section=reports" replace />, "reports")} />
              <Route path="/scale-log" element={guarded(<Navigate to="/analytics?section=scales" replace />, "scale-log")} />
              <Route path="/operations" element={guarded(<OperationsPage />, "operations")} />
              <Route path="/operations-review" element={guarded(<Navigate to="/analytics?section=operations" replace />, "operations-review")} />
              <Route path="/shipments" element={guarded(<ShipmentsPage />, "shipments")} />
              <Route path="/copart" element={guarded(<CopartPage />, "copart")} />
              <Route path="/team" element={guarded(<TeamOpsPage />, "team")} />
              <Route path="/team/employees/:employeeId" element={guarded(<EmployeeProfilePage />, "team")} />
              <Route path="/fleet" element={guarded(<FleetPage />, "fleet")} />
              <Route path="/fleet/:equipmentId" element={guarded(<MachinePage />, "fleet")} />
              <Route path="/learn" element={guarded(<LearnPage />, "learn")} />
              <Route path="/learn/:resourceId" element={guarded(<LearnPage />, "learn")} />
              <Route path="/settings" element={guarded(<WorkspacePage kind="settings" />, undefined)} />
              <Route path="/analytics" element={guarded(<WorkspacePage kind="analytics" />, undefined)} />

              {/* CATCH-ALL 404 */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
          <StaffQuickActions />
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
