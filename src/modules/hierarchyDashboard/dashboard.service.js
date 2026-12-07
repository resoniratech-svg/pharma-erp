const prisma = require("../../config/db");
const employeeRepo = require("../salesOrganization/employee.repository");
const targetRepo = require("../targetAllocation/targetAllocation.repository");
const { resolveUserScope } = require("../../utils/accessScope");

const parseFinancialYearBounds = (financialYear = "2026-27") => {
  const match = String(financialYear || "").match(/^(\d{4})-(\d{2})$/);
  if (match) {
    const startYear = Number(match[1]);
    return {
      start: new Date(Date.UTC(startYear, 3, 1, 0, 0, 0)),
      end: new Date(Date.UTC(startYear + 1, 2, 31, 23, 59, 59, 999)),
    };
  }
  const now = new Date();
  const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return {
    start: new Date(Date.UTC(fyStartYear, 3, 1, 0, 0, 0)),
    end: new Date(Date.UTC(fyStartYear + 1, 2, 31, 23, 59, 59, 999)),
  };
};

const fetchPendingActivitiesForMrIds = async (mrIds = null, limit = 15) => {
  if (Array.isArray(mrIds) && mrIds.length === 0) return [];
  const mrFilter = Array.isArray(mrIds) ? { mrId: { in: mrIds } } : {};

  try {
    const [tourPlans, dailyReports, leaves, expenses] = await Promise.all([
      prisma.tourPlan.findMany({
        where: { ...mrFilter, status: "PLANNED" },
        include: { mr: { select: { name: true, territory: true } } },
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.dailyReport.findMany({
        where: { ...mrFilter, status: "SUBMITTED" },
        include: { mr: { select: { name: true, territory: true } } },
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.leaveRequest.findMany({
        where: { ...mrFilter, status: "PENDING" },
        include: { mr: { select: { name: true, territory: true } } },
        orderBy: { appliedAt: "desc" },
        take: limit,
      }),
      prisma.expenseClaim.findMany({
        where: { ...mrFilter, status: "PENDING" },
        include: { mr: { select: { name: true, territory: true } } },
        orderBy: { submittedAt: "desc" },
        take: limit,
      }),
    ]);

    const combined = [
      ...tourPlans.map((t) => ({
        id: `TP-${t.id}`,
        type: "Tour Plan",
        mr: t.mr?.name || "MR",
        date: new Date(t.tourDate).toLocaleDateString("en-IN"),
        territory: t.territory || t.mr?.territory || "-",
        status: "Pending Approval",
        sortTime: new Date(t.createdAt).getTime(),
      })),
      ...dailyReports.map((d) => ({
        id: `DCR-${d.id}`,
        type: "Daily Call Report",
        mr: d.mr?.name || "MR",
        date: new Date(d.reportDate).toLocaleDateString("en-IN"),
        territory: d.mr?.territory || "-",
        status: "Pending Review",
        sortTime: new Date(d.createdAt).getTime(),
      })),
      ...leaves.map((l) => ({
        id: `LV-${l.id}`,
        type: `Leave (${l.leaveType})`,
        mr: l.mr?.name || "MR",
        date: `${new Date(l.fromDate).toLocaleDateString("en-IN")} - ${new Date(l.toDate).toLocaleDateString("en-IN")}`,
        territory: l.mr?.territory || "-",
        status: "Pending",
        sortTime: new Date(l.appliedAt).getTime(),
      })),
      ...expenses.map((e) => ({
        id: `EXP-${e.id}`,
        type: `Expense (${e.expenseType})`,
        mr: e.mr?.name || "MR",
        date: new Date(e.expenseDate).toLocaleDateString("en-IN"),
        territory: `₹${Number(e.amount || 0).toLocaleString("en-IN")}`,
        status: "Pending",
        sortTime: new Date(e.submittedAt).getTime(),
      })),
    ];

    combined.sort((a, b) => b.sortTime - a.sortTime);
    return combined.slice(0, limit).map(({ sortTime, ...rest }) => rest);
  } catch (e) {
    console.warn("Error fetching pending activities:", e.message);
    return [];
  }
};

const getNSMDashboardKPIs = async (financialYear = "2026-27", user = null) => {
  const scope = user ? await resolveUserScope(user) : { isAdmin: true, allowedEmployeeIds: [], subordinateEmployeeIds: [], employee: null };
  const { start: fyStart, end: fyEnd } = parseFinancialYearBounds(financialYear);

  // 1. National targets
  const allNationalTargets = await targetRepo.getNationalTargetsRepo({
    financialYear,
    status: "Active",
  });
  const nationalTargets = (!scope.isAdmin && scope.employee)
    ? allNationalTargets.filter((t) => !t.createdByEmployeeId || t.createdByEmployeeId === scope.employee.id)
    : (scope.isAdmin ? allNationalTargets : []);

  const totalNationalTarget = nationalTargets.reduce(
    (sum, t) => sum + Number(t.targetAmount),
    0
  );

  const effectiveNationalTarget = totalNationalTarget;

  // 2. Allocations & Achievements
  const allAllocations = await targetRepo.getTargetAllocationsRepo({
    financialYear,
    status: "Active",
  });
  const allocations = scope.isAdmin
    ? allAllocations
    : scope.employee
      ? allAllocations.filter((a) => scope.allowedEmployeeIds.includes(a.allocatedToEmployeeId) || a.allocatedByEmployeeId === scope.employee.id)
      : [];

  const totalAchieved = allocations.reduce(
    (sum, a) => sum + Number(a.achievedAmount),
    0
  );

  const remainingTarget = Math.max(0, effectiveNationalTarget - totalAchieved);

  // 3. Active RSMs (scoped to NSM's reporting subtree if non-admin)
  const allRsms = await employeeRepo.getEmployeesRepo({
    designation: "Regional Sales Manager",
    status: "Active",
  });
  const rsms = scope.isAdmin
    ? allRsms
    : scope.employee
      ? allRsms.filter((r) => scope.subordinateEmployeeIds.includes(r.id))
      : [];

  // Calculate unique states covered
  const coveredStates = new Set();
  rsms.forEach((r) => {
    if (Array.isArray(r.states)) {
      r.states.forEach((s) => coveredStates.add(s));
    }
  });

  // Default master states pool of 28 states
  const stateCoveragePercentage = Math.min(
    100,
    Math.round((coveredStates.size / 28) * 100)
  );

  // 4. Monthly trend data from real Invoices in the FY
  const fyInvoices = await prisma.invoice.findMany({
    where: {
      status: { not: "CANCELLED" },
      invoiceDate: { gte: fyStart, lte: fyEnd },
    },
    select: { invoiceDate: true, totalAmount: true },
  }).catch(() => []);

  const fyMonths = [
    { name: "Apr", monthIdx: 3 },
    { name: "May", monthIdx: 4 },
    { name: "Jun", monthIdx: 5 },
    { name: "Jul", monthIdx: 6 },
    { name: "Aug", monthIdx: 7 },
    { name: "Sep", monthIdx: 8 },
    { name: "Oct", monthIdx: 9 },
    { name: "Nov", monthIdx: 10 },
    { name: "Dec", monthIdx: 11 },
    { name: "Jan", monthIdx: 0 },
    { name: "Feb", monthIdx: 1 },
    { name: "Mar", monthIdx: 2 },
  ];
  const monthlyTargetSplit = Math.round(effectiveNationalTarget / 12);
  const monthlyData = fyMonths.map((m) => {
    const monthSales = fyInvoices
      .filter((inv) => new Date(inv.invoiceDate).getMonth() === m.monthIdx)
      .reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);
    return {
      name: m.name,
      target: monthlyTargetSplit,
      sales: monthSales,
    };
  });

  // 5. Top States Calculation
  const stateMap = {};
  for (const allocation of allocations) {
    if (allocation.allocatedToEmployeeId) {
      const rsm = await employeeRepo.getEmployeeByIdRepo(allocation.allocatedToEmployeeId);
      if (rsm && rsm.states && rsm.states.length > 0) {
        const stateCount = rsm.states.length;
        rsm.states.forEach(state => {
          if (!stateMap[state]) stateMap[state] = { target: 0, achieved: 0 };
          stateMap[state].target += Number(allocation.targetAmount) / stateCount;
          stateMap[state].achieved += Number(allocation.achievedAmount) / stateCount;
        });
      }
    }
  }

  const topStates = Object.keys(stateMap).map(state => ({
    state,
    target: stateMap[state].target,
    achieved: stateMap[state].achieved,
    percent: stateMap[state].target > 0 
      ? ((stateMap[state].achieved / stateMap[state].target) * 100).toFixed(1) + '%' 
      : '0.0%'
  })).sort((a, b) => b.achieved - a.achieved).slice(0, 5);

  // 6. Top Products Calculation
  const topSellingItems = await prisma.invoiceItem.groupBy({
    by: ['productId'],
    _sum: { amount: true },
    orderBy: { _sum: { amount: 'desc' } },
    take: 5
  });

  const productIds = topSellingItems.map(item => item.productId);
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true }
  });

  const topProducts = topSellingItems.map(item => {
    const product = products.find(p => p.id === item.productId);
    return {
      name: product ? product.name : 'Unknown Product',
      totalSales: item._sum.amount
    };
  });

  // 7. Real pending approvals count across subordinate/org MRs
  let scopedMrIds = null;
  if (!scope.isAdmin) {
    const allowedUserIds = scope.allowedEmployeeIds.length > 0
      ? (await prisma.employee.findMany({
          where: { id: { in: scope.allowedEmployeeIds }, userId: { not: null } },
          select: { userId: true },
        })).map((e) => e.userId).filter(Boolean)
      : [];
    scopedMrIds = allowedUserIds.length > 0
      ? (await prisma.mR.findMany({ where: { userId: { in: allowedUserIds } }, select: { id: true } })).map((m) => m.id)
      : [];
  }
  const pendingFilter = Array.isArray(scopedMrIds) ? { mrId: { in: scopedMrIds } } : {};
  const [tpCount, dcrCount, leaveCount, expCount] = Array.isArray(scopedMrIds) && scopedMrIds.length === 0
    ? [0, 0, 0, 0]
    : await Promise.all([
        prisma.tourPlan.count({ where: { ...pendingFilter, status: "PLANNED" } }).catch(() => 0),
        prisma.dailyReport.count({ where: { ...pendingFilter, status: "SUBMITTED" } }).catch(() => 0),
        prisma.leaveRequest.count({ where: { ...pendingFilter, status: "PENDING" } }).catch(() => 0),
        prisma.expenseClaim.count({ where: { ...pendingFilter, status: "PENDING" } }).catch(() => 0),
      ]);

  return {
    topStates,
    topProducts,
    financialYear,
    nationalTarget: effectiveNationalTarget,
    achievedTarget: totalAchieved,
    remainingTarget,
    activeRSMCount: rsms.length,
    stateCoverage: stateCoveragePercentage,
    coveredStatesCount: coveredStates.size,
    pendingApprovals: tpCount + dcrCount + leaveCount + expCount,
    monthlyData,
    rsms: rsms.map((r) => ({
      id: r.employeeCode,
      name: r.name,
      states: r.states,
      headquarters: r.headquarters,
      status: r.status,
    })),
  };
};

const getRSMDashboardKPIs = async (userId, employeeId, financialYear = "2026-27", userRole = null) => {
  const scope = userId ? await resolveUserScope({ id: userId, role: userRole }) : null;
  let rsmEmployee = null;

  if (employeeId) {
    const reqEmpId = Number(employeeId);
    if (!scope || scope.isAdmin || scope.allowedEmployeeIds.includes(reqEmpId)) {
      rsmEmployee = await employeeRepo.getEmployeeByIdRepo(reqEmpId);
    }
  } else if (scope && scope.employee) {
    rsmEmployee = scope.employee;
  } else if (userId) {
    rsmEmployee = await employeeRepo.getEmployeeByUserIdRepo(Number(userId));
  }

  // Only allow default RSM fallback for Admins testing without employeeId
  if (!rsmEmployee && scope?.isAdmin) {
    const allRSMs = await employeeRepo.getEmployeesRepo({
      designation: "Regional Sales Manager",
      status: "Active",
    });
    if (allRSMs.length > 0) {
      rsmEmployee = allRSMs[0];
    }
  }

  if (!rsmEmployee) {
    return {
      assignedTarget: 0,
      allocatedTarget: 0,
      remainingTarget: 0,
      targetAchievement: 0,
      achievementPercentage: 0,
      activeAsmCount: 0,
      allocationStatus: "No Active RSM Profile Found",
      reportingAsms: [],
      pendingApprovals: 0,
      pendingActivities: [],
    };
  }

  // Get targets assigned to this RSM
  const assignedAllocations = await targetRepo.getTargetAllocationsRepo({
    allocatedToEmployeeId: rsmEmployee.id,
    financialYear,
    status: "Active",
  });

  const assignedTarget = assignedAllocations.reduce(
    (sum, a) => sum + Number(a.targetAmount),
    0
  );

  const targetAchievement = assignedAllocations.reduce(
    (sum, a) => sum + Number(a.achievedAmount),
    0
  );

  // Get ASMs reporting to this RSM
  const reportingAsms = await employeeRepo.getEmployeesRepo({
    designation: "Area Sales Manager",
    reportsToId: rsmEmployee.id,
    status: "Active",
  });
  const reportingAsmIds = new Set(reportingAsms.map((a) => a.id));

  // Get MRs under those ASMs (or directly under RSM) to fetch pending activities
  let pendingActivities = [];
  try {
    const asmAndRsmIds = [rsmEmployee.id, ...Array.from(reportingAsmIds)];
    const allActiveMrs = await employeeRepo.getEmployeesRepo({
      designation: "Medical Representative",
      status: "Active",
    });
    const rsmMrUserIds = allActiveMrs
      .filter((m) => m.reportsToId && asmAndRsmIds.includes(m.reportsToId))
      .map((m) => m.userId)
      .filter(Boolean);
    const rsmMrRecords = rsmMrUserIds.length > 0
      ? await prisma.mR.findMany({ where: { userId: { in: rsmMrUserIds } }, select: { id: true } })
      : [];
    const rsmMrIds = rsmMrRecords.map((m) => m.id);
    pendingActivities = await fetchPendingActivitiesForMrIds(rsmMrIds, 15);
  } catch (e) {
    console.warn("Error fetching RSM pending activities:", e.message);
  }

  // Get downstream allocations (either allocated by this RSM or allocated to reporting ASMs)
  const allYearAllocations = await targetRepo.getTargetAllocationsRepo({
    financialYear,
    status: "Active",
  });

  const downstreamAllocations = allYearAllocations.filter(
    (a) =>
      a.allocatedByEmployeeId === rsmEmployee.id ||
      (a.allocatedToEmployeeId && reportingAsmIds.has(a.allocatedToEmployeeId))
  );

  const allocatedTarget = downstreamAllocations.reduce(
    (sum, a) => sum + Number(a.targetAmount),
    0
  );

  const remainingTarget = Math.max(0, assignedTarget - allocatedTarget);

  const achievementPercentage =
    assignedTarget > 0 ? (targetAchievement / assignedTarget) * 100 : 0;

  let allocationStatus = "Pending Allocation";
  if (assignedTarget > 0) {
    if (remainingTarget === 0) allocationStatus = "Fully Allocated";
    else if (allocatedTarget > 0) allocationStatus = "Partially Allocated";
  }

  // Enrich reporting ASMs with real target allocation & subordinate MR counts/orders
  const allActiveMrsForAsms = await employeeRepo.getEmployeesRepo({
    designation: "Medical Representative",
    status: "Active",
  }).catch(() => []);
  const mrUserIdsAll = allActiveMrsForAsms.map((m) => m.userId).filter(Boolean);
  const mrRecordsAll = mrUserIdsAll.length > 0
    ? await prisma.mR.findMany({ where: { userId: { in: mrUserIdsAll } }, select: { id: true, userId: true } }).catch(() => [])
    : [];
  const mrIdByUserId = new Map(mrRecordsAll.map((m) => [m.userId, m.id]));
  const mrIdsForAsmMap = new Map();
  reportingAsms.forEach((asm) => {
    const subMrs = allActiveMrsForAsms.filter((m) => m.reportsToId === asm.id);
    mrIdsForAsmMap.set(asm.id, {
      teamStrength: subMrs.length,
      mrIds: subMrs.map((m) => mrIdByUserId.get(m.userId)).filter(Boolean),
    });
  });
  const allSubMrIds = Array.from(mrIdsForAsmMap.values()).flatMap((v) => v.mrIds);
  const [subOrders, subDocVisits, subChemVisits] = allSubMrIds.length > 0
    ? await Promise.all([
        prisma.retailerOrder.groupBy({ by: ["mrId"], where: { mrId: { in: allSubMrIds } }, _count: { _all: true } }).catch(() => []),
        prisma.doctorVisit.groupBy({ by: ["mrId"], where: { mrId: { in: allSubMrIds } }, _count: { _all: true } }).catch(() => []),
        prisma.chemistVisit.groupBy({ by: ["mrId"], where: { mrId: { in: allSubMrIds } }, _count: { _all: true } }).catch(() => []),
      ])
    : [[], [], []];
  const orderCountByMr = new Map(subOrders.map((o) => [o.mrId, o._count._all]));
  const docCountByMr = new Map(subDocVisits.map((v) => [v.mrId, v._count._all]));
  const chemCountByMr = new Map(subChemVisits.map((v) => [v.mrId, v._count._all]));

  const enrichedReportingAsms = reportingAsms.map((a) => {
    const asmAllocs = allYearAllocations.filter((al) => al.allocatedToEmployeeId === a.id);
    const asmTarget = asmAllocs.reduce((sum, al) => sum + Number(al.targetAmount || 0), 0);
    const asmAchieved = asmAllocs.reduce((sum, al) => sum + Number(al.achievedAmount || 0), 0);
    const asmPct = asmTarget > 0 ? Math.round((asmAchieved / asmTarget) * 1000) / 10 : 0;
    const mrInfo = mrIdsForAsmMap.get(a.id) || { teamStrength: 0, mrIds: [] };
    const ordersCount = mrInfo.mrIds.reduce((sum, id) => sum + (orderCountByMr.get(id) || 0), 0);
    const doctorVisits = mrInfo.mrIds.reduce((sum, id) => sum + (docCountByMr.get(id) || 0), 0);
    const chemistVisits = mrInfo.mrIds.reduce((sum, id) => sum + (chemCountByMr.get(id) || 0), 0);
    return {
      id: a.employeeCode,
      employeeId: a.id,
      name: a.name,
      headquarters: a.headquarters,
      area: a.area,
      states: a.states,
      status: a.status,
      allocatedTarget: asmTarget,
      achievedTarget: asmAchieved,
      achievementPercentage: asmPct,
      teamStrength: mrInfo.teamStrength,
      ordersCount,
      doctorVisits,
      chemistVisits,
    };
  });

  return {
    rsm: {
      id: rsmEmployee.id,
      employeeCode: rsmEmployee.employeeCode,
      name: rsmEmployee.name,
      headquarters: rsmEmployee.headquarters,
      states: rsmEmployee.states,
    },
    financialYear,
    assignedTarget,
    allocatedTarget,
    remainingTarget,
    targetAchievement,
    achievementPercentage,
    activeAsmCount: reportingAsms.length,
    allocationStatus,
    pendingApprovals: pendingActivities.length,
    pendingActivities,
    reportingAsms: enrichedReportingAsms,
  };
};

const getASMDashboardKPIs = async (userId, employeeId, financialYear = "2026-27", userRole = null) => {
  const scope = userId ? await resolveUserScope({ id: userId, role: userRole }) : null;
  let asmEmployee = null;

  if (employeeId) {
    const reqEmpId = Number(employeeId);
    if (!scope || scope.isAdmin || scope.allowedEmployeeIds.includes(reqEmpId)) {
      asmEmployee = await employeeRepo.getEmployeeByIdRepo(reqEmpId);
    }
  } else if (scope && scope.employee) {
    asmEmployee = scope.employee;
  } else if (userId) {
    asmEmployee = await employeeRepo.getEmployeeByUserIdRepo(Number(userId));
  }

  // Only allow default ASM fallback for Admins testing without employeeId
  if (!asmEmployee && scope?.isAdmin) {
    const allASMs = await employeeRepo.getEmployeesRepo({
      designation: "Area Sales Manager",
      status: "Active",
    });
    if (allASMs.length > 0) {
      asmEmployee = allASMs[0];
    }
  }

  if (!asmEmployee) {
    return {
      assignedTarget: 0,
      allocatedTarget: 0,
      remainingTarget: 0,
      targetAchievement: 0,
      achievementPercentage: 0,
      activeMRCount: 0,
      allocationStatus: "No Active ASM Profile Found",
      reportingMRs: [],
      pendingTourPlans: 0,
      pendingDCRs: 0,
      pendingAttendanceExceptions: 0,
      pendingApprovals: 0,
      pendingActivities: [],
    };
  }

  // Target assigned to this ASM
  const assignedAllocations = await targetRepo.getTargetAllocationsRepo({
    allocatedToEmployeeId: asmEmployee.id,
    financialYear,
    status: "Active",
  });

  const assignedTarget = assignedAllocations.reduce(
    (sum, a) => sum + Number(a.targetAmount),
    0
  );

  const targetAchievement = assignedAllocations.reduce(
    (sum, a) => sum + Number(a.achievedAmount),
    0
  );

  // MRs reporting to this ASM
  const reportingMRs = await employeeRepo.getEmployeesRepo({
    designation: "Medical Representative",
    reportsToId: asmEmployee.id,
    status: "Active",
  });
  const reportingMRIds = new Set(reportingMRs.map((m) => m.id));

  // Downstream allocations (to reporting MRs or allocatedBy this ASM)
  const allYearAllocations = await targetRepo.getTargetAllocationsRepo({
    financialYear,
    status: "Active",
  });

  const downstreamAllocations = allYearAllocations.filter(
    (a) =>
      a.allocatedByEmployeeId === asmEmployee.id ||
      (a.allocatedToEmployeeId && reportingMRIds.has(a.allocatedToEmployeeId))
  );

  const allocatedTarget = downstreamAllocations.reduce(
    (sum, a) => sum + Number(a.targetAmount),
    0
  );

  const remainingTarget = Math.max(0, assignedTarget - allocatedTarget);
  const achievementPercentage =
    assignedTarget > 0 ? (targetAchievement / assignedTarget) * 100 : 0;

  let allocationStatus = "Pending Allocation";
  if (assignedTarget > 0) {
    if (remainingTarget === 0) allocationStatus = "Fully Allocated";
    else if (allocatedTarget > 0) allocationStatus = "Partially Allocated";
  }

  let pendingTourPlans = 0;
  let pendingDCRs = 0;
  let pendingActivities = [];
  try {
    const mrUserIds = reportingMRs.map((m) => m.userId).filter(Boolean);
    const reportingMrRecords = mrUserIds.length > 0
      ? await prisma.mR.findMany({ where: { userId: { in: mrUserIds } }, select: { id: true } })
      : [];
    const asmMrIds = reportingMrRecords.map((m) => m.id);
    if (asmMrIds.length > 0) {
      pendingTourPlans = await prisma.tourPlan.count({
        where: { status: "PLANNED", mrId: { in: asmMrIds } },
      });
      pendingDCRs = await prisma.dailyReport.count({
        where: { status: "SUBMITTED", mrId: { in: asmMrIds } },
      });
      pendingActivities = await fetchPendingActivitiesForMrIds(asmMrIds, 15);
    }
  } catch (e) {
    // Ignore schema errors if tables not yet queried
  }

  return {
    asm: {
      id: asmEmployee.id,
      employeeCode: asmEmployee.employeeCode,
      name: asmEmployee.name,
      headquarters: asmEmployee.headquarters,
      area: asmEmployee.area,
    },
    financialYear,
    assignedTarget,
    allocatedTarget,
    remainingTarget,
    targetAchievement,
    achievementPercentage,
    activeMRCount: reportingMRs.length,
    allocationStatus,
    pendingTourPlans,
    pendingDCRs,
    pendingAttendanceExceptions: 0,
    pendingApprovals: pendingActivities.length,
    pendingActivities,
    reportingMRs: reportingMRs.map((m) => ({
      id: m.employeeCode,
      name: m.name,
      headquarters: m.headquarters,
      area: m.area,
      status: m.status,
    })),
  };
};

const getMRDashboardKPIs = async (userId, employeeId, financialYear = "2026-27", userRole = null) => {
  const scope = userId ? await resolveUserScope({ id: userId, role: userRole }) : null;
  let mrEmployee = null;
  let mrRecord = null;

  if (employeeId) {
    const reqEmpId = Number(employeeId);
    if (!scope || scope.isAdmin || scope.allowedEmployeeIds.includes(reqEmpId)) {
      mrEmployee = await employeeRepo.getEmployeeByIdRepo(reqEmpId);
    }
  } else if (scope && scope.employee) {
    mrEmployee = scope.employee;
  } else if (userId) {
    mrEmployee = await employeeRepo.getEmployeeByUserIdRepo(Number(userId));
  }

  if (!mrEmployee && scope?.isAdmin) {
    const allMRs = await employeeRepo.getEmployeesRepo({
      designation: "Medical Representative",
      status: "Active",
    });
    if (allMRs.length > 0) {
      mrEmployee = allMRs[0];
    }
  }

  // Find corresponding MR table record
  if (mrEmployee && mrEmployee.userId) {
    mrRecord = await prisma.mR.findUnique({
      where: { userId: mrEmployee.userId },
    });
  } else if (userId && scope?.mr && (!employeeId || Number(employeeId) === mrEmployee?.id)) {
    mrRecord = scope.mr;
  }
  if (!mrRecord && mrEmployee) {
    mrRecord = await prisma.mR.findFirst({
      where: { name: mrEmployee.name },
    });
  }
  if (!mrRecord && scope?.isAdmin) {
    mrRecord = await prisma.mR.findFirst();
  }

  // Target assigned to this MR
  let assignedTarget = 0;
  let targetAchievement = 0;
  if (mrEmployee) {
    const allocations = await targetRepo.getTargetAllocationsRepo({
      allocatedToEmployeeId: mrEmployee.id,
      financialYear,
      status: "Active",
    });
    assignedTarget = allocations.reduce(
      (sum, a) => sum + Number(a.targetAmount),
      0
    );
    targetAchievement = allocations.reduce(
      (sum, a) => sum + Number(a.achievedAmount),
      0
    );
  }

  // Downstream live transactions
  let totalOrdersBooked = 0;
  let totalOrderValue = 0;
  let doctorVisitCount = 0;
  let chemistVisitCount = 0;
  let pendingDCRs = 0;
  let pendingTourPlans = 0;
  let todayAttendance = null;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);

  if (mrRecord) {
    try {
      const orders = await prisma.retailerOrder.findMany({
        where: { mrId: mrRecord.id },
      });
      totalOrdersBooked = orders.length;
      totalOrderValue = orders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

      // If target achievement from allocations is 0, add order value
      if (targetAchievement === 0 && totalOrderValue > 0) {
        targetAchievement = totalOrderValue;
      }

      doctorVisitCount = await prisma.doctorVisit.count({
        where: { mrId: mrRecord.id },
      });

      chemistVisitCount = await prisma.chemistVisit.count({
        where: { mrId: mrRecord.id },
      });

      pendingDCRs = await prisma.dailyReport.count({
        where: { mrId: mrRecord.id, status: "SUBMITTED" },
      });

      pendingTourPlans = await prisma.tourPlan.count({
        where: { mrId: mrRecord.id, status: "PLANNED" },
      });

      todayAttendance = await prisma.attendance.findFirst({
        where: {
          mrId: mrRecord.id,
          attendanceDate: {
            gte: todayStart,
            lte: todayEnd,
          },
        },
        orderBy: { id: "desc" },
      });
    } catch (e) {
      console.warn("Error querying MR activity tables:", e.message);
    }
  }

  const remainingTarget = Math.max(0, assignedTarget - targetAchievement);
  const achievementPercentage =
    assignedTarget > 0 ? (targetAchievement / assignedTarget) * 100 : 0;

  return {
    mr: {
      id: mrEmployee ? mrEmployee.id : (mrRecord ? mrRecord.id : 1),
      mrId: mrRecord ? mrRecord.id : null,
      employeeCode: mrEmployee ? mrEmployee.employeeCode : (mrRecord ? mrRecord.mrCode : "MR001"),
      name: mrEmployee ? mrEmployee.name : (mrRecord ? mrRecord.name : "Medical Representative"),
      headquarters: mrEmployee ? mrEmployee.headquarters : "Pune Central",
      area: mrEmployee ? mrEmployee.area : "Pune Central Area",
    },
    financialYear,
    assignedTarget,
    targetAchievement,
    remainingTarget,
    achievementPercentage,
    totalOrdersBooked,
    totalOrderValue,
    doctorVisitCount,
    chemistVisitCount,
    pendingDCRs,
    pendingTourPlans,
    attendanceStatus: todayAttendance ? (todayAttendance.checkOutTime ? "Checked Out" : "Checked In") : "Not Checked In",
    todayAttendance,
  };
};

const buildHierarchyAnalytics = async (financialYear = "2026-27") => {
  const { start: fyStart, end: fyEnd } = parseFinancialYearBounds(financialYear);
  const [rsms, asms, mrs, allocations, mrRecords, orders, docVisits, chemVisits, attendances] = await Promise.all([
    employeeRepo.getEmployeesRepo({ designation: "Regional Sales Manager", status: "Active" }),
    employeeRepo.getEmployeesRepo({ designation: "Area Sales Manager", status: "Active" }),
    employeeRepo.getEmployeesRepo({ designation: "Medical Representative", status: "Active" }),
    targetRepo.getTargetAllocationsRepo({ financialYear, status: "Active" }),
    prisma.mR.findMany({ select: { id: true, userId: true } }).catch(() => []),
    prisma.retailerOrder.findMany({
      where: { orderDate: { gte: fyStart, lte: fyEnd } },
      select: { mrId: true, totalAmount: true },
    }).catch(() => []),
    prisma.doctorVisit.groupBy({
      by: ["mrId"],
      where: { visitDate: { gte: fyStart, lte: fyEnd } },
      _count: { id: true },
    }).catch(() => []),
    prisma.chemistVisit.groupBy({
      by: ["mrId"],
      where: { visitDate: { gte: fyStart, lte: fyEnd } },
      _count: { id: true },
    }).catch(() => []),
    prisma.attendance.findMany({
      where: { attendanceDate: { gte: fyStart, lte: fyEnd } },
      select: { mrId: true, status: true },
    }).catch(() => []),
  ]);

  const mrByUserId = new Map();
  mrRecords.forEach((m) => { if (m.userId) mrByUserId.set(m.userId, m.id); });

  const ordersByMr = new Map();
  orders.forEach((o) => {
    if (!o.mrId) return;
    const prev = ordersByMr.get(o.mrId) || { count: 0, amount: 0 };
    ordersByMr.set(o.mrId, { count: prev.count + 1, amount: prev.amount + Number(o.totalAmount || 0) });
  });
  const docByMr = new Map(docVisits.map((v) => [v.mrId, v._count.id]));
  const chemByMr = new Map(chemVisits.map((v) => [v.mrId, v._count.id]));
  const attByMr = new Map();
  attendances.forEach((a) => {
    if (!a.mrId) return;
    const prev = attByMr.get(a.mrId) || { present: 0, total: 0 };
    const isPresent = ["PRESENT", "Present", "HALF_DAY", "Half Day"].includes(a.status);
    attByMr.set(a.mrId, { present: prev.present + (isPresent ? 1 : 0), total: prev.total + 1 });
  });

  const allocByEmp = new Map();
  allocations.forEach((a) => {
    if (!a.allocatedToEmployeeId) return;
    const prev = allocByEmp.get(a.allocatedToEmployeeId) || { target: 0, achieved: 0 };
    allocByEmp.set(a.allocatedToEmployeeId, {
      target: prev.target + Number(a.targetAmount || 0),
      achieved: prev.achieved + Number(a.achievedAmount || 0),
    });
  });

  return { rsms, asms, mrs, mrByUserId, ordersByMr, docByMr, chemByMr, attByMr, allocByEmp };
};

const getStatePerformanceData = async (financialYear = "2026-27") => {
  const { rsms, asms, mrs, mrByUserId, ordersByMr, docByMr, chemByMr, attByMr, allocByEmp } =
    await buildHierarchyAnalytics(financialYear);

  if (!rsms || rsms.length === 0) return [];

  const stateBuckets = new Map();
  rsms.forEach((rsm) => {
    const rsmStates = Array.isArray(rsm.states) && rsm.states.length > 0
      ? rsm.states
      : (rsm.region ? [rsm.region] : []);
    if (rsmStates.length === 0) return;

    const rsmAlloc = allocByEmp.get(rsm.id) || { target: 0, achieved: 0 };
    const rsmAsms = asms.filter((a) => a.reportsToId === rsm.id);
    const asmIds = new Set(rsmAsms.map((a) => a.id));
    const rsmMrs = mrs.filter((m) => m.reportsToId === rsm.id || (m.reportsToId && asmIds.has(m.reportsToId)));

    let mrOrders = 0;
    let mrOrderAmount = 0;
    let mrDocs = 0;
    let mrChems = 0;
    let attPresent = 0;
    let attTotal = 0;
    rsmMrs.forEach((m) => {
      const mrId = m.userId ? mrByUserId.get(m.userId) : null;
      if (!mrId) return;
      const ord = ordersByMr.get(mrId);
      if (ord) { mrOrders += ord.count; mrOrderAmount += ord.amount; }
      mrDocs += docByMr.get(mrId) || 0;
      mrChems += chemByMr.get(mrId) || 0;
      const att = attByMr.get(mrId);
      if (att) { attPresent += att.present; attTotal += att.total; }
    });

    const divisor = rsmStates.length;
    rsmStates.forEach((stateName) => {
      const bucket = stateBuckets.get(stateName) || {
        id: stateName,
        state: stateName,
        rsmNames: new Set(),
        region: rsm.zone || rsm.region || "India",
        target: 0,
        achievement: 0,
        orders: 0,
        docVisits: 0,
        chemistVisits: 0,
        attPresent: 0,
        attTotal: 0,
        activeAsms: 0,
        activeMrs: 0,
      };
      bucket.rsmNames.add(rsm.name);
      bucket.target += rsmAlloc.target / divisor;
      const effAchieved = rsmAlloc.achieved > 0 ? rsmAlloc.achieved : mrOrderAmount;
      bucket.achievement += effAchieved / divisor;
      bucket.orders += Math.round(mrOrders / divisor);
      bucket.docVisits += Math.round(mrDocs / divisor);
      bucket.chemistVisits += Math.round(mrChems / divisor);
      bucket.attPresent += attPresent;
      bucket.attTotal += attTotal;
      bucket.activeAsms += rsmAsms.length;
      bucket.activeMrs += rsmMrs.length;
      stateBuckets.set(stateName, bucket);
    });
  });

  return Array.from(stateBuckets.values()).map((b) => ({
    id: b.id,
    state: b.state,
    rsm: Array.from(b.rsmNames).join(", "),
    region: b.region,
    target: Math.round(b.target),
    achievement: Math.round(b.achievement),
    orders: b.orders,
    docVisits: b.docVisits,
    chemistVisits: b.chemistVisits,
    attendancePct: b.attTotal > 0 ? Math.round((b.attPresent / b.attTotal) * 100) : 0,
    activeAsms: b.activeAsms,
    activeMrs: b.activeMrs,
    topProduct: "N/A",
    lowProduct: "N/A",
    topDistrict: b.state,
    lowDistrict: "-",
  }));
};

const getTeamPerformanceData = async (financialYear = "2026-27") => {
  const { rsms, asms, mrs, mrByUserId, ordersByMr, docByMr, chemByMr, attByMr, allocByEmp } =
    await buildHierarchyAnalytics(financialYear);

  return rsms.map((rsm) => {
    const rsmAlloc = allocByEmp.get(rsm.id) || { target: 0, achieved: 0 };
    const rsmAsms = asms.filter((a) => a.reportsToId === rsm.id);
    const asmIds = new Set(rsmAsms.map((a) => a.id));
    const rsmMrs = mrs.filter((m) => m.reportsToId === rsm.id || (m.reportsToId && asmIds.has(m.reportsToId)));

    let orders = 0;
    let orderValue = 0;
    let docVisits = 0;
    let chemistVisits = 0;
    let attPresent = 0;
    let attTotal = 0;
    rsmMrs.forEach((m) => {
      const mrId = m.userId ? mrByUserId.get(m.userId) : null;
      if (!mrId) return;
      const ord = ordersByMr.get(mrId);
      if (ord) { orders += ord.count; orderValue += ord.amount; }
      docVisits += docByMr.get(mrId) || 0;
      chemistVisits += chemByMr.get(mrId) || 0;
      const att = attByMr.get(mrId);
      if (att) { attPresent += att.present; attTotal += att.total; }
    });

    const achievement = rsmAlloc.achieved > 0 ? rsmAlloc.achieved : orderValue;
    return {
      empCode: rsm.employeeCode,
      name: rsm.name,
      region: rsm.zone || rsm.region || "India",
      state: Array.isArray(rsm.states) && rsm.states.length > 0 ? rsm.states.join(", ") : (rsm.headquarters || "-"),
      target: Math.round(rsmAlloc.target),
      achievement: Math.round(achievement),
      orders,
      docVisits,
      chemistVisits,
      attendancePct: attTotal > 0 ? Math.round((attPresent / attTotal) * 100) : 0,
      activeAsms: rsmAsms.length,
      activeMrs: rsmMrs.length,
      topProduct: "N/A",
      lowProduct: "N/A",
    };
  });
};

const getSalesOperationsData = async (financialYear = "2026-27") => {
  const { start: fyStart, end: fyEnd } = parseFinancialYearBounds(financialYear);
  const [leads, invoices, orders] = await Promise.all([
    prisma.lead.groupBy({ by: ["status"], _count: { id: true } }).catch(() => []),
    prisma.invoice.findMany({
      where: { status: { not: "CANCELLED" }, invoiceDate: { gte: fyStart, lte: fyEnd } },
      select: { invoiceDate: true, totalAmount: true },
    }).catch(() => []),
    prisma.retailerOrder.findMany({
      where: { orderDate: { gte: fyStart, lte: fyEnd } },
      select: { orderDate: true, totalAmount: true },
    }).catch(() => []),
  ]);

  const totalPrimaryNum = invoices.reduce((s, i) => s + Number(i.totalAmount || 0), 0);
  const totalSecondaryNum = orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const fmtINR = (val) => val >= 10000000
    ? `₹${(val / 10000000).toFixed(2)} Cr`
    : val >= 100000
      ? `₹${(val / 100000).toFixed(2)} L`
      : `₹${Math.round(val).toLocaleString("en-IN")}`;

  const fyMonths = [
    { name: "Apr", idx: 3 }, { name: "May", idx: 4 }, { name: "Jun", idx: 5 },
    { name: "Jul", idx: 6 }, { name: "Aug", idx: 7 }, { name: "Sep", idx: 8 },
    { name: "Oct", idx: 9 }, { name: "Nov", idx: 10 }, { name: "Dec", idx: 11 },
    { name: "Jan", idx: 0 }, { name: "Feb", idx: 1 }, { name: "Mar", idx: 2 },
  ];

  const primarySecondary = fyMonths.map((m) => ({
    month: m.name,
    primary: invoices.filter((i) => new Date(i.invoiceDate).getMonth() === m.idx).reduce((s, i) => s + Number(i.totalAmount || 0), 0),
    secondary: orders.filter((o) => new Date(o.orderDate).getMonth() === m.idx).reduce((s, o) => s + Number(o.totalAmount || 0), 0),
  }));

  return {
    pipeline: leads.map((l) => ({ stage: l.status, count: l._count.id })),
    primarySecondary,
    metrics: {
      totalPrimary: fmtINR(totalPrimaryNum),
      totalSecondary: fmtINR(totalSecondaryNum),
      yoyGrowth: "0%",
    },
  };
};

module.exports = {
  getNSMDashboardKPIs,
  getRSMDashboardKPIs,
  getASMDashboardKPIs,
  getMRDashboardKPIs,
  getStatePerformanceData,
  getTeamPerformanceData,
  getSalesOperationsData,
};
