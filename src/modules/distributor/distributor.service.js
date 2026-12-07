const repository = require("./distributor.repository");
const prisma = require("../../config/db");
const bcrypt = require("bcrypt");

const syncDistributorUser = async (distributor, data = {}) => {
  const { password, email, emailAddress, mobile, mobileNumber, status, name } = data;
  const resolvedEmail = (emailAddress || email || distributor.email || "").trim().toLowerCase();
  const resolvedMobile = mobileNumber || mobile || distributor.mobile || null;
  const resolvedName = name || distributor.name;
  const resolvedActive = (status || distributor.status) !== "Inactive";

  const existingUser = await prisma.user.findFirst({
    where: {
      OR: [
        { linkedDistributorCode: distributor.code },
        ...(resolvedEmail ? [{ email: resolvedEmail }] : []),
      ],
    },
  });

  if (existingUser) {
    const userUpdate = {
      name: resolvedName,
      role: "DISTRIBUTOR",
      linkedDistributorCode: distributor.code,
      isActive: resolvedActive,
    };
    if (resolvedMobile) userUpdate.mobile = resolvedMobile;
    if (resolvedEmail && existingUser.email !== resolvedEmail) {
      const emailTaken = await prisma.user.findUnique({ where: { email: resolvedEmail } });
      if (!emailTaken) userUpdate.email = resolvedEmail;
    }
    if (password) {
      userUpdate.password = await bcrypt.hash(password, 10);
    }
    await prisma.user.update({ where: { id: existingUser.id }, data: userUpdate });
  } else if (password) {
    const fallbackEmail = resolvedEmail || `${distributor.code.toLowerCase()}@distributor.local`;
    const hashedPassword = await bcrypt.hash(password, 10);
    await prisma.user.create({
      data: {
        name: resolvedName,
        email: fallbackEmail,
        password: hashedPassword,
        role: "DISTRIBUTOR",
        mobile: resolvedMobile,
        linkedDistributorCode: distributor.code,
        isActive: resolvedActive,
      },
    });
  }
};

const syncDistributorStockist = async (distributor) => {
  if (!distributor || !distributor.code) return;
  const existingStockist = await prisma.stockist.findFirst({
    where: { code: distributor.code },
  });
  const payload = {
    name: distributor.name,
    code: distributor.code,
    mobile: distributor.mobile || "0000000000",
    email: distributor.email || null,
    address: distributor.address || null,
    drugLicenseNumber: distributor.drugLicenseNumber || null,
    isActive: distributor.status !== "Inactive",
  };
  if (existingStockist) {
    await prisma.stockist.update({
      where: { id: existingStockist.id },
      data: payload,
    });
  } else {
    await prisma.stockist.create({ data: payload });
  }
};

const getDistributorsService = async () => {
  const distributors = await repository.getDistributorsRepo();
  try {
    const codes = distributors.map((d) => d.code).filter(Boolean);
    if (codes.length === 0) return distributors;

    const stockists = await prisma.stockist.findMany({
      where: { code: { in: codes } },
      include: {
        invoices: {
          where: { status: { not: "CANCELLED" } },
          orderBy: { invoiceDate: "desc" },
        },
        retailerOrders: {
          orderBy: { orderDate: "desc" },
          take: 5,
        },
      },
    });
    const stockistByCode = new Map(stockists.map((s) => [s.code, s]));

    const now = new Date();
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const fyStart = new Date(`${fyStartYear}-04-01T00:00:00.000Z`);

    return distributors.map((d) => {
      const s = d.code ? stockistByCode.get(d.code) : null;
      const invoices = s?.invoices || [];
      const orders = s?.retailerOrders || [];
      const outstanding = invoices.reduce((sum, inv) => sum + Number(inv.outstandingAmount || 0), 0);
      const ytdSales = invoices
        .filter((inv) => new Date(inv.invoiceDate) >= fyStart)
        .reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);
      const lastOrderDate = orders[0]?.orderDate || invoices[0]?.invoiceDate || null;

      return {
        ...d,
        outstanding,
        ytdSales,
        lastOrder: lastOrderDate ? new Date(lastOrderDate).toISOString().split("T")[0] : null,
        recentOrders: orders.map((o) => ({
          id: o.orderNumber || String(o.id),
          date: o.orderDate ? new Date(o.orderDate).toISOString().split("T")[0] : "-",
          amount: Number(o.totalAmount || 0),
          status: o.status || "PENDING",
        })),
      };
    });
  } catch (err) {
    console.warn("Could not aggregate distributor financials:", err.message);
    return distributors;
  }
};

const createDistributorService = async (data) => {
  if (!data.code || data.code.startsWith("DSP")) {
    const existing = await repository.getDistributorsRepo();
    let maxNumber = 0;
    existing.forEach((r) => {
      if (r.code && (r.code.startsWith("DIST-") || r.code.startsWith("DSP"))) {
        const numStr = r.code.replace("DIST-", "").replace("DSP", "");
        const num = parseInt(numStr, 10);
        if (!isNaN(num) && num > maxNumber) {
          maxNumber = num;
        }
      }
    });
    data.code = `DIST-${String(maxNumber + 1).padStart(3, "0")}`;
  }

  const created = await repository.createDistributorRepo(data);

  try {
    await syncDistributorStockist(created);
  } catch (err) {
    console.error("Failed to sync stockist record for distributor:", err);
  }

  if (data.password) {
    try {
      await syncDistributorUser(created, data);
    } catch (err) {
      console.error("Failed to create user record for distributor:", err);
    }
  }

  return created;
};

const updateDistributorService = async (id, data) => {
  const updated = await repository.updateDistributorRepo(id, data);

  try {
    await syncDistributorStockist(updated);
  } catch (err) {
    console.error("Failed to sync stockist record for distributor:", err);
  }

  try {
    await syncDistributorUser(updated, data);
  } catch (err) {
    console.error("Failed to update user record for distributor:", err);
  }

  return updated;
};

module.exports = {
  getDistributorsService,
  createDistributorService,
  updateDistributorService,
};
