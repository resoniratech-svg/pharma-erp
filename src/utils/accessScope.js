const prisma = require("../config/db");

const ADMIN_ROLES = new Set([
  "SUPER_ADMIN",
  "ADMIN",
  "COMPANY_ADMIN",
  "Super Admin",
  "Company Admin",
  "System Administrator",
]);

const HIERARCHY_ROLES = new Set([
  "NATIONAL_SALES_HEAD",
  "REGIONAL_SALES_MANAGER",
  "AREA_SALES_MANAGER",
  "MEDICAL_REPRESENTATIVE",
]);

const OPERATIONAL_ROLES = new Set([
  "WAREHOUSE_MANAGER",
  "ACCOUNTANT",
  "TRANSPORT_STAFF",
]);

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function isAdminRole(role) {
  return ADMIN_ROLES.has(role);
}

function isHierarchyRole(role) {
  return HIERARCHY_ROLES.has(role);
}

function isOperationalRole(role) {
  return OPERATIONAL_ROLES.has(role);
}

function isRealIdentifier(value) {
  const normalized = normalizeText(value);
  return Boolean(normalized && normalized !== "0000000000" && normalized !== "n/a");
}

async function findMatchingDistributor(user) {
  if (!user) return null;
  if (isRealIdentifier(user.linkedDistributorCode)) {
    const byCode = await prisma.distributor.findFirst({
      where: { code: user.linkedDistributorCode },
    });
    if (byCode) return byCode;
  }
  const orClauses = [];
  if (isRealIdentifier(user.email)) orClauses.push({ email: { equals: user.email, mode: "insensitive" } });
  if (isRealIdentifier(user.mobile)) orClauses.push({ mobile: user.mobile });
  if (isRealIdentifier(user.name)) orClauses.push({ name: { equals: user.name, mode: "insensitive" } });
  if (orClauses.length === 0) return null;
  return prisma.distributor.findFirst({ where: { OR: orClauses } });
}

async function findMatchingStockist(user, distributor) {
  const code = isRealIdentifier(user?.linkedDistributorCode)
    ? user.linkedDistributorCode
    : isRealIdentifier(distributor?.code)
      ? distributor.code
      : null;
  if (code) {
    const byCode = await prisma.stockist.findFirst({ where: { code } });
    if (byCode) return byCode;
  }
  const orClauses = [];
  const email = distributor?.email || user?.email;
  const mobile = distributor?.mobile || user?.mobile;
  const name = distributor?.name || user?.name;
  if (isRealIdentifier(email)) orClauses.push({ email: { equals: email, mode: "insensitive" } });
  if (isRealIdentifier(mobile)) orClauses.push({ mobile });
  if (isRealIdentifier(name)) orClauses.push({ name: { equals: name, mode: "insensitive" } });
  if (orClauses.length === 0) return null;
  return prisma.stockist.findFirst({ where: { OR: orClauses } });
}

async function findMatchingRetailer(user) {
  if (!user) return null;
  if (isRealIdentifier(user.linkedRetailerCode)) {
    const byCode = await prisma.retailer.findFirst({
      where: { code: user.linkedRetailerCode },
    });
    if (byCode) return byCode;
  }
  const orClauses = [];
  if (isRealIdentifier(user.email)) orClauses.push({ email: { equals: user.email, mode: "insensitive" } });
  if (isRealIdentifier(user.mobile)) orClauses.push({ mobile: user.mobile });
  if (isRealIdentifier(user.name)) orClauses.push({ name: { equals: user.name, mode: "insensitive" } });
  if (orClauses.length === 0) return null;
  return prisma.retailer.findFirst({ where: { OR: orClauses } });
}

/**
 * Resolves the authenticated user's entity links and reporting subtree.
 * Memoized on `req._accessScopePromise` when passed the Express request.
 */
async function resolveUserScope(reqOrUser) {
  const isReq = reqOrUser && typeof reqOrUser === "object" && "headers" in reqOrUser;
  if (isReq && reqOrUser._accessScopePromise) {
    return reqOrUser._accessScopePromise;
  }

  const reqUser = isReq ? reqOrUser.user : reqOrUser;

  const compute = async () => {
    if (!reqUser || !reqUser.id) {
      return {
        user: null,
        role: null,
        isAdmin: false,
        isOperationalStaff: false,
        isHierarchyRole: false,
        isDistributor: false,
        isRetailer: false,
        isMR: false,
        distributor: null,
        stockist: null,
        retailer: null,
        mr: null,
        employee: null,
        directSubordinateEmployeeIds: [],
        subordinateEmployeeIds: [],
        allowedEmployeeIds: [],
        allowedUserIds: [],
        allowedMrIds: [],
      };
    }

    const user = await prisma.user.findUnique({
      where: { id: Number(reqUser.id) },
      include: {
        employee: true,
        mr: true,
      },
    });

    const role = user?.role || reqUser.role;
    const isAdmin = isAdminRole(role);
    const isOperationalStaff = isOperationalRole(role);
    const hierarchyRole = isHierarchyRole(role);
    const isDistributor = role === "DISTRIBUTOR";
    const isRetailer = role === "RETAILER";
    const isMR = role === "MEDICAL_REPRESENTATIVE";

    let distributor = null;
    let stockist = null;
    let retailer = null;
    let mr = user?.mr || null;
    const employee = user?.employee || null;

    if (isDistributor) {
      distributor = await findMatchingDistributor(user);
      stockist = await findMatchingStockist(user, distributor);
    }

    if (isRetailer) {
      retailer = await findMatchingRetailer(user);
    }

    let directSubordinateEmployeeIds = [];
    let subordinateEmployeeIds = [];
    let allowedEmployeeIds = [];
    let allowedUserIds = user ? [user.id] : [];
    let allowedMrIds = mr ? [mr.id] : [];

    if (hierarchyRole && employee) {
      const allEmployees = await prisma.employee.findMany({
        select: {
          id: true,
          userId: true,
          reportsToId: true,
          designation: true,
          name: true,
          email: true,
        },
      });

      const childrenMap = new Map();
      for (const emp of allEmployees) {
        if (emp.reportsToId) {
          if (!childrenMap.has(emp.reportsToId)) childrenMap.set(emp.reportsToId, []);
          childrenMap.get(emp.reportsToId).push(emp);
        }
      }

      directSubordinateEmployeeIds = (childrenMap.get(employee.id) || []).map((e) => e.id);

      const visited = new Set([employee.id]);
      const queue = [...directSubordinateEmployeeIds];
      const userIdSet = new Set(user ? [user.id] : []);

      while (queue.length > 0) {
        const currentId = queue.shift();
        if (visited.has(currentId)) continue;
        visited.add(currentId);
        subordinateEmployeeIds.push(currentId);

        const empNode = allEmployees.find((e) => e.id === currentId);
        if (empNode && empNode.userId) {
          userIdSet.add(empNode.userId);
        }

        const kids = childrenMap.get(currentId) || [];
        for (const kid of kids) {
          if (!visited.has(kid.id)) queue.push(kid.id);
        }
      }

      allowedEmployeeIds = Array.from(visited);
      allowedUserIds = Array.from(userIdSet);

      if (allowedUserIds.length > 0) {
        const mrs = await prisma.mR.findMany({
          where: { userId: { in: allowedUserIds } },
          select: { id: true },
        });
        const mrIdSet = new Set(allowedMrIds);
        for (const m of mrs) mrIdSet.add(m.id);
        allowedMrIds = Array.from(mrIdSet);
      }
    }

    return {
      user,
      role,
      isAdmin,
      isOperationalStaff,
      isHierarchyRole: hierarchyRole,
      isDistributor,
      isRetailer,
      isMR,
      distributor,
      stockist,
      retailer,
      mr,
      employee,
      directSubordinateEmployeeIds,
      subordinateEmployeeIds,
      allowedEmployeeIds,
      allowedUserIds,
      allowedMrIds,
    };
  };

  if (isReq) {
    reqOrUser._accessScopePromise = compute();
    return reqOrUser._accessScopePromise;
  }

  return compute();
}

function getDistributorIdentitySet(scope) {
  const names = new Set();
  const codes = new Set();
  if (scope.distributor?.name) names.add(normalizeText(scope.distributor.name));
  if (scope.stockist?.name) names.add(normalizeText(scope.stockist.name));
  if (scope.user?.name) names.add(normalizeText(scope.user.name));
  if (scope.distributor?.code) codes.add(normalizeText(scope.distributor.code));
  if (scope.stockist?.code) codes.add(normalizeText(scope.stockist.code));
  if (scope.user?.linkedDistributorCode) codes.add(normalizeText(scope.user.linkedDistributorCode));
  return { names, codes };
}

function canAccessRetailerOrder(scope, order) {
  if (!order) return false;
  if (scope.isAdmin || scope.isOperationalStaff) return true;
  if (scope.isDistributor) {
    if (scope.stockist && order.stockistId === scope.stockist.id) return true;
    if (scope.stockist && order.retailer?.stockistId === scope.stockist.id) return true;
    const { codes, names } = getDistributorIdentitySet(scope);
    if (order.stockist?.code && codes.has(normalizeText(order.stockist.code))) return true;
    if (order.stockist?.name && names.has(normalizeText(order.stockist.name))) return true;
    return false;
  }
  if (scope.isRetailer) {
    if (scope.retailer && order.retailerId === scope.retailer.id) return true;
    if (scope.retailer?.code && order.retailer?.code && normalizeText(order.retailer.code) === normalizeText(scope.retailer.code)) {
      return true;
    }
    return false;
  }
  if (scope.isHierarchyRole) {
    return Boolean(order.mrId && scope.allowedMrIds.includes(order.mrId));
  }
  return false;
}

async function getDistributorAccessibleOrderKeys(scope) {
  const keys = new Set();
  if (!scope?.isDistributor) return keys;
  try {
    const orders = await prisma.retailerOrder.findMany({
      include: {
        stockist: { select: { id: true, code: true, name: true } },
        retailer: { select: { id: true, stockistId: true } },
      },
    });
    for (const o of orders) {
      if (canAccessRetailerOrder(scope, o)) {
        if (o.orderNumber) keys.add(normalizeText(o.orderNumber));
        keys.add(normalizeText(String(o.id)));
      }
    }
  } catch (e) {
    console.warn("Error resolving distributor accessible order keys:", e.message);
  }
  return keys;
}

function canAccessDispatch(scope, dispatch, accessibleOrderKeys = null) {
  if (!dispatch) return false;
  if (scope.isAdmin || scope.isOperationalStaff) return true;
  if (scope.isDistributor) {
    const { names, codes } = getDistributorIdentitySet(scope);
    const cust = normalizeText(dispatch.customerName);
    if (cust && (names.has(cust) || codes.has(cust))) return true;

    const src = normalizeText(dispatch.sourceWarehouse);
    if (src && (names.has(src) || codes.has(src))) return true;

    if (Array.isArray(dispatch.products)) {
      const prodMatch = dispatch.products.some((p) => {
        const dc = normalizeText(p?.distributorCode);
        const dn = normalizeText(p?.distributorName);
        return (dc && codes.has(dc)) || (dn && names.has(dn));
      });
      if (prodMatch) return true;
    }

    const ordKey = normalizeText(dispatch.orderId);
    if (ordKey && accessibleOrderKeys && accessibleOrderKeys.has(ordKey)) {
      return true;
    }
    return false;
  }
  return false;
}

function canAccessInvoice(scope, invoice) {
  if (!invoice) return false;
  if (scope.isAdmin || scope.isOperationalStaff) return true;
  const invType = String(invoice.invoiceType || invoice.jsonPayload?.invoiceType || '').toUpperCase();
  if (scope.isRetailer) {
    if (!scope.retailer) return false;
    if (invType === "DISTRIBUTOR" || (!invoice.retailerId && invoice.stockistId)) return false;
    if (invoice.retailerId === scope.retailer.id) return true;
    const retCode = normalizeText(scope.retailer.code);
    if (retCode && (normalizeText(invoice.retailer?.code) === retCode || normalizeText(invoice.jsonPayload?.retailerCode) === retCode)) {
      return true;
    }
    return false;
  }
  if (scope.isDistributor) {
    if (scope.stockist && invoice.stockistId && invoice.stockistId === scope.stockist.id) return true;
    if (scope.stockist && invoice.retailer?.stockistId === scope.stockist.id) return true;
    const { names, codes } = getDistributorIdentitySet(scope);
    if (invoice.stockist?.code && codes.has(normalizeText(invoice.stockist.code))) return true;
    if (invoice.stockist?.name && names.has(normalizeText(invoice.stockist.name))) return true;
    const payloadBuyer = normalizeText(invoice.jsonPayload?.customerName || invoice.jsonPayload?.distributorName);
    const payloadCode = normalizeText(invoice.jsonPayload?.distributorCode);
    if (payloadBuyer && names.has(payloadBuyer)) return true;
    if (payloadCode && codes.has(payloadCode)) return true;
    return false;
  }
  return false;
}

function canAccessCreditNote(scope, cn) {
  if (!cn) return false;
  if (scope.isAdmin || scope.isOperationalStaff) return true;
  if (scope.isDistributor) {
    if (scope.distributor && cn.distributorId === scope.distributor.id) return true;
    if (scope.stockist && cn.retailer?.stockistId === scope.stockist.id) return true;
    return false;
  }
  if (scope.isRetailer) {
    return Boolean(scope.retailer && cn.retailerId === scope.retailer.id);
  }
  if (scope.isHierarchyRole) {
    return Boolean(cn.mrId && scope.allowedMrIds.includes(cn.mrId));
  }
  return false;
}

function createForbiddenError(message = "Access denied: you do not have permission to access this record.") {
  const err = new Error(message);
  err.statusCode = 403;
  return err;
}

module.exports = {
  ADMIN_ROLES,
  HIERARCHY_ROLES,
  OPERATIONAL_ROLES,
  isAdminRole,
  isHierarchyRole,
  isOperationalRole,
  resolveUserScope,
  canAccessRetailerOrder,
  canAccessDispatch,
  getDistributorAccessibleOrderKeys,
  canAccessInvoice,
  canAccessCreditNote,
  createForbiddenError,
};
