import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import RegisterCompanyPage from './pages/RegisterCompanyPage';
import ConfirmationPage from './pages/public/ConfirmationPage';
import SignContractPage from './pages/public/SignContractPage';
import SignVoucherPage from './pages/public/SignVoucherPage';
import SignHseqRecordPage from './pages/public/SignHseqRecordPage';
import PlatformAdminLoginPage from './pages/platformAdmin/PlatformAdminLoginPage';
import PlatformAdminDashboardPage from './pages/platformAdmin/PlatformAdminDashboardPage';
import ProjectsListPage from './pages/ProjectsListPage';
import ProjectLayout from './pages/ProjectLayout';

import ContractualPage from './pages/contractual/ContractualPage';

import ExecutionLayout from './pages/execution/ExecutionLayout';
import ExecutionDashboardPage from './pages/execution/ExecutionDashboardPage';
import MinutesPage from './pages/execution/MinutesPage';
import MilestonesPage from './pages/execution/MilestonesPage';
import BudgetPage from './pages/execution/BudgetPage';
import ProgressPage from './pages/execution/ProgressPage';
import SchedulePage from './pages/execution/SchedulePage';
import PurchaseOrdersPage from './pages/execution/PurchaseOrdersPage';

import PersonnelListPage from './pages/personnel/PersonnelListPage';
import EmployeeDetailPage from './pages/personnel/EmployeeDetailPage';
import PersonnelLayout from './pages/personnel/PersonnelLayout';
import PersonnelComingSoonPage from './pages/personnel/PersonnelComingSoonPage';
import PersonnelHomePage from './pages/personnel/PersonnelHomePage';
import PersonnelSettingsPage from './pages/personnel/PersonnelSettingsPage';
import PositionsPage from './pages/personnel/PositionsPage';

import HseqLayout from './pages/hseq/HseqLayout';
import HseqTemplatesPage from './pages/hseq/HseqTemplatesPage';
import HseqGeneralRecordsPage from './pages/hseq/HseqGeneralRecordsPage';
import HseqAlertsPage from './pages/hseq/HseqAlertsPage';
import HseqLegalRequirementsPage from './pages/hseq/HseqLegalRequirementsPage';
import HseqReportsPage from './pages/hseq/HseqReportsPage';
import ProjectHseqPage from './pages/hseq/ProjectHseqPage';

import ExpensesPage from './pages/expenses/ExpensesPage';
import DeliveryFinalPage from './pages/delivery/DeliveryFinalPage';
import ProjectPaymentsPage from './pages/payments/ProjectPaymentsPage';
import ReportsPage from './pages/reports/ReportsPage';
import ClientReportPreviewPage from './pages/reports/ClientReportPreviewPage';

import QuotationsListPage from './pages/quotations/QuotationsListPage';
import QuotationDetailPage from './pages/quotations/QuotationDetailPage';
import PriceBookPage from './pages/quotations/PriceBookPage';
import ApuPage from './pages/quotations/ApuPage';

import SuppliersPage from './pages/thirdparties/SuppliersPage';
import ClientsPage from './pages/thirdparties/ClientsPage';

import PurchaseOrdersMenuPage from './pages/purchaseorders/PurchaseOrdersMenuPage';

import MarketStudiesPage from './pages/marketstudy/MarketStudiesPage';
import MarketStudyDetailPage from './pages/marketstudy/MarketStudyDetailPage';

import CashBoxesPage from './pages/cashboxes/CashBoxesPage';

import InventoryLayout from './pages/inventory/InventoryLayout';
import InventoryCatalogPage from './pages/inventory/InventoryCatalogPage';
import InventoryCheckoutsPage from './pages/inventory/InventoryCheckoutsPage';

import MaterialsInventoryLayout from './pages/materials/MaterialsInventoryLayout';
import MaterialStockPage from './pages/materials/MaterialStockPage';
import WarehousesPage from './pages/materials/WarehousesPage';
import MaterialCatalogPage from './pages/materials/MaterialCatalogPage';
import MaterialCategoriesPage from './pages/materials/MaterialCategoriesPage';
import MaterialTransfersPage from './pages/materials/MaterialTransfersPage';
import MaterialIssuesPage from './pages/materials/MaterialIssuesPage';
import MaterialReturnsPage from './pages/materials/MaterialReturnsPage';
import MaterialKardexPage from './pages/materials/MaterialKardexPage';
import ProjectMaterialAnalysisPage from './pages/materials/ProjectMaterialAnalysisPage';
import SignMaterialPage from './pages/public/SignMaterialPage';

import AdminLayout from './pages/admin/AdminLayout';
import UsersPage from './pages/admin/UsersPage';
import RolesPage from './pages/admin/RolesPage';
import LaborParametersPage from './pages/admin/LaborParametersPage';
import WithholdingTypesPage from './pages/admin/WithholdingTypesPage';
import AdminExpenseCategoriesPage from './pages/admin/AdminExpenseCategoriesPage';
import LeaveTypesPage from './pages/admin/LeaveTypesPage';
import PublicHolidaysPage from './pages/admin/PublicHolidaysPage';
import CompanySettingsPage from './pages/admin/CompanySettingsPage';
import ConsortiumsPage from './pages/admin/ConsortiumsPage';

import AdminExpenseReportPage from './pages/expenses/AdminExpenseReportPage';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
      <Route path="/register-company" element={<RegisterCompanyPage />} />
      <Route path="/confirm/:token" element={<ConfirmationPage />} />
      <Route path="/sign-contract/:token" element={<SignContractPage />} />
      <Route path="/sign-voucher/:token" element={<SignVoucherPage />} />
      <Route path="/sign-hseq/:token" element={<SignHseqRecordPage />} />
      <Route path="/sign-material/:token" element={<SignMaterialPage />} />
      <Route path="/platform-admin/login" element={<PlatformAdminLoginPage />} />
      <Route path="/platform-admin" element={<PlatformAdminDashboardPage />} />

      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<ProjectsListPage />} />

        <Route path="quotations" element={<QuotationsListPage />} />
        <Route path="quotations/:id" element={<QuotationDetailPage />} />
        <Route path="price-book" element={<PriceBookPage />} />
        <Route path="apus" element={<ApuPage />} />
        <Route path="suppliers" element={<SuppliersPage />} />
        <Route path="clients" element={<ClientsPage />} />
        <Route path="third-parties" element={<Navigate to="/suppliers" replace />} />

        <Route path="purchase-orders" element={<ProtectedRoute module="ordenes_compra" action="view"><PurchaseOrdersMenuPage /></ProtectedRoute>} />
        <Route path="market-studies" element={<ProtectedRoute feature="estudio_mercado" module="estudio_mercado" action="view"><MarketStudiesPage /></ProtectedRoute>} />
        <Route path="market-studies/:studyId" element={<ProtectedRoute feature="estudio_mercado" module="estudio_mercado" action="view"><MarketStudyDetailPage /></ProtectedRoute>} />
        <Route path="expenses" element={<ProtectedRoute module="gastos" action="view"><ExpensesPage /></ProtectedRoute>} />
        <Route path="expenses/admin-report" element={<ProtectedRoute module="gastos_admin" action="view"><AdminExpenseReportPage /></ProtectedRoute>} />
        <Route path="cash-boxes" element={<ProtectedRoute module="cajas" action="view"><CashBoxesPage /></ProtectedRoute>} />

        <Route path="personnel" element={<ProtectedRoute module="personal" action="view"><PersonnelLayout /></ProtectedRoute>}>
          <Route index element={<Navigate to="home" replace />} />
          <Route path="home" element={<PersonnelHomePage />} />
          <Route path="workers" element={<PersonnelListPage />} />
          <Route path="attendance" element={<PersonnelComingSoonPage phaseKey="attendance" />} />
          <Route path="payroll" element={<PersonnelComingSoonPage phaseKey="payroll" />} />
          <Route path="compliance" element={<PersonnelComingSoonPage phaseKey="compliance" />} />
          <Route path="reports" element={<PersonnelComingSoonPage phaseKey="reports" />} />
          <Route path="settings" element={<PersonnelSettingsPage />} />
        </Route>
        <Route path="personnel/:employeeId" element={<ProtectedRoute module="personal" action="view"><EmployeeDetailPage /></ProtectedRoute>} />
        <Route path="personnel/positions" element={<ProtectedRoute module="personal" action="view"><PositionsPage /></ProtectedRoute>} />

        <Route path="hseq" element={<ProtectedRoute module="hseq" action="view"><HseqLayout /></ProtectedRoute>}>
          <Route index element={<Navigate to="records" replace />} />
          <Route path="records" element={<HseqGeneralRecordsPage />} />
          <Route path="alerts" element={<HseqAlertsPage />} />
          <Route path="legal-requirements" element={<HseqLegalRequirementsPage />} />
          <Route path="reports" element={<HseqReportsPage />} />
          <Route path="templates" element={<HseqTemplatesPage />} />
        </Route>

        <Route path="inventory" element={<ProtectedRoute module="inventario" action="view"><InventoryLayout /></ProtectedRoute>}>
          <Route index element={<Navigate to="catalog" replace />} />
          <Route path="catalog" element={<InventoryCatalogPage />} />
          <Route path="checkouts" element={<InventoryCheckoutsPage />} />
        </Route>

        <Route path="materials-inventory" element={<ProtectedRoute module="inventario_materiales" action="view"><MaterialsInventoryLayout /></ProtectedRoute>}>
          <Route index element={<Navigate to="stock" replace />} />
          <Route path="stock" element={<MaterialStockPage />} />
          <Route path="transfers" element={<MaterialTransfersPage />} />
          <Route path="issues" element={<MaterialIssuesPage />} />
          <Route path="returns" element={<MaterialReturnsPage />} />
          <Route path="kardex" element={<MaterialKardexPage />} />
          <Route path="warehouses" element={<WarehousesPage />} />
          <Route path="catalog" element={<MaterialCatalogPage />} />
          <Route path="categories" element={<MaterialCategoriesPage />} />
        </Route>

        <Route path="admin" element={<ProtectedRoute module="admin" action="view"><AdminLayout /></ProtectedRoute>}>
          <Route index element={<Navigate to="users" replace />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="roles" element={<RolesPage />} />
          <Route path="labor-parameters" element={<LaborParametersPage />} />
          <Route path="withholding-types" element={<WithholdingTypesPage />} />
          <Route path="admin-expense-categories" element={<AdminExpenseCategoriesPage />} />
          <Route path="leave-types" element={<LeaveTypesPage />} />
          <Route path="public-holidays" element={<PublicHolidaysPage />} />
          <Route path="company" element={<CompanySettingsPage />} />
          <Route path="consortiums" element={<ConsortiumsPage />} />
        </Route>

        <Route path="projects/:projectId" element={<ProjectLayout />}>
          <Route index element={<Navigate to="contractual" replace />} />
          <Route path="contractual" element={<ContractualPage />} />

          <Route path="execution" element={<ExecutionLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<ExecutionDashboardPage />} />
            <Route path="minutes" element={<MinutesPage />} />
            <Route path="milestones" element={<MilestonesPage />} />
            <Route path="budget" element={<BudgetPage />} />
            <Route path="progress" element={<ProgressPage />} />
            <Route path="schedule" element={<SchedulePage />} />
            <Route path="purchase-orders" element={<PurchaseOrdersPage />} />
          </Route>

          <Route path="personnel" element={<PersonnelListPage />} />
          <Route path="personnel/:employeeId" element={<EmployeeDetailPage />} />

          <Route path="hseq" element={<ProtectedRoute module="hseq" action="view"><ProjectHseqPage /></ProtectedRoute>} />

          <Route path="expenses" element={<ExpensesPage />} />
          <Route path="delivery" element={<DeliveryFinalPage />} />
          <Route path="payments" element={<ProjectPaymentsPage />} />
          <Route path="market-study" element={<ProtectedRoute feature="estudio_mercado" module="estudio_mercado" action="view"><MarketStudiesPage /></ProtectedRoute>} />
          <Route path="market-study/:studyId" element={<ProtectedRoute feature="estudio_mercado" module="estudio_mercado" action="view"><MarketStudyDetailPage /></ProtectedRoute>} />
          <Route path="materials" element={<ProtectedRoute module="inventario_materiales" action="view"><ProjectMaterialAnalysisPage /></ProtectedRoute>} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="reports/client-preview" element={<ClientReportPreviewPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
