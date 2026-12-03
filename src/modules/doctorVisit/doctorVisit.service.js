const prisma = require("../../config/db");
const repository = require("./doctorVisit.repository");
const {
  MR_INCLUDE,
  parseOptionalDate,
  parseVisitDateTime,
  resolveMrForVisit,
  resolveOrCreateDoctor,
  incrementMonthlyVisitTarget,
} = require("../../utils/visitHelpers");

const createDoctorVisitService = async (data, scope = null) => {
  if (scope) {
    const resolvedMr = await resolveMrForVisit(prisma, scope, data);
    const resolvedDoc = await resolveOrCreateDoctor(prisma, data);
    return repository.createDoctorVisitRepo({
      ...data,
      mrId: resolvedMr.id,
      doctorId: resolvedDoc.id,
    });
  }
  return repository.createDoctorVisitRepo(data);
};

const bulkCreateDoctorVisitsService = async (rows, scope) => {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("No rows provided for Excel import.");
  }

  return prisma.$transaction(async (tx) => {
    const created = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      try {
        const mr = await resolveMrForVisit(tx, scope, row);
        const doctor = await resolveOrCreateDoctor(tx, row);
        const visitDate = parseVisitDateTime(row.visitDate, row.visitTime);

        const visit = await tx.doctorVisit.create({
          data: {
            mrId: mr.id,
            doctorId: doctor.id,
            visitDate,
            visitTime: row.visitTime ? String(row.visitTime).trim() : null,
            visitType: row.visitType ? String(row.visitType).trim() : "Routine Visit",
            doctorClass: row.doctorClass ? String(row.doctorClass).replace(/^Class\s+/i, "").trim() : "B",
            prescriptionPotential: row.prescriptionPotential || row.rxPotential || "Medium",
            status: row.status ? String(row.status).trim() : "Completed",
            remarks: row.remarks ? String(row.remarks).trim() : "",
            productsDiscussed: row.productsDiscussed ? String(row.productsDiscussed).trim() : "",
            samplesGiven: row.samplesGiven !== undefined && row.samplesGiven !== "" ? Number(row.samplesGiven) || 0 : 0,
            latitude: row.latitude ? Number(row.latitude) : null,
            longitude: row.longitude ? Number(row.longitude) : null,
            nextFollowUpDate: parseOptionalDate(row.nextFollowUpDate || row.nextFollowUp),
          },
          include: {
            mr: MR_INCLUDE,
            doctor: true,
          },
        });

        await incrementMonthlyVisitTarget(tx, mr.id, visitDate, "achievedDoctorVisits");
        created.push(visit);
      } catch (err) {
        throw new Error(`Row ${i + 2}: ${err.message}`);
      }
    }
    return created;
  });
};

const getDoctorVisitsService = async () => repository.getDoctorVisitsRepo();
const getDoctorVisitByIdService = async (id) => repository.getDoctorVisitByIdRepo(id);
const updateDoctorVisitService = async (id, data) => repository.updateDoctorVisitRepo(id, data);
const deleteDoctorVisitService = async (id) => repository.deleteDoctorVisitRepo(id);
const getDoctorVisitsByMRService = async (mrId) => repository.getDoctorVisitsByMRRepo(mrId);
const getDoctorVisitsByDoctorService = async (doctorId) => repository.getDoctorVisitsByDoctorRepo(doctorId);

module.exports = {
  createDoctorVisitService,
  bulkCreateDoctorVisitsService,
  getDoctorVisitsService,
  getDoctorVisitByIdService,
  updateDoctorVisitService,
  deleteDoctorVisitService,
  getDoctorVisitsByMRService,
  getDoctorVisitsByDoctorService,
};
