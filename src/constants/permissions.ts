import {
  ROLE_SUPER_ADMIN,
  ROLE_COMPANY_ADMIN,
  ROLE_WAREHOUSE_MANAGER,
  ROLE_ACCOUNTANT,
  ROLE_DISTRIBUTOR,
  ROLE_RETAILER,
  ROLE_NATIONAL_SALES_HEAD,

  ROLE_REGIONAL_SALES_MANAGER,
  ROLE_AREA_SALES_MANAGER,
  ROLE_MEDICAL_REPRESENTATIVE,
} from './roles';
import { canonicalizeModuleName, normalizePurchasedModules } from '../config/tenantConfig';
import { permissionService } from '../services/permissionService';

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  [ROLE_SUPER_ADMIN]: [
    'Dashboard',
    'Super Admin',
    'Product Management',
    'Inventory & Warehouse Management',
    'C&F Management',
    'Export & Global Operations',
    'Distributor/Stockist Portal',
    'Retailer Ordering System',
    'MR (Medical Representative)',
    'Orders',
    'Wholesale Billing System',
    'Pre-Sales CRM',
    'Accounting & Finance',
    'GPS & Location Tracking',
    'Alerts & Notifications',
    'Settings',
  ],
  [ROLE_COMPANY_ADMIN]: [
    'Dashboard',
    'Product Management',
    'Inventory & Warehouse Management',
    'C&F Management',
    'Export & Global Operations',
    'Distributor/Stockist Portal',
    'Retailer Ordering System',
    'MR (Medical Representative)',
    'Orders',
    'Wholesale Billing System',
    'Pre-Sales CRM',
    'Accounting & Finance',
    'GPS & Location Tracking',
    'Alerts & Notifications',
    'Settings',
  ],
  [ROLE_NATIONAL_SALES_HEAD]: [
    'Dashboard',
    'Super Admin',
    'Product Management',
    'MR (Medical Representative)',
    'GPS & Location Tracking',
    'Pre-Sales CRM',
    'Alerts & Notifications',
    'Settings',
  ],

  [ROLE_REGIONAL_SALES_MANAGER]: [
    'Dashboard',
    'MR (Medical Representative)',
    'GPS & Location Tracking',
    'Pre-Sales CRM',
    'Alerts & Notifications',
    'Settings',
  ],
  [ROLE_AREA_SALES_MANAGER]: [
    'Dashboard',
    'MR (Medical Representative)',
    'GPS & Location Tracking',
    'Pre-Sales CRM',
    'Alerts & Notifications',
    'Settings',
  ],
  [ROLE_WAREHOUSE_MANAGER]: [
    'Dashboard',
    'Inventory & Warehouse Management',
    'C&F Management',
    'Alerts & Notifications',
    'Settings',
  ],
  [ROLE_ACCOUNTANT]: [
    'Dashboard',
    'Wholesale Billing System',
    'Accounting & Finance',
    'Alerts & Notifications',
    'Settings',
  ],
  [ROLE_DISTRIBUTOR]: [
    'Dashboard',
    'Distributors',
    'Distributor/Stockist Portal',
    'Alerts & Notifications',
    'Settings',
  ],
  [ROLE_RETAILER]: [
    'Dashboard',
    'Retailer Ordering System',
    'Orders',
    'Alerts & Notifications',
    'Settings',
  ],
  [ROLE_MEDICAL_REPRESENTATIVE]: [
    'Dashboard',
    'MR (Medical Representative)',
    'GPS & Location Tracking',
    'Pre-Sales CRM',
    'Alerts & Notifications',
    'Settings',
  ],
};

function getSessionCompanyContext(): { companyId: number | null; purchasedModules: string[] | null } {
  try {
    const authUserStr = localStorage.getItem('authUser');
    const authUser = authUserStr ? JSON.parse(authUserStr) : null;
    const companyId = authUser?.companyId ? Number(authUser.companyId) : null;

    const centralStr = localStorage.getItem('centralAuthSession');
    if (centralStr) {
      const central = JSON.parse(centralStr);
      if (Array.isArray(central?.purchasedModules)) {
        return {
          companyId: central?.companyId ? Number(central.companyId) : companyId,
          purchasedModules: normalizePurchasedModules(central.purchasedModules),
        };
      }
    }
    if (authUser && Array.isArray(authUser?.purchasedModules)) {
      return {
        companyId,
        purchasedModules: normalizePurchasedModules(authUser.purchasedModules),
      };
    }
    return { companyId, purchasedModules: null };
  } catch {
    return { companyId: null, purchasedModules: null };
  }
}

export const hasPermission = (roleId: string, moduleLabel: string): boolean => {
  const normalizedRole = roleId === 'ADMIN' ? ROLE_COMPANY_ADMIN : roleId;
  const canonicalModule = canonicalizeModuleName(moduleLabel);

  if (normalizedRole === ROLE_SUPER_ADMIN) {
    const allowedModules = ROLE_PERMISSIONS[ROLE_SUPER_ADMIN] || [];
    return allowedModules.includes(moduleLabel) || allowedModules.includes(canonicalModule);
  }

  const { companyId, purchasedModules } = getSessionCompanyContext();

  // Company Admin must never enter Super Admin pages, always keeps Dashboard & Settings,
  // and gets access to every module assigned to their company.
  if (normalizedRole === ROLE_COMPANY_ADMIN) {
    if (moduleLabel === 'Super Admin' || canonicalModule === 'Super Admin') return false;
    if (canonicalModule === 'Dashboard' || canonicalModule === 'Settings') return true;

    if (purchasedModules !== null) {
      if (!purchasedModules.includes(canonicalModule) && !purchasedModules.includes(moduleLabel)) {
        return false;
      }
    }

    // Also respect explicit role-permission restrictions if saved via Roles & Permissions
    const savedPerms = permissionService.loadPermissionsByRoleId(ROLE_COMPANY_ADMIN);
    const savedForMod = permissionService.findSavedModulePermission(savedPerms, moduleLabel);
    if (savedForMod && savedForMod.View === false) {
      return false;
    }

    return true;
  }

  // Tenant company sub-users (companyId > 1) respect the company's assigned module boundaries
  if (
    companyId &&
    companyId > 1 &&
    purchasedModules !== null &&
    canonicalModule !== 'Dashboard' &&
    canonicalModule !== 'Settings' &&
    canonicalModule !== 'Alerts & Notifications' &&
    !purchasedModules.includes(canonicalModule) &&
    !purchasedModules.includes(moduleLabel)
  ) {
    return false;
  }

  // Check explicit Roles & Permissions policy if saved for this role
  const savedPerms = permissionService.loadPermissionsByRoleId(normalizedRole);
  const savedForMod = permissionService.findSavedModulePermission(savedPerms, moduleLabel);
  if (savedForMod) {
    return savedForMod.View === true;
  }

  const allowedModules = ROLE_PERMISSIONS[normalizedRole] || [];
  return allowedModules.includes(moduleLabel) || allowedModules.includes(canonicalModule);
};
