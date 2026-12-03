const prisma = require("../../config/db");
const {
  MR_INCLUDE,
  parseOptionalDate,
  parseVisitDateTime,
  incrementMonthlyVisitTarget,
} = require("../../utils/visitHelpers");

const VISIT_INCLUDE = {
  mr: MR_INCLUDE,
  chemist: true,
  stockist: true,
};

const createChemistVisitRepo = async (data) => {
  const visitDate = parseVisitDateTime(data.visitDate, data.visitTime);
  const partyType = String(data.partyType || "CHEMIST").toUpperCase() === "STOCKIST" ? "STOCKIST" : "CHEMIST";

  const visit = await prisma.chemistVisit.create({
    data: {
      mrId: Number(data.mrId),
      chemistId: partyType === "CHEMIST" && data.chemistId ? Number(data.chemistId) : null,
      stockistId: partyType === "STOCKIST" && data.stockistId ? Number(data.stockistId) : null,
      partyType,
      visitDate,
      visitTime: data.visitTime ? String(data.visitTime).trim() : null,
      visitType: data.visitType ? String(data.visitType).trim() : (partyType === "STOCKIST" ? "Routine Visit" : "Routine Visit"),
      stockCheck: data.stockCheck ? String(data.stockCheck).trim() : "Pending",
      stockistType: data.stockistType ? String(data.stockistType).trim() : (partyType === "STOCKIST" ? "Wholesale Distributor" : null),
      stockistClass: data.stockistClass ? String(data.stockistClass).replace(/^Class\s+/i, "").trim() : (partyType === "STOCKIST" ? "B" : null),
      businessPotential: data.businessPotential ? String(data.businessPotential).trim() : (partyType === "STOCKIST" ? "Medium" : null),
      samplesGiven: data.samplesGiven !== undefined && data.samplesGiven !== null && data.samplesGiven !== ""
        ? Number(data.samplesGiven) || 0
        : 0,
      quantity: data.quantity ? String(data.quantity).trim() : null,
      status: data.status ? String(data.status).trim() : "Completed",
      remarks: data.remarks || "",
      productsDiscussed: data.productsDiscussed || "",
      orderValue: data.orderValue !== undefined && data.orderValue !== null && data.orderValue !== ""
        ? Number(data.orderValue) || 0
        : 0,
      latitude: data.latitude !== undefined && data.latitude !== null && data.latitude !== "" ? Number(data.latitude) : null,
      longitude: data.longitude !== undefined && data.longitude !== null && data.longitude !== "" ? Number(data.longitude) : null,
      nextFollowUpDate: parseOptionalDate(data.nextFollowUpDate || data.nextFollowUp),
    },
    include: VISIT_INCLUDE,
  });

  await incrementMonthlyVisitTarget(prisma, visit.mrId, visit.visitDate, "achievedChemistVisits");
  return visit;
};

const getAllChemistVisitsRepo = async (partyType = null) => {
  const where = partyType ? { partyType: String(partyType).toUpperCase() } : {};
  return prisma.chemistVisit.findMany({
    where,
    include: VISIT_INCLUDE,
    orderBy: { visitDate: "desc" },
  });
};

const getChemistVisitByIdRepo = async (id) => {
  return prisma.chemistVisit.findUnique({
    where: { id: Number(id) },
    include: VISIT_INCLUDE,
  });
};

const updateChemistVisitRepo = async (id, data) => {
  return prisma.chemistVisit.update({
    where: { id: Number(id) },
    data,
    include: VISIT_INCLUDE,
  });
};

const deleteChemistVisitRepo = async (id) => {
  return prisma.chemistVisit.delete({
    where: { id: Number(id) },
  });
};

const getChemistVisitsByMrRepo = async (mrId, partyType = null) => {
  const where = {
    mrId: Number(mrId),
    ...(partyType ? { partyType: String(partyType).toUpperCase() } : {}),
  };
  return prisma.chemistVisit.findMany({
    where,
    include: VISIT_INCLUDE,
    orderBy: { visitDate: "desc" },
  });
};

const getChemistVisitsByChemistRepo = async (chemistId) => {
  return prisma.chemistVisit.findMany({
    where: { chemistId: Number(chemistId) },
    include: VISIT_INCLUDE,
    orderBy: { visitDate: "desc" },
  });
};

module.exports = {
  createChemistVisitRepo,
  getAllChemistVisitsRepo,
  getChemistVisitByIdRepo,
  updateChemistVisitRepo,
  deleteChemistVisitRepo,
  getChemistVisitsByMrRepo,
  getChemistVisitsByChemistRepo,
};
