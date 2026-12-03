const prisma = require("../../config/db");
const repository = require("./chemistVisit.repository");
const {
  MR_INCLUDE,
  parseOptionalDate,
  parseVisitDateTime,
  resolveMrForVisit,
  resolveOrCreateChemist,
  resolveOrCreateStockist,
  incrementMonthlyVisitTarget,
} = require("../../utils/visitHelpers");

const createChemistVisit = async (data, scope = null) => {
  const partyType = String(data.partyType || "CHEMIST").toUpperCase() === "STOCKIST" ? "STOCKIST" : "CHEMIST";

  if (scope) {
    const mr = await resolveMrForVisit(prisma, scope, data);
    let chemistId = null;
    let stockistId = null;

    if (partyType === "STOCKIST") {
      const stockist = await resolveOrCreateStockist(prisma, data);
      stockistId = stockist.id;
    } else {
      const chemist = await resolveOrCreateChemist(prisma, data);
      chemistId = chemist.id;
    }

    return repository.createChemistVisitRepo({
      ...data,
      mrId: mr.id,
      chemistId,
      stockistId,
      partyType,
    });
  }

  return repository.createChemistVisitRepo({ ...data, partyType });
};

const bulkCreateChemistVisits = async (rows, scope) => {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("No rows provided for Excel import.");
  }

  return prisma.$transaction(async (tx) => {
    const created = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      try {
        const mr = await resolveMrForVisit(tx, scope, row);
        const rawCategory = String(row.partyType || row.visitCategory || "CHEMIST").trim().toUpperCase();
        const partyType = rawCategory.includes("STOCKIST") || rawCategory.includes("DISTRIBUTOR") ? "STOCKIST" : "CHEMIST";

        let chemistId = null;
        let stockistId = null;
        if (partyType === "STOCKIST") {
          const stockist = await resolveOrCreateStockist(tx, row);
          stockistId = stockist.id;
        } else {
          const chemist = await resolveOrCreateChemist(tx, row);
          chemistId = chemist.id;
        }

        const visitDate = parseVisitDateTime(row.visitDate, row.visitTime);

        const visit = await tx.chemistVisit.create({
          data: {
            mrId: mr.id,
            chemistId,
            stockistId,
            partyType,
            visitDate,
            visitTime: row.visitTime ? String(row.visitTime).trim() : null,
            visitType: row.visitType ? String(row.visitType).trim() : "Routine Visit",
            stockCheck: row.stockCheck ? String(row.stockCheck).trim() : "Pending",
            stockistType: row.stockistType ? String(row.stockistType).trim() : (partyType === "STOCKIST" ? "Wholesale Distributor" : null),
            stockistClass: row.stockistClass ? String(row.stockistClass).replace(/^Class\s+/i, "").trim() : (partyType === "STOCKIST" ? "B" : null),
            businessPotential: row.businessPotential ? String(row.businessPotential).trim() : (partyType === "STOCKIST" ? "Medium" : null),
            samplesGiven: row.samplesGiven !== undefined && row.samplesGiven !== "" ? Number(row.samplesGiven) || 0 : 0,
            quantity: row.quantity ? String(row.quantity).trim() : null,
            status: row.status ? String(row.status).trim() : "Completed",
            remarks: row.remarks ? String(row.remarks).trim() : "",
            productsDiscussed: row.productsDiscussed || row.medicine ? String(row.productsDiscussed || row.medicine).trim() : "",
            orderValue: row.orderValue !== undefined && row.orderValue !== "" ? Number(row.orderValue) || 0 : 0,
            latitude: row.latitude ? Number(row.latitude) : null,
            longitude: row.longitude ? Number(row.longitude) : null,
            nextFollowUpDate: parseOptionalDate(row.nextFollowUpDate || row.nextFollowUp),
          },
          include: {
            mr: MR_INCLUDE,
            chemist: true,
            stockist: true,
          },
        });

        await incrementMonthlyVisitTarget(tx, mr.id, visitDate, "achievedChemistVisits");
        created.push(visit);
      } catch (err) {
        throw new Error(`Row ${i + 2}: ${err.message}`);
      }
    }
    return created;
  });
};

const getAllChemistVisits = async (partyType = null) => repository.getAllChemistVisitsRepo(partyType);
const getChemistVisitById = async (id) => repository.getChemistVisitByIdRepo(id);
const updateChemistVisit = async (id, data) => repository.updateChemistVisitRepo(id, data);
const deleteChemistVisit = async (id) => repository.deleteChemistVisitRepo(id);
const getChemistVisitsByMr = async (mrId, partyType = null) => repository.getChemistVisitsByMrRepo(mrId, partyType);
const getChemistVisitsByChemist = async (chemistId) => repository.getChemistVisitsByChemistRepo(chemistId);

module.exports = {
  createChemistVisit,
  bulkCreateChemistVisits,
  getAllChemistVisits,
  getChemistVisitById,
  updateChemistVisit,
  deleteChemistVisit,
  getChemistVisitsByMr,
  getChemistVisitsByChemist,
};
