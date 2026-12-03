const prisma = require("../../config/db");
const {
  MR_INCLUDE,
  parseOptionalDate,
  parseVisitDateTime,
  incrementMonthlyVisitTarget,
} = require("../../utils/visitHelpers");

const createDoctorVisitRepo = async (data) => {
  const visitDate = parseVisitDateTime(data.visitDate, data.visitTime);
  const visit = await prisma.doctorVisit.create({
    data: {
      mrId: Number(data.mrId),
      doctorId: Number(data.doctorId),
      visitDate,
      visitTime: data.visitTime ? String(data.visitTime).trim() : null,
      visitType: data.visitType ? String(data.visitType).trim() : "Routine Visit",
      doctorClass: data.doctorClass ? String(data.doctorClass).replace(/^Class\s+/i, "").trim() : "B",
      prescriptionPotential: data.prescriptionPotential ? String(data.prescriptionPotential).trim() : "Medium",
      status: data.status ? String(data.status).trim() : "Completed",
      remarks: data.remarks || "",
      productsDiscussed: data.productsDiscussed || "",
      samplesGiven: data.samplesGiven !== undefined && data.samplesGiven !== null && data.samplesGiven !== ""
        ? Number(data.samplesGiven) || 0
        : 0,
      latitude: data.latitude !== undefined && data.latitude !== null && data.latitude !== "" ? Number(data.latitude) : null,
      longitude: data.longitude !== undefined && data.longitude !== null && data.longitude !== "" ? Number(data.longitude) : null,
      nextFollowUpDate: parseOptionalDate(data.nextFollowUpDate || data.nextFollowUp),
    },
    include: {
      mr: MR_INCLUDE,
      doctor: true,
    },
  });

  await incrementMonthlyVisitTarget(prisma, visit.mrId, visit.visitDate, "achievedDoctorVisits");
  return visit;
};

const getDoctorVisitsRepo = async () => {
  return prisma.doctorVisit.findMany({
    include: {
      mr: MR_INCLUDE,
      doctor: true,
    },
    orderBy: { id: "desc" },
  });
};

const getDoctorVisitByIdRepo = async (id) => {
  return prisma.doctorVisit.findUnique({
    where: { id },
    include: {
      mr: MR_INCLUDE,
      doctor: true,
    },
  });
};

const updateDoctorVisitRepo = async (id, data) => {
  return prisma.doctorVisit.update({
    where: { id },
    data,
    include: {
      mr: MR_INCLUDE,
      doctor: true,
    },
  });
};

const deleteDoctorVisitRepo = async (id) => {
  return prisma.doctorVisit.delete({
    where: { id },
  });
};

const getDoctorVisitsByMRRepo = async (mrId) => {
  return prisma.doctorVisit.findMany({
    where: { mrId },
    include: {
      mr: MR_INCLUDE,
      doctor: true,
    },
    orderBy: { id: "desc" },
  });
};

const getDoctorVisitsByDoctorRepo = async (doctorId) => {
  return prisma.doctorVisit.findMany({
    where: { doctorId },
    include: {
      mr: MR_INCLUDE,
      doctor: true,
    },
    orderBy: { id: "desc" },
  });
};

module.exports = {
  createDoctorVisitRepo,
  getDoctorVisitsRepo,
  getDoctorVisitByIdRepo,
  updateDoctorVisitRepo,
  deleteDoctorVisitRepo,
  getDoctorVisitsByMRRepo,
  getDoctorVisitsByDoctorRepo,
};
