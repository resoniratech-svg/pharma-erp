const prisma = require("../../config/db");
const bcrypt = require("bcrypt");
const {
  syncCompanyModules,
  extractModulesFromPermissions,
} = require("../../utils/moduleCatalog");

const createCompanyWithAdmin = async (data) => {
  const adminEmail = (data.adminEmail || data.email || "").trim().toLowerCase();
  const companyName = (data.companyName || data.name || "").trim();
  const adminName = (data.adminName || data.contactPerson || companyName || "Company Admin").trim();
  const plainPassword = data.adminPassword || data.password || "Admin@123";

  // Check if admin user email already exists
  const existingUser = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (existingUser) {
    throw new Error(`A user with email "${adminEmail}" already exists.`);
  }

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

  // 3. Persist initial assigned modules if provided (defaults to Dashboard + Settings until Super Admin assigns modules)
  const initialModules = Array.isArray(data.purchasedModules)
    ? data.purchasedModules
    : Array.isArray(data.modules)
      ? data.modules
      : ["Dashboard", "Settings"];
  const purchasedModules = await syncCompanyModules(prisma, company.id, initialModules);

  return {
    company: { ...company, purchasedModules },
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
  const rows = await prisma.company.findMany({
    where: { isActive: true },
    include: {
      subscription: true,
      permissions: {
        where: { enabled: true },
        include: { feature: true },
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

  return rows.map((c) => ({
    ...c,
    purchasedModules: extractModulesFromPermissions(c.permissions),
  }));
};

const deleteCompany = async (id) => {
  const companyId = Number(id);
  // Delete associated users for this company first
  await prisma.user.deleteMany({
    where: { companyId },
  });

  // Delete company permissions if any
  await prisma.companyFeaturePermission.deleteMany({
    where: { companyId },
  });

  // Delete company record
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

const updateCompanySubscription = async (companyId, data) => {
  const endDate = data.endDate ? new Date(data.endDate) : null;
  const renewalDate = data.renewalDate ? new Date(data.renewalDate) : null;
  const startDate = data.startDate ? new Date(data.startDate) : new Date();

  const subscription = await prisma.companySubscription.upsert({
    where: { companyId },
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
    },
    create: {
      companyId,
      plan: data.plan || 'Starter',
      status: data.status || 'Trial',
      billingCycle: data.billingCycle || 'Monthly',
      subscriptionAmount: Number(data.subscriptionAmount) || 0,
      currency: data.currency || 'INR',
      gstPercentage: Number(data.gstPercentage) || 18,
      discount: Number(data.discount) || 0,
      finalAmount: Number(data.finalAmount) || 0,
      paymentStatus: data.paymentStatus || 'Pending',
      startDate,
      endDate,
      renewalDate,
      autoRenewal: data.autoRenewal ?? true,
      maxUsers: Number(data.maxUsers) || 10,
      storageLimit: data.storageLimit || '10GB',
    }
  });

  if (Array.isArray(data.purchasedModules)) {
    const purchasedModules = await syncCompanyModules(prisma, companyId, data.purchasedModules);
    return { ...subscription, purchasedModules };
  }

  return subscription;
};

const updateCompanyModules = async (companyId, modules) => {
  const purchasedModules = await syncCompanyModules(prisma, companyId, modules);
  return { companyId: Number(companyId), purchasedModules };
};


module.exports = {
  createCompanyWithAdmin,
  getAllCompanies,
  deleteCompany,
  getCompanyFeatures,
  updateCompanySubscription,
  updateCompanyModules,
};