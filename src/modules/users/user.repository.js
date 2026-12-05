const prisma = require("../../config/db");

const userPublicSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  companyId: true,
  currentDeviceId: true,
  mobile: true,
  profileImage: true,
  linkedDistributorCode: true,
  linkedRetailerCode: true,
  createdAt: true,
};

const findAllUsers = async (requestingUser = null) => {
  const where = {};
  if (requestingUser && requestingUser.role !== "SUPER_ADMIN") {
    where.companyId = requestingUser.companyId || -1;
    where.role = { not: "SUPER_ADMIN" };
  }
  return prisma.user.findMany({
    where,
    select: userPublicSelect,
    orderBy: { id: "desc" },
  });
};

const findUserById = async (id, requestingUser = null) => {
  const user = await prisma.user.findUnique({
    where: {
      id: Number(id),
    },
    select: userPublicSelect,
  });
  if (
    user &&
    requestingUser &&
    requestingUser.role !== "SUPER_ADMIN" &&
    user.companyId !== requestingUser.companyId
  ) {
    throw new Error("Unauthorized access to user");
  }
  return user;
};

const updateUserById = async (id, data, requestingUser = null) => {
  const existing = await findUserById(id, requestingUser);
  if (!existing) throw new Error("User not found");
  const safeData = { ...data };
  if (requestingUser && requestingUser.role !== "SUPER_ADMIN") {
    delete safeData.companyId;
    if (safeData.role === "SUPER_ADMIN") {
      throw new Error("Only Super Admin can assign Super Admin role.");
    }
  }
  return prisma.user.update({
    where: {
      id: Number(id),
    },
    data: safeData,
    select: userPublicSelect,
  });
};

const softDeleteUser = async (id, requestingUser = null) => {
  const existing = await findUserById(id, requestingUser);
  if (!existing) throw new Error("User not found");
  return prisma.user.update({
    where: {
      id: Number(id),
    },
    data: {
      isActive: false,
    },
    select: userPublicSelect,
  });
};

module.exports = {
  findAllUsers,
  findUserById,
  updateUserById,
  softDeleteUser,
};