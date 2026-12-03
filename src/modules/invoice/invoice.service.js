const prisma = require("../../config/db");
const repository = require("./invoice.repository");

const buildJsonPayload = (data, existingPayload = null) => {
  const base = existingPayload && typeof existingPayload === "object" ? { ...existingPayload } : {};
  const fields = [
    "items",
    "customerName",
    "paymentMode",
    "orderNo",
    "dispatchNo",
    "distributorName",
    "distributorCode",
    "retailerCode",
    "dueDate",
    "cgstTotal",
    "sgstTotal",
    "igstTotal",
    "roundOff",
    "transportMode",
    "transportCompany",
    "vehicleNo",
    "lrNumber",
    "packages",
    "invoiceType",
    "stockistId",
  ];
  let hasAny = Object.keys(base).length > 0;
  for (const key of fields) {
    if (data[key] !== undefined) {
      base[key] = data[key];
      hasAny = true;
    }
  }
  return hasAny ? base : undefined;
};

const createInvoiceService = async (data) => {
  let retailerId = data.retailerId && !isNaN(parseInt(data.retailerId, 10)) ? parseInt(data.retailerId, 10) : null;
  let stockistId = data.stockistId && !isNaN(parseInt(data.stockistId, 10)) ? parseInt(data.stockistId, 10) : null;

  if (retailerId) {
    const exists = await prisma.retailer.findUnique({ where: { id: retailerId } });
    if (!exists) retailerId = null;
  }

  let linkedOrderForPayment = null;
  if (data.orderNo) {
    linkedOrderForPayment = await prisma.retailerOrder.findFirst({
      where: { orderNumber: String(data.orderNo) },
      select: { retailerId: true, stockistId: true, paymentStatus: true, paymentMode: true },
    });
    if (!retailerId && linkedOrderForPayment?.retailerId) {
      retailerId = linkedOrderForPayment.retailerId;
    }
    if (!stockistId && !linkedOrderForPayment?.retailerId && linkedOrderForPayment?.stockistId) {
      stockistId = linkedOrderForPayment.stockistId;
    }
  }

  const isDistributorInvoice = Boolean(
    String(data.invoiceType || "").toUpperCase() === "DISTRIBUTOR" ||
    (linkedOrderForPayment && linkedOrderForPayment.stockistId && !linkedOrderForPayment.retailerId) ||
    (stockistId && !retailerId && !data.retailerCode)
  );
  const invoiceType = isDistributorInvoice ? "DISTRIBUTOR" : "RETAILER";

  if (isDistributorInvoice) {
    retailerId = null;
    if (stockistId) {
      const stExists = await prisma.stockist.findUnique({ where: { id: stockistId } });
      if (!stExists) stockistId = null;
    }
    if (!stockistId && data.distributorCode) {
      const byCode = await prisma.stockist.findFirst({
        where: { code: { equals: String(data.distributorCode), mode: "insensitive" } },
      });
      if (byCode) stockistId = byCode.id;
    }
    if (!stockistId && (data.distributorName || data.customerName)) {
      const nameVal = String(data.distributorName || data.customerName);
      const byName = await prisma.stockist.findFirst({
        where: { name: { equals: nameVal, mode: "insensitive" } },
      });
      if (byName) stockistId = byName.id;
    }
  } else {
    if (!retailerId && data.retailerCode) {
      const foundByCode = await prisma.retailer.findFirst({
        where: { code: { equals: String(data.retailerCode), mode: 'insensitive' } }
      });
      if (foundByCode) retailerId = foundByCode.id;
    }

    if (!retailerId && data.customerName) {
      const found = await prisma.retailer.findFirst({
        where: { name: { equals: data.customerName, mode: 'insensitive' } }
      });
      if (found) retailerId = found.id;
    }

    if (!retailerId) {
      let fallbackRetailer = await prisma.retailer.findFirst();
      if (!fallbackRetailer) {
        let stockist = await prisma.stockist.findFirst();
        if (!stockist) {
          stockist = await prisma.stockist.create({
            data: {
              name: "Default Stockist",
              code: "STK-DEFAULT",
              mobile: "9999999999"
            }
          });
        }
        fallbackRetailer = await prisma.retailer.create({
          data: {
            stockistId: stockist.id,
            name: data.customerName || "Default Retailer",
            code: `RET-${Date.now()}`,
            mobile: "9999999999",
            address: "Main Store"
          }
        });
      }
      retailerId = fallbackRetailer.id;
    }
  }

  let invoiceNumber = data.invoiceNumber || data.invoiceNo || (isDistributorInvoice ? `DIST-INV-${Date.now()}` : `GST-${Date.now()}`);
  const existingInv = await prisma.invoice.findUnique({ where: { invoiceNumber } });
  const existingOrderNo = existingInv?.jsonPayload && typeof existingInv.jsonPayload === "object"
    ? existingInv.jsonPayload.orderNo
    : null;

  const jsonPayload = buildJsonPayload({ ...data, invoiceType, stockistId }, existingInv?.jsonPayload);

  const isOrderPaid = String(linkedOrderForPayment?.paymentStatus || "").toUpperCase() === "PAID";
  const resolvedInvoiceStatus = isOrderPaid ? "PAID" : (data.status || "PENDING");
  const totalAmt = Number(data.totalAmount || data.grandTotal || 0);

  if (existingInv) {
    if (!data.orderNo || !existingOrderNo || existingOrderNo === data.orderNo) {
      return repository.updateInvoiceRepo(existingInv.id, {
        retailerId,
        stockistId,
        invoiceType,
        subTotal: Number(data.subTotal || 0),
        gstAmount: Number(data.gstAmount || 0),
        totalAmount: totalAmt,
        status: isOrderPaid ? "PAID" : (data.status || existingInv.status || 'PENDING'),
        outstandingAmount: isOrderPaid ? 0 : totalAmt,
        ...(jsonPayload ? { jsonPayload } : {}),
      });
    }
    invoiceNumber = `${invoiceNumber}-${String(Date.now()).slice(-4)}`;
  }

  const payload = {
    invoiceNumber,
    retailerId,
    stockistId,
    invoiceType,
    subTotal: Number(data.subTotal || 0),
    gstAmount: Number(data.gstAmount || 0),
    totalAmount: totalAmt,
    status: resolvedInvoiceStatus,
    outstandingAmount: isOrderPaid ? 0 : totalAmt,
    jsonPayload
  };

  return repository.createInvoiceRepo(payload);
};

const getInvoicesService =
  async () => {

    return repository
      .getInvoicesRepo();

  };

const getInvoiceByIdService =
  async (id) => {

    return repository
      .getInvoiceByIdRepo(id);

  };

const updateInvoiceService =
  async (id, data) => {
    const payload = {};
    if (data.status) payload.status = data.status;
    if (data.subTotal !== undefined) payload.subTotal = Number(data.subTotal);
    if (data.gstAmount !== undefined) payload.gstAmount = Number(data.gstAmount);
    if (data.totalAmount !== undefined) payload.totalAmount = Number(data.totalAmount);
    if (data.retailerId) payload.retailerId = Number(data.retailerId);

    const nextPayload = data.jsonPayload || buildJsonPayload(data);
    if (nextPayload) {
      payload.jsonPayload = nextPayload;
    }

    return repository
      .updateInvoiceRepo(
        id,
        payload
      );
  };

const deleteInvoiceService =
  async (id) => {

    return repository
      .deleteInvoiceRepo(id);

  };

module.exports = {
  createInvoiceService,
  getInvoicesService,
  getInvoiceByIdService,
  updateInvoiceService,
  deleteInvoiceService,
};