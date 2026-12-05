// src/config/tenantConfig.ts

export interface ErpModule {
  moduleId: string;
  moduleName: string;
  moduleCode: string;
  description: string;
  enabled: boolean;
  aliases?: string[];
  sidebarLabels?: string[];
  workspaceRoles?: string[];
}

export const AVAILABLE_MODULES: ErpModule[] = [
  {
    moduleId: 'MOD_DASH',
    moduleCode: 'DASHBOARD',
    moduleName: 'Dashboard',
    description: 'Core analytics',
    enabled: true,
    sidebarLabels: ['Dashboard'],
  },
  {
    moduleId: 'MOD_PROD',
    moduleCode: 'PRODUCT_MGMT',
    moduleName: 'Product Management',
    description: 'Manage products and pricing',
    enabled: true,
    sidebarLabels: ['Product Management'],
  },
  {
    moduleId: 'MOD_INV',
    moduleCode: 'INVENTORY_MGMT',
    moduleName: 'Inventory & Warehouse Management',
    description: 'Stock, inward, outward',
    enabled: true,
    sidebarLabels: ['Inventory & Warehouse Management'],
    workspaceRoles: ['WAREHOUSE_MANAGER'],
  },
  {
    moduleId: 'MOD_CNF',
    moduleCode: 'CNF_MGMT',
    moduleName: 'C&F Management',
    description: 'Carry and Forwarding',
    enabled: true,
    sidebarLabels: ['C&F Management'],
    workspaceRoles: ['WAREHOUSE_MANAGER'],
  },
  {
    moduleId: 'MOD_DIST',
    moduleCode: 'DISTRIBUTOR_PORTAL',
    moduleName: 'Distributor Portal',
    description: 'B2B orders and stock',
    enabled: true,
    aliases: ['Distributor/Stockist Portal', 'Distributors'],
    sidebarLabels: ['Distributor/Stockist Portal', 'Distributors'],
    workspaceRoles: ['DISTRIBUTOR'],
  },
  {
    moduleId: 'MOD_RET',
    moduleCode: 'RETAILER_ORDERING',
    moduleName: 'Retailer Ordering System',
    description: 'Retail B2B',
    enabled: true,
    aliases: ['Orders'],
    sidebarLabels: ['Retailer Ordering System', 'Orders'],
    workspaceRoles: ['RETAILER'],
  },
  {
    moduleId: 'MOD_BILL',
    moduleCode: 'BILLING',
    moduleName: 'Billing',
    description: 'Invoicing and billing',
    enabled: true,
    aliases: ['Wholesale Billing System'],
    sidebarLabels: ['Wholesale Billing System', 'Billing'],
    workspaceRoles: ['ACCOUNTANT'],
  },
  {
    moduleId: 'MOD_ACC',
    moduleCode: 'ACCOUNTING',
    moduleName: 'Accounting & Finance',
    description: 'Ledgers and payments',
    enabled: true,
    sidebarLabels: ['Accounting & Finance'],
    workspaceRoles: ['ACCOUNTANT'],
  },
  {
    moduleId: 'MOD_CRM',
    moduleCode: 'CRM',
    moduleName: 'CRM',
    description: 'Customer relationship',
    enabled: true,
    aliases: ['Pre-Sales CRM'],
    sidebarLabels: ['Pre-Sales CRM', 'CRM'],
    workspaceRoles: ['MEDICAL_REPRESENTATIVE'],
  },
  {
    moduleId: 'MOD_MR',
    moduleCode: 'MR',
    moduleName: 'Medical Representative',
    description: 'MR tracking and visits',
    enabled: true,
    aliases: ['MR (Medical Representative)'],
    sidebarLabels: ['MR (Medical Representative)', 'Medical Representative'],
    workspaceRoles: ['MEDICAL_REPRESENTATIVE'],
  },
  {
    moduleId: 'MOD_NSM',
    moduleCode: 'NSM',
    moduleName: 'NSM (National Sales Manager)',
    description: 'National level sales',
    enabled: true,
    aliases: ['NATIONAL_SALES_HEAD', 'National Sales Head'],
    sidebarLabels: ['Sales Operations'],
    workspaceRoles: ['NATIONAL_SALES_HEAD'],
  },
  {
    moduleId: 'MOD_RSM',
    moduleCode: 'RSM',
    moduleName: 'RSM (Regional Sales Manager)',
    description: 'Regional level sales',
    enabled: true,
    aliases: ['REGIONAL_SALES_MANAGER', 'Regional Sales Manager'],
    sidebarLabels: ['Sales Operations'],
    workspaceRoles: ['REGIONAL_SALES_MANAGER'],
  },
  {
    moduleId: 'MOD_ASM',
    moduleCode: 'ASM',
    moduleName: 'ASM (Area Sales Manager)',
    description: 'Area level sales',
    enabled: true,
    aliases: ['AREA_SALES_MANAGER', 'Area Sales Manager'],
    sidebarLabels: ['Sales Operations'],
    workspaceRoles: ['AREA_SALES_MANAGER'],
  },
  {
    moduleId: 'MOD_GPS',
    moduleCode: 'GPS',
    moduleName: 'GPS & Attendance',
    description: 'Location tracking',
    enabled: true,
    aliases: ['GPS & Location Tracking'],
    sidebarLabels: ['GPS & Location Tracking', 'GPS & Attendance'],
    workspaceRoles: ['MEDICAL_REPRESENTATIVE'],
  },
  {
    moduleId: 'MOD_EXP',
    moduleCode: 'EXPORT_OPS',
    moduleName: 'Export & Global Operations',
    description: 'Export orders, pricing, and shipping',
    enabled: true,
    sidebarLabels: ['Export & Global Operations'],
  },
  {
    moduleId: 'MOD_ALR',
    moduleCode: 'ALERTS',
    moduleName: 'Alerts & Notifications',
    description: 'Operational reminders and alerts',
    enabled: true,
    sidebarLabels: ['Alerts & Notifications'],
  },
  {
    moduleId: 'MOD_SET',
    moduleCode: 'SETTINGS',
    moduleName: 'Settings',
    description: 'System configuration',
    enabled: true,
    sidebarLabels: ['Settings'],
  },
];

export const ASSIGNABLE_MODULE_NAMES: string[] = AVAILABLE_MODULES.map((m) => m.moduleName);

export const WORKSPACE_MODULE_MAPPING: Record<string, string[]> = {
  WAREHOUSE_MANAGER: ['Inventory & Warehouse Management', 'C&F Management'],
  ACCOUNTANT: ['Accounting & Finance', 'Billing'],
  DISTRIBUTOR: ['Distributor Portal'],
  RETAILER: ['Retailer Ordering System'],
  MEDICAL_REPRESENTATIVE: ['Medical Representative', 'CRM', 'GPS & Attendance'],
  NATIONAL_SALES_HEAD: ['NSM (National Sales Manager)'],
  REGIONAL_SALES_MANAGER: ['RSM (Regional Sales Manager)'],
  AREA_SALES_MANAGER: ['ASM (Area Sales Manager)'],
};

const ALIAS_TO_CANONICAL = new Map<string, string>();
AVAILABLE_MODULES.forEach((mod) => {
  ALIAS_TO_CANONICAL.set(mod.moduleName.toLowerCase(), mod.moduleName);
  mod.aliases?.forEach((alias) => ALIAS_TO_CANONICAL.set(alias.toLowerCase(), mod.moduleName));
  mod.sidebarLabels?.forEach((lbl) => ALIAS_TO_CANONICAL.set(lbl.toLowerCase(), mod.moduleName));
});

/**
 * Resolves any module name or sidebar label alias back to its canonical moduleName.
 */
export const resolveCanonicalModuleName = (value: string): string => {
  const trimmed = String(value || '').trim();
  return ALIAS_TO_CANONICAL.get(trimmed.toLowerCase()) || trimmed;
};

/**
 * Normalizes purchased modules (strings or objects) into canonical module names.
 */
export const normalizePurchasedModules = (purchasedModules: any[]): string[] => {
  if (!purchasedModules || !Array.isArray(purchasedModules)) return [];

  const normalized = purchasedModules
    .map((mod) => {
      if (typeof mod === 'string') return resolveCanonicalModuleName(mod);
      if (mod && typeof mod === 'object' && mod.moduleName) {
        return resolveCanonicalModuleName(mod.moduleName);
      }
      return '';
    })
    .filter((m) => Boolean(m) && m !== 'Super Admin');

  return Array.from(new Set(normalized));
};

/**
 * Checks if a specific workspace card should be accessible based on normalized purchased modules.
 */
export const isWorkspaceEnabled = (roleId: string, purchasedModules: string[]): boolean => {
  if (roleId === 'SUPER_ADMIN') return false;
  if (roleId === 'COMPANY_ADMIN' || roleId === 'ADMIN') return true;

  const normalized = normalizePurchasedModules(purchasedModules);
  const requiredModules = WORKSPACE_MODULE_MAPPING[roleId];
  if (!requiredModules) return false;

  return requiredModules.some((mod) => normalized.includes(mod));
};

/**
 * Checks whether a sidebar label or ProtectedRoute moduleLabel is allowed for a company's purchased modules.
 */
export const isSidebarLabelAllowed = (label: string, purchasedModules: string[]): boolean => {
  if (!label || label === 'Super Admin') return false;
  if (label === 'Dashboard' || label === 'Settings' || label === 'Company Admin') return true;

  const normalized = normalizePurchasedModules(purchasedModules);
  const canonicalForLabel = resolveCanonicalModuleName(label);
  if (normalized.includes(canonicalForLabel)) return true;

  // Also check explicit sidebarLabels match for any purchased canonical module
  return normalized.some((modName) => {
    const modDef = AVAILABLE_MODULES.find((m) => m.moduleName === modName);
    if (!modDef) return false;
    return (
      modDef.moduleName === label ||
      modDef.aliases?.includes(label) ||
      modDef.sidebarLabels?.includes(label)
    );
  });
};

/**
 * Returns the list of role IDs a Company Admin is permitted to create/assign in User Management.
 */
export const getAllowedRolesForCompany = (purchasedModules: string[]): string[] => {
  const normalized = normalizePurchasedModules(purchasedModules);
  const roles = ['ADMIN'];
  Object.entries(WORKSPACE_MODULE_MAPPING).forEach(([roleId, reqMods]) => {
    if (reqMods.some((m) => normalized.includes(m))) {
      roles.push(roleId);
    }
  });
  return Array.from(new Set(roles));
};
