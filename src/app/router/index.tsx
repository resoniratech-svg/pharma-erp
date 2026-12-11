import { useEffect } from 'react';
import ErrorBoundary from '../components/ErrorBoundary';
import { createBrowserRouter, Navigate } from 'react-router';
import { MainLayout } from '../layouts/MainLayout';
import App from '../../App';
import LandingPage from '../../pages/LandingPage';
import WorkspaceSelection from '../../pages/WorkspaceSelection';
import LoginPage from '../../pages/LoginPage';
import CentralLogin from '../../pages/CentralLogin';

// Sales Hierarchy Modules
import NationalSalesHeadDashboard from '../../modules/national-sales-head/Dashboard';
import NSMRSMManagement from '../../modules/national-sales-head/RSMManagement';
import NSMTargetPlanning from '../../modules/national-sales-head/TargetPlanning';
import NSMStatePerformance from '../../modules/national-sales-head/StatePerformance';
import NSMTeamPerformance from '../../modules/national-sales-head/TeamPerformance';
import NSMTeamVisits from '../../modules/national-sales-head/TeamVisits';
import NSMAttendance from '../../modules/national-sales-head/Attendance';


import RegionalSalesManagerDashboard from '../../modules/regional-sales-manager/Dashboard';
import RSMASMManagement from '../../modules/regional-sales-manager/ASMManagement';
import RSMTargetAllocation from '../../modules/regional-sales-manager/TargetAllocation';
import RSMTeamPerformance from '../../modules/regional-sales-manager/TeamPerformance';
import RSMRegionalPerformance from '../../modules/regional-sales-manager/RegionalPerformance';
import RSMTeamVisits from '../../modules/regional-sales-manager/TeamVisits';
import RSMAttendance from '../../modules/regional-sales-manager/Attendance';
import RSMDistributorManagement from '../../modules/regional-sales-manager/DistributorManagement';


import AreaSalesManagerDashboard from '../../modules/area-sales-manager/Dashboard';
import ASMMrManagement from '../../modules/area-sales-manager/MrManagement';
import ASMTargetAchievement from '../../modules/area-sales-manager/TargetAchievement';
import ASMTargetAllocation from '../../modules/area-sales-manager/TargetAllocation';
import ASMDailyActivities from '../../modules/area-sales-manager/DailyActivities';
import ASMTourPlanning from '../../modules/area-sales-manager/TourPlanning';
import ASMAttendance from '../../modules/area-sales-manager/Attendance';
// Products Module
import ProductMaster from '../../modules/products/ProductMaster';
import ManufacturerManagement from '../../modules/products/ManufacturerManagement';
import HSNMaster from '../../modules/products/HSNMaster';
import BatchManagement from '../../modules/products/BatchManagement';
import ExpiryTracking from '../../modules/products/ExpiryTracking';
import MRPManagement from '../../modules/products/MRPManagement';
import PricingManagement from '../../modules/products/PricingManagement';
import GSTManagement from '../../modules/products/GSTManagement';
import BarcodeManagement from '../../modules/products/BarcodeManagement';
import CompositionManagement from '../../modules/products/CompositionManagement';
import PackingTypeManagement from '../../modules/products/PackingTypeManagement';
import SchemeManagement from '../../modules/products/SchemeManagement';

// Inventory Module
import WarehouseMaster from '../../modules/inventory/WarehouseMaster';
import InventoryOverview from '../../modules/inventory/InventoryOverview';
import MultiLocationStock from '../../modules/inventory/MultiLocationStock';
import BatchWiseStockTracking from '../../modules/inventory/BatchWiseStockTracking';
import InwardStock from '../../modules/inventory/InwardStock';
import OutwardStock from '../../modules/inventory/OutwardStock';
import WarehouseTransfer from '../../modules/inventory/WarehouseTransfer';
import DeadStock from '../../modules/inventory/DeadStock';
import ExpiryStock from '../../modules/inventory/ExpiryStock';
import LowStockAlerts from '../../modules/inventory/LowStockAlerts';

// Warehouse Module
import DispatchManagement from '../../modules/warehouse/DispatchManagement';
import TransportChallans from '../../modules/warehouse/TransportChallans';
import LRTracking from '../../modules/warehouse/LRTracking';
import WarehouseTransferTracking from '../../modules/warehouse/WarehouseTransferTracking';
import DeliveryTracking from '../../modules/warehouse/DeliveryTracking';
import DispatchReports from '../../modules/warehouse/DispatchReports';

// Distributors Module
import DistributorMaster from '../../modules/distributors/DistributorMaster';
import DistributorList from '../../modules/distributors/DistributorList';
import DistributorProductCatalog from '../../modules/distributors/ProductCatalog';
import CurrentStock from '../../modules/distributors/CurrentStock';
import AdminDistributorOrders from '../../modules/distributors/DistributorOrders';
import DistributorOrders from '../../modules/distributors/Orders';
import DistributorReorders from '../../modules/distributors/Reorders';
import DistributorRetailerOrders from '../../modules/distributors/RetailerOrders';
import OrderHistory from '../../modules/distributors/OrderHistory';
import OutstandingTracking from '../../modules/distributors/OutstandingTracking';
import Ledgers from '../../modules/distributors/Ledgers';
import InvoiceDownload from '../../modules/distributors/InvoiceDownload';
import DistributorSchemes from '../../modules/distributors/Schemes';
import DispatchTracking from '../../modules/distributors/DispatchTracking';
import DistributorCreditNotes from '../../modules/distributors/CreditNotes';

// Retailers Module
import RetailerMaster from '../../modules/retailers/RetailerMaster';
import RetailerList from '../../modules/retailers/RetailerList';
import ProductCatalog from '../../modules/retailers/ProductCatalog';
import RetailerOffers from '../../modules/retailers/Offers';
import SchemeVisibility from '../../modules/retailers/SchemeVisibility';
import RetailerOrders from '../../modules/retailers/Orders';
import Reorders from '../../modules/retailers/Reorders';
import RetailerCurrentStock from '../../modules/retailers/CurrentStock';
import RetailerInvoices from '../../modules/retailers/Invoices';
import Payments from '../../modules/retailers/Payments';
import RetailerCreditNotes from '../../modules/retailers/CreditNotes';

// Billing Module
import GSTBilling from '../../modules/billing/GSTBilling';
import EInvoice from '../../modules/billing/EInvoice';
import EWayBill from '../../modules/billing/EWayBill';
import BarcodeBilling from '../../modules/billing/BarcodeBilling';
import CreditNotes from '../../modules/billing/CreditNotes';

// MR Module
import MRDashboard from '../../modules/mr/MRDashboard';
import MyTargets from '../../modules/mr/MyTargets';
import DoctorVisits from '../../modules/mr/DoctorVisits';
import ChemistVisits from '../../modules/mr/ChemistVisits';
import StockistVisits from '../../modules/mr/StockistVisits';
import OrderBooking from '../../modules/mr/OrderBooking';
import DailyReports from '../../modules/mr/DailyReports';
import TargetTracking from '../../modules/mr/TargetTracking';
import TourPlanning from '../../modules/mr/TourPlanning';
import Meetings from '../../modules/mr/Meetings';
import ActivityTracking from '../../modules/mr/ActivityTracking';

// GPS Module
import Attendance from '../../modules/gps/Attendance';
import CheckIn from '../../modules/gps/CheckIn';
import CheckOut from '../../modules/gps/CheckOut';
import RouteHistory from '../../modules/gps/RouteHistory';
import TerritoryTracking from '../../modules/gps/TerritoryTracking';
import LocationTracking from '../../modules/gps/LocationTracking';
import GeoTaggedDoctorVisits from '../../modules/gps/GeoTaggedDoctorVisits';
import GeoTaggedChemistVisits from '../../modules/gps/GeoTaggedChemistVisits';
import MeetingLocationTracking from '../../modules/gps/MeetingLocationTracking';

// CRM Module
import Leads from '../../modules/crm/Leads';
  import AssignedLeads from '../../modules/crm/AssignedLeads';
import LeadAssignment from '../../modules/crm/LeadAssignment';
import LeadPipelineTracking from '../../modules/crm/LeadPipelineTracking';
import LeadConversionTracking from '../../modules/crm/LeadConversionTracking';
import FollowUps from '../../modules/crm/FollowUps';
import CRMMeetings from '../../modules/crm/Meetings';
import Activities from '../../modules/crm/Activities';
import DoctorCRM from '../../modules/crm/DoctorCRM';
import DistributorCRM from '../../modules/crm/DistributorCRM';
import SalesPipeline from '../../modules/crm/SalesPipeline';

// Export Operations Module
import ExportDashboard from '../../modules/exports/ExportDashboard';
import CurrencyAndPricing from '../../modules/exports/CurrencyAndPricing';
import ExportCustomers from '../../modules/exports/ExportCustomers';
import ExportOrders from '../../modules/exports/ExportOrders';
import ShippingAndDocs from '../../modules/exports/ShippingAndDocs';

// Finance Module
import Ledger from '../../modules/finance/Ledger';
import CashBook from '../../modules/finance/CashBook';
import BankBook from '../../modules/finance/BankBook';
import JournalBook from '../../modules/finance/JournalBook';
import TrialBalance from '../../modules/finance/TrialBalance';
import ProfitLoss from '../../modules/finance/ProfitLoss';
import BalanceSheet from '../../modules/finance/BalanceSheet';
import GSTReports from '../../modules/finance/GSTReports';
import HelpSupport from '../../pages/HelpSupport';
import ChangePassword from '../../pages/ChangePassword';
import MyProfile from '../../pages/MyProfile';

// Notifications Module
import PaymentAlerts from '../../modules/notifications/PaymentAlerts';
import MeetingReminders from '../../modules/notifications/MeetingReminders';
import FollowUpReminders from '../../modules/notifications/FollowUpReminders';
import ExpiryAlerts from '../../modules/notifications/ExpiryAlerts';
import ReorderAlerts from '../../modules/notifications/ReorderAlerts';
import DispatchAlerts from '../../modules/notifications/DispatchAlerts';
import ActivityNotifications from '../../modules/notifications/ActivityNotifications';

// Settings Module
import ProfileSettings from '../../modules/settings/ProfileSettings';
import CompanySettings from '../../modules/settings/CompanySettings';
import BranchSettings from '../../modules/settings/BranchSettings';
import UserManagement from '../../modules/settings/UserManagement';
import RolesPermissions from '../../modules/settings/RolesPermissions';
import SystemSettings from '../../modules/settings/SystemSettings';

// Super Admin Module
import RoleBasedAccess from '../../modules/super-admin/RoleBasedAccess';
import AdminManagement from '../../modules/super-admin/AdminManagement';
import SalesOrganization from '../../modules/super-admin/sales-organization/SalesOrganization';
import AllIndiaSales from '../../modules/super-admin/AllIndiaSales';
import StatePerformance from '../../modules/super-admin/StatePerformance';
import ProductProfitability from '../../modules/super-admin/ProductProfitability';
import LiveStockMonitoring from '../../modules/super-admin/LiveStockMonitoring';
import PendingPaymentTracking from '../../modules/super-admin/PendingPaymentTracking';
import DispatchMonitoring from '../../modules/super-admin/DispatchMonitoring';
import FranchiseMonitoring from '../../modules/super-admin/FranchiseMonitoring';
import SuperAdminNotificationCenter from '../../modules/super-admin/NotificationCenter';
import UserActivityLogs from '../../modules/super-admin/UserActivityLogs';
import { ProtectedRoute } from '../../components/auth/ProtectedRoute';
import ResetPassword from '../../pages/ResetPassword';

import BrandManagement from '../../modules/products/BrandManagement';

const NoIndexRedirect = () => {
  useEffect(() => {
    let meta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const created = !meta;
    const previousContent = meta?.getAttribute('content') ?? null;

    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'robots';
      document.head.appendChild(meta);
    }
    meta.content = 'noindex, nofollow';

    return () => {
      if (!meta) return;
      if (created) {
        meta.remove();
      } else if (previousContent !== null) {
        meta.content = previousContent;
      }
    };
  }, []);

  return <Navigate to="/" replace />;
};

export const router = createBrowserRouter([
  {
    path: '/',
    element: <LandingPage />,
  },
  {
    path: '/workspace',
    element: <WorkspaceSelection />,
  },
  {
    path: '/auth',
    element: <CentralLogin />,
  },
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/reset-password',
    element: <ResetPassword />,
  },
  {
    path: '/workspace/dashboard',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        index: true,
        element: <App />,
      },
    ],
  },
  {
    path: '/workspace/national-sales-head',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        index: true,
        element: <NationalSalesHeadDashboard />,
      },
      {
        path: 'rsm-management',
        element: <NSMRSMManagement />,
      },
      {
        path: 'target-planning',
        element: <NSMTargetPlanning />,
      },
      {
        path: 'state-performance',
        element: <NSMStatePerformance />,
      },
      {
        path: 'team-performance',
        element: <NSMTeamPerformance />,
      },
      {
        path: 'team-visits',
        element: <NSMTeamVisits />,
      },
      {
        path: 'attendance',
        element: <NSMAttendance />,
      },
    ],
  },

  {
    path: '/workspace/regional-sales-manager',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        index: true,
        element: <RegionalSalesManagerDashboard />,
      },
      {
        path: 'asm-management',
        element: <RSMASMManagement />,
      },
      {
        path: 'target-allocation',
        element: <RSMTargetAllocation />,
      },
      {
        path: 'team-performance',
        element: <RSMTeamPerformance />,
      },
      {
        path: 'regional-performance',
        element: <RSMRegionalPerformance />,
      },
      {
        path: 'team-visits',
        element: <RSMTeamVisits />,
      },
      {
        path: 'attendance',
        element: <RSMAttendance />,
      },
      {
        path: 'distributor-management',
        element: <RSMDistributorManagement />,
      },
    ],
  },
  {
    path: '/workspace/area-sales-manager',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        index: true,
        element: <AreaSalesManagerDashboard />,
      },
      {
        path: 'mr-management',
        element: <ASMMrManagement />,
      },
      {
        path: 'target-achievement',
        element: <ASMTargetAchievement />,
      },
      {
        path: 'target-allocation',
        element: <ASMTargetAllocation />,
      },
      {
        path: 'daily-activities',
        element: <ASMDailyActivities />,
      },
      {
        path: 'tour-planning',
        element: <ASMTourPlanning />,
      },
      {
        path: 'attendance',
        element: <ASMAttendance />,
      },
    ],
  },
  {
    path: '/workspace/medical-representative',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        index: true,
        element: <MRDashboard />,
      },
    ],
  },
  {
    path: '/workspace/super-admin',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="Super Admin" />,
        children: [
          { path: 'role-based-access', element: <RoleBasedAccess /> },
          { path: 'admin-management', element: <AdminManagement /> },
          { path: 'sales-organization', element: <SalesOrganization /> },
          { path: 'all-india-sales', element: <AllIndiaSales /> },
          { path: 'state-performance', element: <StatePerformance /> },
          { path: 'product-profitability', element: <ProductProfitability /> },
          { path: 'live-stock-monitoring', element: <LiveStockMonitoring /> },
          { path: 'pending-payment-tracking', element: <PendingPaymentTracking /> },
          { path: 'dispatch-monitoring', element: <DispatchMonitoring /> },
          { path: 'franchise-monitoring', element: <FranchiseMonitoring /> },
          { path: 'notification-center', element: <SuperAdminNotificationCenter /> },
          { path: 'user-activity-logs', element: <UserActivityLogs /> },
        ],
      }
    ],
  },
  {
    path: '/workspace/products',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="Product Management" />,
        children: [
          { path: 'master', element: <ProductMaster /> },
          { path: 'manufacturers', element: <ManufacturerManagement /> },
          { path: 'brands', element: <BrandManagement /> },
          { path: 'hsn-master', element: <HSNMaster /> },
          { path: 'batches', element: <BatchManagement /> },
          { path: 'expiry-tracking', element: <ExpiryTracking /> },
          { path: 'mrp-management', element: <MRPManagement /> },
          { path: 'pricing', element: <PricingManagement /> },
          { path: 'gst', element: <GSTManagement /> },
          { path: 'barcodes', element: <BarcodeManagement /> },
          { path: 'compositions', element: <CompositionManagement /> },
          { path: 'packing-types', element: <PackingTypeManagement /> },
          { path: 'schemes', element: <SchemeManagement /> },
        ],
      }
    ],
  },
  {
    path: '/workspace/inventory',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      { index: true, element: <Navigate to="overview" replace /> },
      {
        element: <ProtectedRoute moduleLabel="Inventory & Warehouse Management" />,
        children: [
          { path: 'warehouse-master', element: <WarehouseMaster /> },
          { path: 'overview', element: <InventoryOverview /> },
          { path: 'batch-wise-stock-tracking', element: <BatchWiseStockTracking /> },
          { path: 'inward', element: <InwardStock /> },
          { path: 'outward', element: <OutwardStock /> },
          { path: 'transfer', element: <WarehouseTransfer /> },
          { path: 'multi-location', element: <MultiLocationStock /> },
          { path: 'dead-stock', element: <DeadStock /> },
          { path: 'expiry-stock', element: <ExpiryStock /> },
          { path: 'alerts', element: <LowStockAlerts /> },
        ],
      }
    ],
  },
  {
    path: '/workspace/warehouse',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="C&F Management" />,
        children: [
          { path: 'dispatch', element: <DispatchManagement /> },
          { path: 'challans', element: <TransportChallans /> },
          { path: 'lr-tracking', element: <LRTracking /> },
          { path: 'warehouse-transfer-tracking', element: <WarehouseTransferTracking /> },
          { path: 'delivery', element: <DeliveryTracking /> },
          { path: 'reports', element: <DispatchReports /> },
        ],
      }
    ],
  },
  {
    path: '/workspace/distributors',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="Distributor/Stockist Portal" />,
        children: [
          { path: 'master', element: <DistributorMaster /> },
          { path: 'list', element: <DistributorList /> },
          { path: 'product-catalog', element: <DistributorProductCatalog /> },
          { path: 'current-stock', element: <CurrentStock /> },
          { path: 'distributor-orders', element: <AdminDistributorOrders /> },
          { path: 'orders', element: <DistributorOrders /> },
          { path: 'reorders', element: <DistributorReorders /> },
          { path: 'retailer-orders', element: <DistributorRetailerOrders /> },
          { path: 'order-history', element: <OrderHistory /> },
          { path: 'outstanding', element: <OutstandingTracking /> },
          { path: 'ledgers', element: <Ledgers /> },
          { path: 'invoices', element: <InvoiceDownload /> },
          { path: 'schemes', element: <DistributorSchemes /> },
          { path: 'dispatch-tracking', element: <DispatchTracking /> },
          { path: 'credit-notes', element: <DistributorCreditNotes /> },
        ],
      }
    ],
  },
  {
    path: '/workspace/retailers',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="Retailer Ordering System" />,
        children: [
          { path: 'master', element: <RetailerMaster /> },
          { path: 'list', element: <RetailerList /> },
          { path: 'catalog', element: <ProductCatalog /> },
          { path: 'offers', element: <RetailerOffers /> },
          { path: 'scheme-visibility', element: <SchemeVisibility /> },
          { path: 'orders', element: <RetailerOrders /> },
          { path: 'reorders', element: <Reorders /> },
          { path: 'current-stock', element: <RetailerCurrentStock /> },
          { path: 'invoices', element: <RetailerInvoices /> },
          { path: 'payments', element: <Payments /> },
          { path: 'credit-notes', element: <RetailerCreditNotes /> },
        ],
      }
    ],
  },
  {
    path: '/workspace/billing',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="Wholesale Billing System" />,
        children: [
          { index: true, element: <Navigate to="gst" replace /> },
          { path: 'gst', element: <GSTBilling /> },
          { path: 'einvoice', element: <EInvoice /> },
          { path: 'ewaybill', element: <Navigate to="/workspace/billing/einvoice" replace /> },
          { path: 'pos', element: <BarcodeBilling /> },
          { path: 'multi-rate-billing', element: <Navigate to="/workspace/billing/gst" replace /> },
          { path: 'credit-notes', element: <CreditNotes /> },
          { path: 'sales-returns', element: <Navigate to="/workspace/billing/credit-notes" replace /> },
          { path: 'expiry-returns', element: <Navigate to="/workspace/billing/credit-notes" replace /> },
        ],
      }
    ],
  },
  {
    path: '/workspace/mr',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="MR (Medical Representative)" />,
        children: [
          { path: 'my-targets', element: <MyTargets /> },
          { path: 'doctors', element: <DoctorVisits /> },
          { path: 'chemists', element: <ChemistVisits /> },
          { path: 'stockists', element: <StockistVisits /> },
          { path: 'orders', element: <OrderBooking /> },
          { path: 'dcr', element: <DailyReports /> },
          { path: 'targets', element: <TargetTracking /> },
          { path: 'mtp', element: <TourPlanning /> },
          { path: 'meetings', element: <Meetings /> },
          { path: 'activity-tracking', element: <ActivityTracking /> },
        ],
      }
    ],
  },
  {
    path: '/workspace/gps',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="GPS & Location Tracking" />,
        children: [
          { path: 'attendance', element: <Attendance /> },
          { path: 'check-in', element: <CheckIn /> },
          { path: 'check-out', element: <CheckOut /> },
          { path: 'geo-tagged-doctor-visits', element: <GeoTaggedDoctorVisits /> },
          { path: 'geo-tagged-chemist-visits', element: <GeoTaggedChemistVisits /> },
          { path: 'history', element: <RouteHistory /> },
          { path: 'territory', element: <TerritoryTracking /> },
          { path: 'live', element: <LocationTracking /> },
          { path: 'meeting-location-tracking', element: <MeetingLocationTracking /> },
        ],
      }
    ],
  },
  {
    path: '/workspace/crm',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="Pre-Sales CRM" />,
        children: [
          { path: 'leads', element: <Leads /> },
          { path: 'my-leads', element: <AssignedLeads /> },
          { path: 'lead-assignment', element: <LeadAssignment /> },
          { path: 'lead-pipeline-tracking', element: <LeadPipelineTracking /> },
          { path: 'follow-ups', element: <FollowUps /> },
          { path: 'meetings', element: <CRMMeetings /> },
          { path: 'activities', element: <Activities /> },
          { path: 'doctors', element: <DoctorCRM /> },
          { path: 'distributors', element: <DistributorCRM /> },
          { path: 'pipeline', element: <SalesPipeline /> },
          { path: 'lead-conversion-tracking', element: <LeadConversionTracking /> },
        ],
      }
      ],
    },
    {
      path: '/workspace/export-operations',
      element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
        {
          element: <ProtectedRoute moduleLabel="Export & Global Operations" />,
          children: [
            { path: 'dashboard', element: <ExportDashboard /> },
            { path: 'currency-pricing', element: <CurrencyAndPricing /> },
            { path: 'customers', element: <ExportCustomers /> },
            { path: 'orders', element: <ExportOrders /> },
            { path: 'shipping-docs', element: <ShippingAndDocs /> },
          ],
        }
      ],
    },
    {
      path: '/workspace/finance',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="Accounting & Finance" />,
        children: [
          { path: 'ledger', element: <Ledger /> },
          { path: 'cash-book', element: <CashBook /> },
          { path: 'bank-book', element: <BankBook /> },
          { path: 'journal-book', element: <JournalBook /> },
          { path: 'trial-balance', element: <TrialBalance /> },
          { path: 'pnl', element: <ProfitLoss /> },
          { path: 'balance-sheet', element: <BalanceSheet /> },
          { path: 'gst-reports', element: <GSTReports /> },
        ],
      }
    ],
  },
  {
    path: '/workspace/accounting',
    element: <Navigate to="/workspace/dashboard" replace />,
  },
  {
    path: '/workspace/accounting/*',
    element: <Navigate to="/workspace/dashboard" replace />,
  },
  {
    path: '/workspace/notifications',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="Alerts & Notifications" />,
        children: [
          { path: 'payments', element: <PaymentAlerts /> },
          { path: 'meeting-reminders', element: <MeetingReminders /> },
          { path: 'followup-reminders', element: <FollowUpReminders /> },
          { path: 'expiry', element: <ExpiryAlerts /> },
          { path: 'reorder', element: <ReorderAlerts /> },
          { path: 'dispatch', element: <DispatchAlerts /> },
          { path: 'activity', element: <ActivityNotifications /> },
        ],
      }
    ],
  },
  {
    path: '/workspace',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      { path: 'profile', element: <MyProfile /> },
      { path: 'change-password', element: <ChangePassword /> },
      { path: 'help-support', element: <HelpSupport /> },
    ],
  },
  {
    path: '/workspace/settings',
    element: <MainLayout />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        element: <ProtectedRoute moduleLabel="Settings" />,
        children: [
          { path: 'profile', element: <ProfileSettings /> },
          { path: 'company', element: <CompanySettings /> },
          { path: 'branch', element: <BranchSettings /> },
          { path: 'users', element: <UserManagement /> },
          { path: 'roles', element: <RolesPermissions /> },
          { path: 'system', element: <SystemSettings /> },
        ],
      }
    ],
  },
  // Legacy marketing routes redirected to canonical root so Google drops old URLs
  { path: '/products', element: <NoIndexRedirect /> },
  { path: '/products/*', element: <NoIndexRedirect /> },
  { path: '/about', element: <NoIndexRedirect /> },
  { path: '/about/*', element: <NoIndexRedirect /> },
  { path: '/pharmaceutical-solutions', element: <NoIndexRedirect /> },
  { path: '/pharmaceutical-solutions/*', element: <NoIndexRedirect /> },
  { path: '*', element: <NoIndexRedirect /> },
]);

