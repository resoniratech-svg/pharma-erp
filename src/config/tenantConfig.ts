// src/config/tenantConfig.ts

// 1. Future-proof module definitions.
// If the backend or local storage ever shifts from simple strings to objects, we can map them using moduleId.
export interface ErpModule {
  moduleId: string;
  moduleName: string;
  moduleCode: string;
  description: string;
  enabled: boolean;
}

export const AVAILABLE_MODULES: ErpModule[] = [
  { moduleId: 'MOD_DASH', moduleCode: 'DASHBOARD', moduleName: 'Dashboard', description: 'Core analytics', enabled: true },
  { moduleId: 'MOD_PROD', moduleCode: 'PRODUCT_MGMT', moduleName: 'Product Management', description: 'Manage products and pricing', enabled: true },
  { moduleId: 'MOD_INV', moduleCode: 'INVENTORY_MGMT', moduleName: 'Inventory & Warehouse Management', description: 'Stock, inward, outward', enabled: true },
  { moduleId: 'MOD_CNF', moduleCode: 'CNF_MGMT', moduleName: 'C&F Management', description: 'Carry and Forwarding', enabled: true },
  { moduleId: 'MOD_DIST', moduleCode: 'DISTRIBUTOR_PORTAL', moduleName: 'Distributor/Stockist Portal', description: 'B2B orders and stock', enabled: true },
  { moduleId: 'MOD_RET', moduleCode: 'RETAILER_ORDERING', moduleName: 'Retailer Ordering System', description: 'Retail B2B', enabled: true },
  { moduleId: 'MOD_BILL', moduleCode: 'BILLING', moduleName: 'Wholesale Billing System', description: 'Invoicing and billing', enabled: true },
  { moduleId: 'MOD_ACC', moduleCode: 'ACCOUNTING', moduleName: 'Accounting & Finance', description: 'Ledgers and payments', enabled: true },
  { moduleId: 'MOD_CRM', moduleCode: 'CRM', moduleName: 'Pre-Sales CRM', description: 'Customer relationship', enabled: true },
  { moduleId: 'MOD_MR', moduleCode: 'MR', moduleName: 'MR (Medical Representative)', description: 'MR tracking and visits', enabled: true },
  { moduleId: 'MOD_GPS', moduleCode: 'GPS', moduleName: 'GPS & Location Tracking', description: 'Location tracking', enabled: true },
  { moduleId: 'MOD_EXP', moduleCode: 'EXPORT_GLOBAL', moduleName: 'Export & Global Operations', description: 'Global trade and export operations', enabled: true },
  { moduleId: 'MOD_ALERTS', moduleCode: 'ALERTS', moduleName: 'Alerts & Notifications', description: 'System alerts and reminders', enabled: true },
  { moduleId: 'MOD_SET', moduleCode: 'SETTINGS', moduleName: 'Settings', description: 'System configuration', enabled: true },
  { moduleId: 'MOD_NSM', moduleCode: 'NSM', moduleName: 'NSM (National Sales Manager)', description: 'National level sales', enabled: true },
  { moduleId: 'MOD_RSM', moduleCode: 'RSM', moduleName: 'RSM (Regional Sales Manager)', description: 'Regional level sales', enabled: true },
  { moduleId: 'MOD_ASM', moduleCode: 'ASM', moduleName: 'ASM (Area Sales Manager)', description: 'Area level sales', enabled: true }
];

const MODULE_LABEL_ALIASES: Record<string, string> = {
  'dashboard': 'Dashboard',
  'product management': 'Product Management',
  'products & master': 'Product Management',
  'product master management': 'Product Management',
  'inventory & warehouse management': 'Inventory & Warehouse Management',
  'inventory management': 'Inventory & Warehouse Management',
  'c&f management': 'C&F Management',
  'distributor/stockist portal': 'Distributor/Stockist Portal',
  'distributor portal': 'Distributor/Stockist Portal',
  'distributors': 'Distributor/Stockist Portal',
  'retailer ordering system': 'Retailer Ordering System',
  'orders': 'Retailer Ordering System',
  'wholesale billing system': 'Wholesale Billing System',
  'billing': 'Wholesale Billing System',
  'accounting & finance': 'Accounting & Finance',
  'pre-sales crm': 'Pre-Sales CRM',
  'crm': 'Pre-Sales CRM',
  'mr (medical representative)': 'MR (Medical Representative)',
  'medical representative': 'MR (Medical Representative)',
  'gps & location tracking': 'GPS & Location Tracking',
  'gps & attendance': 'GPS & Location Tracking',
  'export & global operations': 'Export & Global Operations',
  'alerts & notifications': 'Alerts & Notifications',
  'settings': 'Settings',
  'nsm (national sales manager)': 'NSM (National Sales Manager)',
  'rsm (regional sales manager)': 'RSM (Regional Sales Manager)',
  'asm (area sales manager)': 'ASM (Area Sales Manager)',
};

export const canonicalizeModuleName = (rawName: any): string => {
  if (!rawName) return '';
  const str = typeof rawName === 'object' && rawName.moduleName
    ? String(rawName.moduleName).trim()
    : String(rawName).trim();
  if (!str) return '';
  return MODULE_LABEL_ALIASES[str.toLowerCase()] || str;
};

// 2. Explicit mapping from purchased modules (using their canonical names) 
// to Workspace Card access.
export const WORKSPACE_MODULE_MAPPING: Record<string, string[]> = {
  // Mapping Format: 'Workspace Role ID' : ['Required Module Name 1', 'Required Module Name 2']
  // If the tenant has ANY of the mapped modules, the workspace card is enabled.
  'WAREHOUSE_MANAGER': ['Inventory & Warehouse Management', 'C&F Management'],
  'ACCOUNTANT': ['Accounting & Finance', 'Wholesale Billing System'],
  'DISTRIBUTOR': ['Distributor/Stockist Portal'],
  'RETAILER': ['Retailer Ordering System'],
  'MEDICAL_REPRESENTATIVE': ['MR (Medical Representative)', 'Pre-Sales CRM', 'GPS & Location Tracking'],
  'NATIONAL_SALES_HEAD': ['NSM (National Sales Manager)'],
  'REGIONAL_SALES_MANAGER': ['RSM (Regional Sales Manager)'],
  'AREA_SALES_MANAGER': ['ASM (Area Sales Manager)']
};

/**
 * Normalizes purchased modules (whether they are strings or objects) into an array of canonical module names.
 */
export const normalizePurchasedModules = (purchasedModules: any[]): string[] => {
  if (!purchasedModules || !Array.isArray(purchasedModules)) return [];

  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const mod of purchasedModules) {
    const canon = canonicalizeModuleName(mod);
    if (canon && !seen.has(canon)) {
      seen.add(canon);
      normalized.push(canon);
    }
  }
  return normalized;
};

/**
 * Checks if a specific workspace card should be accessible based on the normalized purchased modules.
 */
export const isWorkspaceEnabled = (roleId: string, purchasedModules: string[]): boolean => {
  // Super Admin and Company Admin workspaces are inherently available if you have the role.
  if (roleId === 'SUPER_ADMIN' || roleId === 'COMPANY_ADMIN') return true;

  const requiredModules = WORKSPACE_MODULE_MAPPING[roleId];
  
  // If no mapping exists, default to false (safe) or true (permissive)? Safe is false.
  if (!requiredModules) return false;

  // Enable if the tenant has purchased AT LEAST ONE of the required modules for this workspace.
  return requiredModules.some(mod => purchasedModules.includes(mod));
};
