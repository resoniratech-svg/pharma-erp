const prisma = require("../config/db");

const MR_INCLUDE = {
  include: {
    user: {
      include: {
        employee: true,
      },
    },
  },
};

function parseOptionalDate(val) {
  if (!val) return null;
  const str = String(val).trim();
  if (!str) return null;
  // Support DD-MM-YYYY
  if (/^\d{2}-\d{2}-\d{4}$/.test(str)) {
    const [d, m, y] = str.split("-");
    const parsed = new Date(`${y}-${m}-${d}T00:00:00`);
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function parseVisitDateTime(dateInput, timeInput) {
  let baseDate = parseOptionalDate(dateInput) || new Date();
  if (timeInput && String(timeInput).trim()) {
    const cleanTime = String(timeInput).trim();
    const match = cleanTime.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if (match) {
      let hours = parseInt(match[1], 10);
      const mins = parseInt(match[2], 10);
      const ampm = match[3] ? match[3].toUpperCase() : null;
      if (ampm === "PM" && hours < 12) hours += 12;
      if (ampm === "AM" && hours === 12) hours = 0;
      if (hours >= 0 && hours <= 23 && mins >= 0 && mins <= 59) {
        baseDate = new Date(
          baseDate.getFullYear(),
          baseDate.getMonth(),
          baseDate.getDate(),
          hours,
          mins,
          0
        );
      }
    }
  }
  return baseDate;
}

async function ensureMrRecordForEmployee(tx, emp) {
  if (!emp) return null;
  if (emp.userId) {
    const existingByUser = await tx.mR.findUnique({ where: { userId: emp.userId } });
    if (existingByUser) return existingByUser;
  }
  const existingByCode = emp.employeeCode
    ? await tx.mR.findFirst({
        where: { mrCode: { equals: emp.employeeCode, mode: "insensitive" } },
      })
    : null;
  if (existingByCode) {
    if (!existingByCode.userId && emp.userId) {
      return tx.mR.update({
        where: { id: existingByCode.id },
        data: { userId: emp.userId },
      });
    }
    return existingByCode;
  }

  const uniqueCode = emp.employeeCode || `MR-${emp.id}-${Date.now().toString().slice(-4)}`;
  return tx.mR.create({
    data: {
      companyId: emp.companyId || 1,
      mrCode: uniqueCode,
      name: emp.name || "Medical Representative",
      mobile: emp.mobile || "0000000000",
      email: emp.email || null,
      territory: emp.territory || emp.area || emp.headquarters || null,
      userId: emp.userId || null,
      status: "ACTIVE",
    },
  });
}

async function ensureMrRecordForUser(tx, user, employee = null) {
  if (!user || !user.id) return null;
  const existingByUser = await tx.mR.findUnique({ where: { userId: Number(user.id) } });
  if (existingByUser) return existingByUser;

  const emp = employee || user.employee || null;
  const preferredCode = emp?.employeeCode || (user.role === "MEDICAL_REPRESENTATIVE" ? `MR-${user.id}` : `MGR-${user.id}`);

  const unlinkedOrClauses = [];
  if (emp?.employeeCode) {
    unlinkedOrClauses.push({ mrCode: { equals: emp.employeeCode, mode: "insensitive" }, userId: null });
  }
  if (user.email) {
    unlinkedOrClauses.push({ email: { equals: user.email, mode: "insensitive" }, userId: null });
  }
  if (unlinkedOrClauses.length > 0) {
    const unlinked = await tx.mR.findFirst({ where: { OR: unlinkedOrClauses } });
    if (unlinked) {
      return tx.mR.update({
        where: { id: unlinked.id },
        data: { userId: Number(user.id) },
      });
    }
  }

  let uniqueCode = preferredCode;
  const codeConflict = await tx.mR.findFirst({
    where: { mrCode: { equals: uniqueCode, mode: "insensitive" } },
  });
  if (codeConflict) {
    uniqueCode = `${preferredCode}-${user.id}-${Date.now().toString().slice(-4)}`;
  }

  return tx.mR.create({
    data: {
      companyId: user.companyId || emp?.companyId || 1,
      mrCode: uniqueCode,
      name: emp?.name || user.name || user.role || "Medical Representative",
      mobile: user.mobile || emp?.mobile || "0000000000",
      email: user.email || emp?.email || null,
      territory: emp?.territory || emp?.area || emp?.headquarters || null,
      userId: Number(user.id),
      status: "ACTIVE",
    },
  });
}

async function resolveMrForVisit(tx, scope, input = {}) {
  const reqMrId = input.mrId ? Number(input.mrId) : null;
  const reqMrCode = input.mrCode ? String(input.mrCode).trim() : "";
  const reqMrName = input.mrName ? String(input.mrName).trim() : "";

  if (scope.isMR) {
    if (scope.mr) return scope.mr;
    if (scope.employee) return ensureMrRecordForEmployee(tx, scope.employee);
    if (scope.user) {
      return tx.mR.create({
        data: {
          mrCode: scope.user.employeeCode || `MR-${scope.user.id}`,
          name: scope.user.name || "Medical Representative",
          mobile: scope.user.mobile || "0000000000",
          email: scope.user.email || null,
          userId: scope.user.id,
          status: "ACTIVE",
        },
      });
    }
    throw new Error("MR profile not found for current user.");
  }

  let matchedMr = null;

  if (reqMrId && !isNaN(reqMrId)) {
    matchedMr = await tx.mR.findUnique({ where: { id: reqMrId } });
  }

  if (!matchedMr && reqMrCode) {
    matchedMr = await tx.mR.findFirst({
      where: { mrCode: { equals: reqMrCode, mode: "insensitive" } },
    });
    if (!matchedMr) {
      const emp = await tx.employee.findFirst({
        where: { employeeCode: { equals: reqMrCode, mode: "insensitive" } },
      });
      if (emp) matchedMr = await ensureMrRecordForEmployee(tx, emp);
    }
  }

  if (!matchedMr && reqMrName) {
    matchedMr = await tx.mR.findFirst({
      where: { name: { equals: reqMrName, mode: "insensitive" } },
    });
    if (!matchedMr) {
      const emp = await tx.employee.findFirst({
        where: {
          name: { equals: reqMrName, mode: "insensitive" },
          designation: "Medical Representative",
        },
      });
      if (emp) matchedMr = await ensureMrRecordForEmployee(tx, emp);
    }
  }

  if (scope.isHierarchyRole) {
    if (!matchedMr) {
      if (scope.mr) return scope.mr;
      if (scope.allowedMrIds && scope.allowedMrIds.length === 1) {
        return tx.mR.findUnique({ where: { id: scope.allowedMrIds[0] } });
      }
      throw new Error(
        `Please specify a valid MR Code or MR Name in your team${reqMrCode || reqMrName ? ` (${reqMrCode || reqMrName} not found)` : ""}.`
      );
    }

    const allowedSet = new Set(scope.allowedMrIds || []);
    if (!allowedSet.has(matchedMr.id)) {
      const linkedEmp = matchedMr.userId
        ? await tx.employee.findFirst({ where: { userId: matchedMr.userId } })
        : null;
      const empAllowed = linkedEmp && (scope.allowedEmployeeIds || []).includes(linkedEmp.id);
      if (!empAllowed) {
        throw new Error(`MR "${matchedMr.name}" is outside your reporting hierarchy.`);
      }
    }
    return matchedMr;
  }

  if (matchedMr) return matchedMr;

  if (scope.isAdmin || scope.isOperationalStaff) {
    const firstMr = await tx.mR.findFirst({ orderBy: { id: "asc" } });
    if (firstMr) return firstMr;
  }

  throw new Error("Could not resolve a valid Medical Representative.");
}

async function resolveOrCreateDoctor(tx, input = {}) {
  if (input.doctorId) {
    const idNum = Number(input.doctorId);
    if (!isNaN(idNum) && idNum > 0) {
      const byId = await tx.doctor.findUnique({ where: { id: idNum } });
      if (byId) return byId;
    }
  }

  const name = String(input.doctorName || input.name || "").trim();
  if (!name) {
    throw new Error("Doctor Name is required.");
  }

  const existing = await tx.doctor.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
  });
  if (existing) return existing;

  const clinic = String(input.clinic || input.hospital || input.address || "Clinic").trim();
  const specialty = String(input.specialty || input.specialization || "General").trim();
  const code = `DOC-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  return tx.doctor.create({
    data: {
      doctorCode: code,
      name,
      specialization: specialty || "General",
      hospital: clinic || "Clinic",
      address: clinic || "Clinic",
      mobile: input.mobile ? String(input.mobile).trim() : null,
      territory: input.territory ? String(input.territory).trim() : "Default Territory",
      isActive: true,
    },
  });
}

async function resolveOrCreateChemist(tx, input = {}) {
  if (input.chemistId) {
    const idNum = Number(input.chemistId);
    if (!isNaN(idNum) && idNum > 0) {
      const byId = await tx.chemist.findUnique({ where: { id: idNum } });
      if (byId) return byId;
    }
  }

  const name = String(input.chemistName || input.partyName || input.name || "").trim();
  if (!name) {
    throw new Error("Chemist Name is required.");
  }

  const existing = await tx.chemist.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
  });
  if (existing) return existing;

  const code = `CHM-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
  return tx.chemist.create({
    data: {
      chemistCode: code,
      name,
      mobile: input.mobile ? String(input.mobile).trim() : null,
      address: String(input.location || input.address || input.shopName || "Market Area").trim(),
      territory: input.territory ? String(input.territory).trim() : "Default Territory",
      isActive: true,
    },
  });
}

async function resolveOrCreateStockist(tx, input = {}) {
  const code = String(input.stockistCode || input.distributorCode || "").trim();
  const name = String(input.stockistName || input.distributorName || input.partyName || input.chemistName || input.name || "").trim();

  if (code) {
    const byCode = await tx.stockist.findFirst({
      where: { code: { equals: code, mode: "insensitive" } },
    });
    if (byCode) return byCode;
  }

  if (name) {
    const byName = await tx.stockist.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
    });
    if (byName) return byName;
  }

  if (input.stockistId) {
    const idNum = Number(input.stockistId);
    if (!isNaN(idNum) && idNum > 0) {
      const byId = await tx.stockist.findUnique({ where: { id: idNum } });
      if (byId) return byId;

      // In case frontend passed Distributor.id from /api/distributors
      const dist = await tx.distributor.findUnique({ where: { id: idNum } });
      if (dist) {
        const matchedStockist = await tx.stockist.findFirst({
          where: {
            OR: [
              dist.code ? { code: { equals: dist.code, mode: "insensitive" } } : undefined,
              dist.name ? { name: { equals: dist.name, mode: "insensitive" } } : undefined,
            ].filter(Boolean),
          },
        });
        if (matchedStockist) return matchedStockist;

        return tx.stockist.create({
          data: {
            name: dist.name,
            code: dist.code || `STK-${Date.now().toString().slice(-6)}`,
            mobile: dist.mobile || "0000000000",
            email: dist.email || null,
            address: dist.address || null,
            drugLicenseNumber: dist.drugLicenseNumber || null,
            isActive: true,
          },
        });
      }
    }
  }

  if (!name) {
    throw new Error("Stockist Name is required.");
  }

  const generatedCode = code || `STK-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    return tx.stockist.create({
    data: {
      name,
      code: generatedCode,
      mobile: String(input.mobile || "0000000000").trim(),
      address: String(input.location || input.firmLocation || input.clinic || input.address || input.shopName || "Stockist Address").trim(),
      isActive: true,
    },
  });
}

async function incrementMonthlyVisitTarget(tx, mrId, visitDate, fieldName) {
  try {
    const d = new Date(visitDate || new Date());
    const month = d.getMonth() + 1;
    const year = d.getFullYear();
    await tx.target.updateMany({
      where: { mrId: Number(mrId), month, year },
      data: { [fieldName]: { increment: 1 } },
    });
  } catch (err) {
    console.error(`Failed to increment ${fieldName}:`, err.message);
  }
}

module.exports = {
  MR_INCLUDE,
  parseOptionalDate,
  parseVisitDateTime,
  ensureMrRecordForEmployee,
  ensureMrRecordForUser,
  resolveMrForVisit,
  resolveOrCreateDoctor,
  resolveOrCreateChemist,
  resolveOrCreateStockist,
  incrementMonthlyVisitTarget,
};
