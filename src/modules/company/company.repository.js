const prisma = require("../../config/db");
const bcrypt = require("bcrypt");

const DEFAULT_ASSIGNED_MODULES = ["Dashboard", "Settings"];

const normalizeModulesList = (modules) => {
  const list = Array.isArray(modules) ? modules.filter((m) => typeof m === "string" && m.trim()) : [];
  const filtered = list.map((m) => m.trim()).filter((m) => m !== "Super Admin");
  return Array.from(new Set([...DEFAULT_ASSIGNED_MODULES, ...filtered]));
};

const syncCompanyFeaturePermissions = async (companyId, moduleNames) => {
  const erpModule = await prisma.module.upsert({
    where: { name: "ERP Modules" },
    update: {},
    create: {
      name: "ERP Modules",
      description: "Assigned company-level ERP modules",
    },
  });

  // Disable previously enabled permissions for this module group first
  const existingFeatures = await prisma.feature.findMany({
    where: { moduleId: erpModule.id },
  });
  if (existingFeatures.length > 0) {
    await prisma.companyFeaturePermission.updateMany({
      where: {
        companyId,
        featureId: { in: existingFeatures.map((f) => f.id) },
      },
      data: { enabled: false },
    });
  }

  for (const modName of moduleNames) {
    let feature = existingFeatures.find((f) => f.name === modName);
    if (!feature) {
      feature = await prisma.feature.create({
        data: {
          name: modName,
          description: `Module access: ${modName}`,
          moduleId: erpModule.id,
        },
      });
    }
    await prisma.companyFeaturePermission.upsert({
      where: {
        companyId_featureId: {
          companyId,
          featureId: feature.id,
        },
      },
      update: { enabled: true },
      create: {
        companyId,
        featureId: feature.id,
        enabled: true,
      },
    });
  }
};

const createCompanyWithAdmin = async (data) => {
  const adminEmail = (data.adminEmail || data.email || "").trim().toLowerCase();
  const companyName = (data.companyName || data.name || "").trim();
  const adminName = (data.adminName || data.contactPerson || companyName || "Company Admin").trim();
  const plainPassword = data.adminPassword || data.password || "Admin@123";
  const initialModules = normalizeModulesList(data.purchasedModules);

  if (!companyName) {
    throw new Error("Company Name is required.");
  }
  if (!adminEmail) {
    throw new Error("Admin Email is required.");
  }

  // Check if admin user email already exists
  const existingUser = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (existingUser) {
    throw new Error(`A user with email "${adminEmail}" already exists.`);
  }

  // Keep PostgreSQL Company id sequence synced so seeded id:1 never collides
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Company"', 'id'), COALESCE((SELECT MAX(id) FROM "Company"), 1), true);`
  );

  // Hash the password for secure authentication
  const hashedPassword = await bcrypt.hash(plainPassword, 10);

  // 1. Create Company in PostgreSQL
  const company = await prisma.company.create({
    data: {
      name: companyName,
      email: data.companyEmail || adminEmail,
      phone: data.companyPhone || data.phone || null,
      address: data.address || null,
      isActive: true,
    },
  });

  // 2. Create Company Admin User in PostgreSQL linked to the Company
  const admin = await prisma.user.create({
    data: {
      name: adminName,
      email: adminEmail,
      password: hashedPassword,
      role: "ADMIN",
      companyId: company.id,
      isActive: true,
    },
  });

  // 3. Create initial CompanySubscription + CompanyFeaturePermission rows
  const subscription = await prisma.companySubscription.create({
    data: {
      companyId: company.id,
      plan: data.plan || "Starter",
      status: data.status || "Trial",
      billingCycle: data.billingCycle || "Monthly",
      subscriptionAmount: Number(data.subscriptionAmount) || 0,
      currency: data.currency || "INR",
      gstPercentage: Number(data.gstPercentage ?? 18),
      discount: Number(data.discount) || 0,
      finalAmount: Number(data.finalAmount) || 0,
      paymentStatus: data.paymentStatus || "Pending",
      maxUsers: Number(data.maxUsers) || 10,
      storageLimit: data.storageLimit || "10GB",
      purchasedModules: initialModules,
    },
  });

  await syncCompanyFeaturePermissions(company.id, initialModules);

  return {
    company,
    subscription,
    admin: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: admin.role,
      companyId: admin.companyId,
      createdAt: admin.createdAt,
    },
  };
};

const getAllCompanies = async () => {
  return prisma.company.findMany({
    where: { isActive: true },
    include: {
      subscription: true,
      permissions: {
        where: { enabled: true },
        include: { feature: true },
      },
      _count: {
        select: { users: true },
      },
      users: {
        where: {
          role: { in: ["ADMIN", "SUPER_ADMIN"] },
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      },
    },
    orderBy: { id: "desc" },
  });
};

const deleteCompany = async (id) => {
  const companyId = Number(id);
  // Delete associated dependent records for this company first
  await prisma.user.deleteMany({
    where: { companyId },
  });

  await prisma.companyFeaturePermission.deleteMany({
    where: { companyId },
  });

  await prisma.rolePermission.deleteMany({
    where: { companyId },
  });

  await prisma.companySubscription.deleteMany({
    where: { companyId },
  });

  return prisma.company.delete({
    where: { id: companyId },
  });
};

const getCompanyFeatures = async (companyId) => {
  return prisma.companyFeaturePermission.findMany({
    where: {
      companyId,
    },
    include: {
      feature: true,
    },
  });
};

const updateCompanyModules = async (companyId, modules) => {
  const numericCompanyId = Number(companyId);
  if (!numericCompanyId || Number.isNaN(numericCompanyId)) {
    throw new Error("Invalid company ID");
  }

  const company = await prisma.company.findUnique({ where: { id: numericCompanyId } });
  if (!company) {
    throw new Error("Company not found");
  }

  const normalized = normalizeModulesList(modules);

  const subscription = await prisma.companySubscription.upsert({
    where: { companyId: numericCompanyId },
    update: {
      purchasedModules: normalized,
    },
    create: {
      companyId: numericCompanyId,
      plan: "Starter",
      status: "Trial",
      billingCycle: "Monthly",
      purchasedModules: normalized,
    },
  });

  await syncCompanyFeaturePermissions(numericCompanyId, normalized);

  return subscription;
};

const updateCompanySubscription = async (companyId, data) => {
  const numericCompanyId = Number(companyId);
  const endDate = data.endDate ? new Date(data.endDate) : null;
  const renewalDate = data.renewalDate ? new Date(data.renewalDate) : null;
  const startDate = data.startDate ? new Date(data.startDate) : new Date();
  const hasModules = Array.isArray(data.purchasedModules);
  const normalizedModules = hasModules ? normalizeModulesList(data.purchasedModules) : undefined;

  const subscription = await prisma.companySubscription.upsert({
    where: { companyId: numericCompanyId },
    update: {
      plan: data.plan,
      status: data.status,
      billingCycle: data.billingCycle,
      subscriptionAmount: Number(data.subscriptionAmount) || 0,
      currency: data.currency,
      gstPercentage: Number(data.gstPercentage) || 0,
      discount: Number(data.discount) || 0,
      finalAmount: Number(data.finalAmount) || 0,
      paymentStatus: data.paymentStatus,
      startDate,
      endDate,
      renewalDate,
      autoRenewal: data.autoRenewal,
      maxUsers: Number(data.maxUsers) || 10,
      storageLimit: data.storageLimit,
      ...(hasModules ? { purchasedModules: normalizedModules } : {}),
    },
    create: {
      companyId: numericCompanyId,
      plan: data.plan || "Starter",
      status: data.status || "Trial",
      billingCycle: data.billingCycle || "Monthly",
      subscriptionAmount: Number(data.subscriptionAmount) || 0,
      currency: data.currency || "INR",
      gstPercentage: Number(data.gstPercentage) || 18,
      discount: Number(data.discount) || 0,
      finalAmount: Number(data.finalAmount) || 0,
      paymentStatus: data.paymentStatus || "Pending",
      startDate,
      endDate,
      renewalDate,
      autoRenewal: data.autoRenewal ?? true,
      maxUsers: Number(data.maxUsers) || 10,
      storageLimit: data.storageLimit || "10GB",
      purchasedModules: normalizedModules || DEFAULT_ASSIGNED_MODULES,
    },
  });

  if (hasModules) {
    await syncCompanyFeaturePermissions(numericCompanyId, normalizedModules);
  }

  return subscription;
};

module.exports = {
  createCompanyWithAdmin,
  getAllCompanies,
  deleteCompany,
  getCompanyFeatures,
  updateCompanyModules,
  updateCompanySubscription,
  normalizeModulesList,
};