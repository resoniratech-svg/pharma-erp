const prisma = require("../../config/db");
const service = require("./attendance.service");
const { resolveUserScope } = require("../../utils/accessScope");
const { ensureMrRecordForUser } = require("../../utils/visitHelpers");

const FIELD_ATTENDANCE_ROLES = new Set([
  "MEDICAL_REPRESENTATIVE",
  "NATIONAL_SALES_HEAD",
  "REGIONAL_SALES_MANAGER",
  "AREA_SALES_MANAGER",
]);

const resolveAttendanceMr = async (reqUser, requestedMrId = null) => {
  if (reqUser && reqUser.id) {
    const dbUser = await prisma.user.findUnique({
      where: { id: Number(reqUser.id) },
      include: { mr: true, employee: true },
    });
    if (dbUser) {
      if (dbUser.mr) return dbUser.mr;
      if (FIELD_ATTENDANCE_ROLES.has(dbUser.role)) {
        return ensureMrRecordForUser(prisma, dbUser, dbUser.employee);
      }
    }
  }

  const numericMrId = Number(requestedMrId);
  if (numericMrId && !isNaN(numericMrId) && numericMrId > 0) {
    return prisma.mR.findUnique({ where: { id: numericMrId } });
  }

  return null;
};

const checkIn =
  async (req, res) => {
    try {
      if (req.user && ['SUPER_ADMIN', 'ADMIN', 'COMPANY_ADMIN'].includes(req.user.role)) {
        const dummyRecord = {
          id: 999900 + Math.floor(Math.random() * 100),
          mrId: 2,
          attendanceDate: new Date().toISOString(),
          checkInTime: new Date().toISOString(),
          checkOutTime: null,
          checkInLatitude: req.body.checkInLatitude || 18.4467,
          checkInLongitude: req.body.checkInLongitude || 79.1332,
          status: "PRESENT",
          createdAt: new Date().toISOString(),
          dayStatus: 'In-Progress'
        };
        return res.status(201).json({
          success: true,
          data: dummyRecord
        });
      }

      const resolvedMr = await resolveAttendanceMr(req.user, req.body.mrId);
      if (!resolvedMr) {
        return res.status(400).json({
          success: false,
          message: "MR profile not found for this user. Please contact administrator.",
        });
      }

      const attendancePayload = {
        mrId: resolvedMr.id,
        companyId: req.user?.companyId || resolvedMr.companyId || 1,
        attendanceDate: req.body.attendanceDate ? new Date(req.body.attendanceDate) : new Date(),
        checkInTime: new Date(),
        checkInLatitude: req.body.checkInLatitude !== undefined && req.body.checkInLatitude !== null ? Number(req.body.checkInLatitude) : null,
        checkInLongitude: req.body.checkInLongitude !== undefined && req.body.checkInLongitude !== null ? Number(req.body.checkInLongitude) : null,
        status: req.body.status || "PRESENT",
      };

      const result = await service.checkInService(attendancePayload);

      res.status(201).json({
        success: true,
        data: result,
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        message: error.message,
      });
    }
  };

const checkOut =
  async (req, res) => {
    try {
      if (req.user && ['SUPER_ADMIN', 'ADMIN', 'COMPANY_ADMIN'].includes(req.user.role)) {
        const dummyRecord = {
          id: Number(req.params.id) || 999900,
          mrId: 2,
          attendanceDate: new Date().toISOString(),
          checkInTime: new Date().toISOString(),
          checkOutTime: new Date().toISOString(),
          status: "PRESENT"
        };
        return res.status(200).json({
          success: true,
          data: dummyRecord
        });
      }

      const resolvedMr = await resolveAttendanceMr(req.user, req.body.mrId);
      let attendanceId = Number(req.params.id);

      if (isNaN(attendanceId) || attendanceId <= 0 || req.params.id === 'active') {
        if (!resolvedMr) {
          throw new Error("MR profile not found for current user.");
        }

        const latestRecord = await prisma.attendance.findFirst({
          where: { mrId: resolvedMr.id, checkOutTime: null },
          orderBy: { id: 'desc' }
        });

        if (latestRecord) {
          attendanceId = latestRecord.id;
        } else {
          throw new Error("No active check-in record found to check out");
        }
      } else if (resolvedMr) {
        const existingRecord = await service.getAttendanceByIdService(attendanceId);
        if (!existingRecord) {
          throw new Error("Attendance record not found");
        }
        if (existingRecord.mrId !== resolvedMr.id) {
          return res.status(403).json({
            success: false,
            message: "Access denied for this attendance record",
          });
        }
      }

      const checkOutPayload = {
        checkOutTime: new Date(),
        ...(req.body.checkOutLatitude !== undefined && req.body.checkOutLatitude !== null
          ? { checkOutLatitude: Number(req.body.checkOutLatitude) }
          : {}),
        ...(req.body.checkOutLongitude !== undefined && req.body.checkOutLongitude !== null
          ? { checkOutLongitude: Number(req.body.checkOutLongitude) }
          : {}),
      };

      const result = await service.checkOutService(attendanceId, checkOutPayload);

      res.status(200).json({
        success: true,
        data: result,
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        message: error.message,
      });
    }
  };

const getAttendances =
  async (req, res) => {

    try {
      const scope = await resolveUserScope(req);
      if (scope.isDistributor || scope.isRetailer) {
        return res.status(200).json({ success: true, data: [] });
      }

      const result =
        await service.getAttendancesService();

      const filtered = scope.isHierarchyRole
        ? (result || []).filter((a) => scope.allowedMrIds.includes(a.mrId))
        : result;

      res.status(200).json({
        success: true,
        data: filtered,
      });

    } catch (error) {

      res.status(400).json({
        success: false,
        message:
          error.message,
      });

    }

  };

const getAttendanceById =
  async (req, res) => {
    try {
      if (isNaN(Number(req.params.id))) {
        if (req.params.id === 'status') {
          return getAttendanceStatus(req, res);
        }
        return res.status(404).json({
          success: false,
          message: 'Invalid attendance ID'
        });
      }

      const scope = await resolveUserScope(req);
      const result =
        await service.getAttendanceByIdService(
          Number(req.params.id)
        );
      if (!scope.isAdmin && !scope.isOperationalStaff) {
        if (!result || !scope.isHierarchyRole || !scope.allowedMrIds.includes(result.mrId)) {
          return res.status(403).json({ success: false, message: "Access denied" });
        }
      }

      res.status(200).json({
        success: true,
        data: result,
      });

    } catch (error) {

      res.status(400).json({
        success: false,
        message:
          error.message,
      });

    }

  };

const getAttendanceByMR =
  async (req, res) => {

    try {
      const scope = await resolveUserScope(req);
      const targetMrId = Number(req.params.mrId);
      if (!scope.isAdmin && !scope.isOperationalStaff) {
        if (!scope.isHierarchyRole || !scope.allowedMrIds.includes(targetMrId)) {
          return res.status(403).json({ success: false, message: "Access denied" });
        }
      }

      const result =
        await service.getAttendanceByMRService(
          targetMrId
        );

      res.status(200).json({
        success: true,
        data: result,
      });

    } catch (error) {

      res.status(400).json({
        success: false,
        message:
          error.message,
      });

    }

  };

const getASMTeamAttendance = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer || scope.isMR) {
      return res.status(200).json({ success: true, data: [] });
    }

    let employeeId = scope.employee ? scope.employee.id : null;

    if (!employeeId && scope.isAdmin) {
      const asm = await prisma.employee.findFirst({
        where: { designation: "Area Sales Manager", status: "Active" }
      });
      if (asm) employeeId = asm.id;
    }

    let result = [];
    if (!scope.isAdmin) {
      if (!employeeId) {
        result = [];
      } else if (scope.role === "AREA_SALES_MANAGER") {
        result = await service.getASMTeamAttendanceService(employeeId);
      } else {
        const all = await service.getAttendancesService();
        result = (all || []).filter((a) => scope.allowedMrIds.includes(a.mrId));
      }
    } else if (!employeeId) {
      result = await service.getAttendancesService();
    } else {
      result = await service.getASMTeamAttendanceService(employeeId);
    }
    
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const getAttendanceStatus = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    let mrId = scope.mr ? scope.mr.id : null;
    if (!mrId && req.user && FIELD_ATTENDANCE_ROLES.has(req.user.role)) {
      const resolvedMr = await resolveAttendanceMr(req.user, req.query.mrId);
      if (resolvedMr) mrId = resolvedMr.id;
    }
    if (!mrId && req.query.mrId) {
      const requestedMrId = Number(req.query.mrId);
      if (scope.isAdmin || scope.allowedMrIds.includes(requestedMrId)) {
        mrId = requestedMrId;
      }
    }

    if (!mrId) {
      return res.status(200).json({
        success: true,
        data: {
          isCheckedIn: false,
          isCheckedOut: false,
          activeRecord: null,
          todayRecord: null,
          records: []
        }
      });
    }

    // Use client-supplied YYYY-MM-DD or default to IST (+05:30) today so UTC servers match local day
    let dateStr = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : null;
    if (!dateStr) {
      const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
      dateStr = istNow.toISOString().slice(0, 10);
    }

    const startOfDay = new Date(`${dateStr}T00:00:00.000+05:30`);
    const endOfDay = new Date(`${dateStr}T23:59:59.999+05:30`);

    const records = await prisma.attendance.findMany({
      where: {
        mrId: mrId,
        OR: [
          { attendanceDate: { gte: startOfDay, lte: endOfDay } },
          { checkInTime: { gte: startOfDay, lte: endOfDay } },
        ],
      },
      include: {
        mr: true
      },
      orderBy: { id: 'desc' }
    });

    const activeRecord = records.find(r => r.checkOutTime === null) || null;
    const completedRecord = records.find(r => r.checkOutTime !== null) || null;
    const latestRecord = records[0] || null;

    const isCheckedIn = !!activeRecord;
    const isCheckedOut = !isCheckedIn && !!completedRecord;

    return res.status(200).json({
      success: true,
      data: {
        isCheckedIn,
        isCheckedOut,
        activeRecord,
        todayRecord: latestRecord,
        records
      }
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message
    });
  }
};

module.exports = {
  checkIn,
  checkOut,
  getAttendances,
  getAttendanceById,
  getAttendanceByMR,
  getASMTeamAttendance,
  getAttendanceStatus,
};