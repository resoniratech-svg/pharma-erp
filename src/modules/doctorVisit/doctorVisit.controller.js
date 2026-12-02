const prisma = require("../../config/db");
const service = require("./doctorVisit.service");
const { resolveUserScope } = require("../../utils/accessScope");

const createDoctorVisit =
  async (req, res) => {
    console.log(
      "Doctor Visit Request:",
      req.body
    );

    try {
      let mrId = Number(req.body.mrId);
      if (req.user && req.user.id) {
        const mr = await prisma.mR.findUnique({
          where: { userId: req.user.id },
        });
        if (mr) {
          mrId = mr.id;
        } else if (req.user.role === 'SUPER_ADMIN' || req.user.role === 'ADMIN') {
          const firstMR = await prisma.mR.findFirst();
          if (firstMR) {
            mrId = firstMR.id;
          }
        }
      }

      const result =
        await service.createDoctorVisitService({
          ...req.body,
          mrId,
        });

      res.status(201).json({
        success: true,
        data: result,
      });

    } catch (error) {
      console.error(
        "Doctor Visit Error:"
      );
      console.error(error);
      res.status(400).json({
        success: false,
        message: error.message,
      });
    }
  };

const getDoctorVisits =
  async (req, res) => {
    try {
      const scope = await resolveUserScope(req);
      if (scope.isDistributor || scope.isRetailer) {
        return res.status(200).json({ success: true, data: [] });
      }

      const result =
        await service.getDoctorVisitsService();
      const filtered = scope.isHierarchyRole
        ? (result || []).filter((v) => scope.allowedMrIds.includes(v.mrId))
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

const getDoctorVisitById =
  async (req, res) => {
    try {
      const scope = await resolveUserScope(req);
      const result =
        await service.getDoctorVisitByIdService(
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

const updateDoctorVisit =
  async (req, res) => {
    try {

      const result =
        await service.updateDoctorVisitService(
          Number(req.params.id),
          req.body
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

const deleteDoctorVisit =
  async (req, res) => {
    try {

      await service.deleteDoctorVisitService(
        Number(req.params.id)
      );

      res.status(200).json({
        success: true,
        message:
          "Doctor Visit deleted successfully",
      });

    } catch (error) {

      res.status(400).json({
        success: false,
        message:
          error.message,
      });

    }
  };

const getDoctorVisitsByMR =
  async (req, res) => {
    try {
      const scope = await resolveUserScope(req);
      let mrId = Number(req.params.mrId);
      if (scope.isAdmin && mrId === 1) {
        mrId = 2;
      } else if (!scope.isAdmin && !scope.isOperationalStaff) {
        if (!scope.isHierarchyRole || !scope.allowedMrIds.includes(mrId)) {
          return res.status(403).json({ success: false, message: "Access denied" });
        }
      }

      const result =
        await service.getDoctorVisitsByMRService(
          mrId
        );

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

const getDoctorVisitsByDoctor =
  async (req, res) => {
    try {

      const result =
        await service.getDoctorVisitsByDoctorService(
          Number(req.params.doctorId)
        );

      res.status(200).json({
        success: true,
        data: result,
      });

    } catch (error) {

  console.error(
    "Doctor Visit Error:",
    error
  );

  res.status(400).json({
    success: false,
    message: error.message,
  });

}
  };

module.exports = {
  createDoctorVisit,
  getDoctorVisits,
  getDoctorVisitById,
  updateDoctorVisit,
  deleteDoctorVisit,
  getDoctorVisitsByMR,
  getDoctorVisitsByDoctor,
};




