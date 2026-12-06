const CANONICAL_MODULES = [
  "Dashboard",
  "Product Management",
  "Inventory & Warehouse Management",
  "C&F Management",
  "Distributor/Stockist Portal",
  "Retailer Ordering System",
  "Wholesale Billing System",
  "Accounting & Finance",
  "Pre-Sales CRM",
  "MR (Medical Representative)",
  "GPS & Location Tracking",
  "Export & Global Operations",
  "Alerts & Notifications",
  "Settings",
];

const MODULE_ALIASES = {
  dashboard: "Dashboard",
  "product management": "Product Management",
  "products & master": "Product Management",
  "product master management": "Product Management",
  "inventory & warehouse management": "Inventory & Warehouse Management",
  "inventory management": "Inventory & Warehouse Management",
  "c&f management": "C&F Management",
  "distributor/stockist portal": "Distributor/Stockist Portal",
  "distributor portal": "Distributor/Stockist Portal",
  distributors: "Distributor/Stockist Portal",
  "retailer ordering system": "Retailer Ordering System",
  orders: "Retailer Ordering System",
  "wholesale billing system": "Wholesale Billing System",
  billing: "Wholesale Billing System",
  "accounting & finance": "Accounting & Finance",
  "pre-sales crm": "Pre-Sales CRM",
  crm: "Pre-Sales CRM",
  "mr (medical representative)": "MR (Medical Representative)",
  "medical representative": "MR (Medical Representative)",
  "gps & location tracking": "GPS & Location Tracking",
  "gps & attendance": "GPS & Location Tracking",
  "export & global operations": "Export & Global Operations",
  "alerts & notifications": "Alerts & Notifications",
  settings: "Settings",
  "nsm (national sales manager)": "NSM (National Sales Manager)",
  "rsm (regional sales manager)": "RSM (Regional Sales Manager)",
  "asm (area sales manager)": "ASM (Area Sales Manager)",
};

// Underlying feature names checked by checkFeature() middleware on routes
const MODULE_TO_FEATURES = {
  "Product Management": ["Product Management", "Product Master Management", "Batch Management"],
  "Inventory & Warehouse Management": [
    "Inventory & Warehouse Management",
    "Inventory Management",
    "Batch Management",
  ],
};

const VALID_PRISMA_ROLES = new Set([
  "ADMIN",
  "WAREHOUSE_MANAGER",
  "ACCOUNTANT",
  "DISTRIBUTOR",
  "RETAILER",
  "MEDICAL_REPRESENTATIVE",
  "SUPER_ADMIN",
  "NATIONAL_SALES_HEAD",
  "REGIONAL_SALES_MANAGER",
  "AREA_SALES_MANAGER",
]);

function toPrismaRole(roleInput) {
  const upper = String(roleInput || "").trim().toUpperCase();
  if (upper === "COMPANY_ADMIN") return "ADMIN";
  return VALID_PRISMA_ROLES.has(upper) ? upper : null;
}

function toFrontendRole(prismaRole) {
  const upper = String(prismaRole || "").trim().toUpperCase();
  return upper === "ADMIN" ? "COMPANY_ADMIN" : upper;
}

function canonicalizeModuleName(rawName) {
  if (!rawName) return "";
  const trimmed = typeof rawName === "object" ? String(rawName.moduleName || rawName.name || "").trim() : String(rawName).trim();
  if (!trimmed) return "";
  return MODULE_ALIASES[trimmed.toLowerCase()] || trimmed;
}

function normalizeModuleList(modules = []) {
  if (!Array.isArray(modules)) return [];
  const seen = new Set();
  const result = [];
  for (const raw of modules) {
    const canon = canonicalizeModuleName(raw);
    if (canon && !seen.has(canon)) {
      seen.add(canon);
      result.push(canon);
    }
  }
  return result;
}

async function ensureModuleRecord(tx, name, description) {
  const existing = await tx.module.findUnique({ where: { name } });
  if (existing) return existing;
  return tx.module.create({ data: { name, description } });
}

async function ensureFeatureRecord(tx, moduleId, name, description) {
  const existing = await tx.feature.findFirst({ where: { name, moduleId } });
  if (existing) return existing;
  return tx.feature.create({
    data: {
      name,
      description: description || `Access to ${name}`,
      moduleId,
    },
  });
}

async function syncCompanyModules(prisma, companyId, rawModules) {
  const numericCompanyId = Number(companyId);
  if (!numericCompanyId || isNaN(numericCompanyId)) {
    throw new Error("Valid companyId is required");
  }

  const normalized = normalizeModuleList(rawModules);
  const withCore = Array.from(new Set(["Dashboard", ...normalized, "Settings"]));

  // Expand to include backend route-level feature names checked by checkFeature()
  const featureNames = new Set();
  for (const modName of withCore) {
    featureNames.add(modName);
    const extra = MODULE_TO_FEATURES[modName] || [];
    extra.forEach((f) => featureNames.add(f));
  }

  await prisma.$transaction(async (tx) => {
    const coreModule = await ensureModuleRecord(tx, "Core System", "Core modules and features");
    const featureIds = [];

    for (const fName of featureNames) {
      let feat = await tx.feature.findFirst({ where: { name: fName } });
      if (!feat) {
        feat = await ensureFeatureRecord(tx, coreModule.id, fName, `Access to ${fName}`);
      }
      featureIds.push(feat.id);
    }

    await tx.companyFeaturePermission.deleteMany({
      where: { companyId: numericCompanyId },
    });

    if (featureIds.length > 0) {
      await tx.companyFeaturePermission.createMany({
        data: featureIds.map((featureId) => ({
          companyId: numericCompanyId,
          featureId,
          enabled: true,
        })),
        skipDuplicates: true,
      });
    }
  });

  return withCore;
}

function extractModulesFromPermissions(permissions = []) {
  if (!Array.isArray(permissions) || permissions.length === 0) return [];
  const rawNames = permissions
    .filter((p) => p && p.enabled !== false && p.feature?.name)
    .map((p) => p.feature.name);
  return normalizeModuleList(rawNames);
}

async function getCompanyAssignedModules(prisma, companyId) {
  const numericCompanyId = Number(companyId);
  if (!numericCompanyId || isNaN(numericCompanyId)) return [];

  const rows = await prisma.companyFeaturePermission.findMany({
    where: { companyId: numericCompanyId, enabled: true },
    include: { feature: true },
  });

  return extractModulesFromPermissions(rows);
}

async function saveRoleModulePermissions(prisma, companyId, roleInput, permissionsMap) {
  const numericCompanyId = Number(companyId);
  const prismaRole = toPrismaRole(roleInput);
  if (!numericCompanyId || isNaN(numericCompanyId) || !prismaRole) {
    return null;
  }

  const actions = ["View", "Create", "Edit", "Delete"];
  const requestedFeatureNames = [];

  if (permissionsMap && typeof permissionsMap === "object") {
    for (const [modKey, actionObj] of Object.entries(permissionsMap)) {
      if (!actionObj || typeof actionObj !== "object") continue;
      const canonMod = canonicalizeModuleName(modKey);
      if (!canonMod) continue;
      for (const act of actions) {
        if (actionObj[act] === true) {
          requestedFeatureNames.push(`${canonMod}::${act}`);
        }
      }
    }
  }

  await prisma.$transaction(async (tx) => {
    const matrixModule = await ensureModuleRecord(
      tx,
      "Role Matrix Permissions",
      "Per-role CRUD module action permissions"
    );

    const featureIds = [];
    for (const featName of requestedFeatureNames) {
      const feat = await ensureFeatureRecord(
        tx,
        matrixModule.id,
        featName,
        `Role permission ${featName}`
      );
      featureIds.push(feat.id);
    }

    // Clear existing Role Matrix entries for this company + role (preserve any non-matrix feature permissions)
    const matrixFeatures = await tx.feature.findMany({
      where: { moduleId: matrixModule.id },
      select: { id: true },
    });
    const matrixFeatureIds = matrixFeatures.map((f) => f.id);

    if (matrixFeatureIds.length > 0) {
      await tx.rolePermission.deleteMany({
        where: {
          companyId: numericCompanyId,
          role: prismaRole,
          featureId: { in: matrixFeatureIds },
        },
      });
    }

    if (featureIds.length > 0) {
      await tx.rolePermission.createMany({
        data: featureIds.map((featureId) => ({
          companyId: numericCompanyId,
          role: prismaRole,
          featureId,
        })),
        skipDuplicates: true,
      });
    }
  });

  return getRolePermissionsForRole(prisma, numericCompanyId, prismaRole);
}

function buildMatrixFromRows(rows = []) {
  const matrix = {};
  for (const row of rows) {
    const fName = row?.feature?.name;
    if (!fName || !fName.includes("::")) continue;
    const sepIdx = fName.lastIndexOf("::");
    const modName = fName.slice(0, sepIdx);
    const action = fName.slice(sepIdx + 2);
    if (!modName || !["View", "Create", "Edit", "Delete"].includes(action)) continue;
    if (!matrix[modName]) {
      matrix[modName] = { View: false, Create: false, Edit: false, Delete: false };
    }
    matrix[modName][action] = true;
  }
  return matrix;
}

async function getRolePermissionsForRole(prisma, companyId, roleInput) {
  const numericCompanyId = Number(companyId);
  const prismaRole = toPrismaRole(roleInput);
  if (!numericCompanyId || isNaN(numericCompanyId) || !prismaRole) return null;

  const rows = await prisma.rolePermission.findMany({
    where: {
      companyId: numericCompanyId,
      role: prismaRole,
      feature: { name: { contains: "::" } },
    },
    include: { feature: true },
  });

  if (rows.length === 0) return null;
  return buildMatrixFromRows(rows);
}

async function getAllRolePermissionsForCompany(prisma, companyId) {
  const numericCompanyId = Number(companyId);
  if (!numericCompanyId || isNaN(numericCompanyId)) return {};

  const rows = await prisma.rolePermission.findMany({
    where: {
      companyId: numericCompanyId,
      feature: { name: { contains: "::" } },
    },
    include: { feature: true },
  });

  const grouped = {};
  for (const row of rows) {
    const feRole = toFrontendRole(row.role);
    if (!grouped[feRole]) grouped[feRole] = [];
    grouped[feRole].push(row);
  }

  const result = {};
  for (const [feRole, roleRows] of Object.entries(grouped)) {
    result[feRole] = buildMatrixFromRows(roleRows);
  }
  return result;
}

module.exports = {
  CANONICAL_MODULES,
  canonicalizeModuleName,
  normalizeModuleList,
  toPrismaRole,
  toFrontendRole,
  syncCompanyModules,
  extractModulesFromPermissions,
  getCompanyAssignedModules,
  saveRoleModulePermissions,
  getRolePermissionsForRole,
  getAllRolePermissionsForCompany,
};
