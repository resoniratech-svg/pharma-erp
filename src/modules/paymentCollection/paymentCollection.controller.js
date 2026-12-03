const prisma = require("../../config/db");
const { resolveUserScope } = require("../../utils/accessScope");

function computeExpectedOrderTotal(order) {
  if (!order) return 0;
  const items = Array.isArray(order.orderItems) ? order.orderItems : [];
  const itemsSubtotal = items.reduce(
    (sum, it) => sum + Number(it.amount ?? Number(it.quantity || 0) * Number(it.rate || 0)),
    0
  );
  const stored = Number(order.totalAmount || 0);
  if (itemsSubtotal > 0) {
    // Older orders saved totalAmount without 12% GST
    if (Math.abs(stored - itemsSubtotal) <= 1) {
      return Math.round(itemsSubtotal * 1.12 * 100) / 100;
    }
    return stored > 0 ? stored : Math.round(itemsSubtotal * 1.12 * 100) / 100;
  }
  return stored;
}

const getPaymentCollections = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    let where = {};

    if (scope.isAdmin || scope.isOperationalStaff) {
      where = {};
    } else if (scope.isRetailer) {
      if (!scope.retailer) {
        return res.status(200).json({ success: true, data: [] });
      }
      where = {
        OR: [
          { retailerId: scope.retailer.id },
          { retailerOrder: { retailerId: scope.retailer.id } },
          { invoice: { retailerId: scope.retailer.id } },
        ],
      };
    } else if (scope.isDistributor) {
      if (!scope.stockist) {
        return res.status(200).json({ success: true, data: [] });
      }
      where = {
        OR: [
          { stockistId: scope.stockist.id },
          { retailer: { stockistId: scope.stockist.id } },
          { retailerOrder: { stockistId: scope.stockist.id } },
          { invoice: { retailer: { stockistId: scope.stockist.id } } },
        ],
      };
    } else {
      return res.status(200).json({ success: true, data: [] });
    }

    const rows = await prisma.paymentCollection.findMany({
      where,
      include: {
        retailer: true,
        stockist: true,
        retailerOrder: {
          include: { stockist: true, retailer: true },
        },
        invoice: {
          include: { retailer: true },
        },
      },
      orderBy: { id: "desc" },
    });

    res.status(200).json({ success: true, data: rows });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const createPaymentCollection = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const body = req.body || {};

    const amount = Number(body.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Payment amount must be greater than zero.",
      });
    }

    const paymentMode = String(body.paymentMode || body.paymentMethod || "UPI").trim() || "UPI";
    const transactionRef = String(
      body.transactionRef ||
        body.referenceNumber ||
        `TXN-${Date.now().toString().slice(-8)}`
    ).trim();
    const remarks = body.remarks || body.notes ? String(body.remarks || body.notes).trim() : null;
    const paymentDate = body.paymentDate ? new Date(body.paymentDate) : new Date();

    // Resolve Invoice if provided
    let invoice = null;
    if (body.invoiceId && !isNaN(Number(body.invoiceId))) {
      invoice = await prisma.invoice.findUnique({
        where: { id: Number(body.invoiceId) },
        include: { retailer: true },
      });
    }
    const reqInvoiceNo = body.invoiceNo || body.invoiceNumber;
    if (!invoice && reqInvoiceNo) {
      invoice = await prisma.invoice.findUnique({
        where: { invoiceNumber: String(reqInvoiceNo) },
        include: { retailer: true },
      });
    }

    // Resolve RetailerOrder if provided or referenced on invoice.jsonPayload
    let retailerOrder = null;
    const reqOrderId = body.retailerOrderId || body.orderId;
    if (reqOrderId && !isNaN(Number(reqOrderId))) {
      retailerOrder = await prisma.retailerOrder.findUnique({
        where: { id: Number(reqOrderId) },
        include: { retailer: true, stockist: true, orderItems: true },
      });
    }
    const reqOrderNo =
      body.orderNumber ||
      body.orderNo ||
      (invoice?.jsonPayload && typeof invoice.jsonPayload === "object"
        ? invoice.jsonPayload.orderNo
        : null);
    if (!retailerOrder && reqOrderNo) {
      retailerOrder = await prisma.retailerOrder.findUnique({
        where: { orderNumber: String(reqOrderNo) },
        include: { retailer: true, stockist: true, orderItems: true },
      });
    }

    if (!retailerOrder && !invoice) {
      return res.status(400).json({
        success: false,
        message: "A valid approved order or invoice is required to record payment.",
      });
    }

    // Ownership & role authorization
    const targetRetailerId =
      retailerOrder?.retailerId ||
      invoice?.retailerId ||
      (body.retailerId && !isNaN(Number(body.retailerId)) ? Number(body.retailerId) : null);

    if (scope.isRetailer) {
      if (!scope.retailer || (targetRetailerId && targetRetailerId !== scope.retailer.id)) {
        return res.status(403).json({
          success: false,
          message: "Access denied: you can only pay for your own orders or invoices.",
        });
      }
    } else if (scope.isDistributor) {
      const ownStockistId = scope.stockist?.id;
      const orderStockistId =
        retailerOrder?.stockistId ||
        retailerOrder?.retailer?.stockistId ||
        invoice?.retailer?.stockistId;
      if (!ownStockistId || (orderStockistId && orderStockistId !== ownStockistId)) {
        return res.status(403).json({
          success: false,
          message: "Access denied: this payment does not belong to your distributorship.",
        });
      }
    } else if (!(scope.isAdmin || scope.isOperationalStaff)) {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    // Ensure order was approved by distributor before accepting payment
    if (retailerOrder) {
      const statusUpper = String(retailerOrder.status || "").trim().toUpperCase();
      if (["DRAFT", "PENDING", "REJECTED", "CANCELLED"].includes(statusUpper)) {
        return res.status(400).json({
          success: false,
          message: "Order must be approved by the distributor before payment can be made.",
        });
      }
    }

    const receiptNumber = `RCP-${Date.now().toString().slice(-6)}`;
    const resolvedStockistId =
      retailerOrder?.stockistId ||
      retailerOrder?.retailer?.stockistId ||
      invoice?.retailer?.stockistId ||
      null;

    const result = await prisma.$transaction(async (tx) => {
      // If paying against an order, also settle any matching existing invoice in DB
      let linkedInvoice = invoice;
      if (!linkedInvoice && retailerOrder && (retailerOrder.retailerId || targetRetailerId || retailerOrder.stockistId)) {
        const whereClause = retailerOrder.retailerId || targetRetailerId
          ? { retailerId: retailerOrder.retailerId || targetRetailerId }
          : { stockistId: retailerOrder.stockistId };
        const candidateInvoices = await tx.invoice.findMany({
          where: whereClause,
          orderBy: { id: "desc" },
        });
        linkedInvoice =
          candidateInvoices.find(
            (inv) =>
              inv.jsonPayload &&
              typeof inv.jsonPayload === "object" &&
              inv.jsonPayload.orderNo === retailerOrder.orderNumber
          ) || null;
      }

      let totalPaidForOrder = amount;
      let orderPaymentStatus = "PAID";
      let updatedOrder = null;

      if (retailerOrder) {
        const priorPaid = Number(retailerOrder.paidAmount || 0);
        totalPaidForOrder = Math.round((priorPaid + amount) * 100) / 100;
        const expectedTotal = computeExpectedOrderTotal(retailerOrder);
        const isFullyPaid = expectedTotal <= 0 || totalPaidForOrder >= expectedTotal - 1;
        orderPaymentStatus = isFullyPaid ? "PAID" : "PARTIALLY_PAID";

        updatedOrder = await tx.retailerOrder.update({
          where: { id: retailerOrder.id },
          data: {
            paidAmount: totalPaidForOrder,
            paymentStatus: orderPaymentStatus,
            paymentMode,
            paymentRef: transactionRef,
            paidAt: isNaN(paymentDate.getTime()) ? new Date() : paymentDate,
          },
          include: { retailer: true, stockist: true, orderItems: { include: { product: true } } },
        });
      }

      if (linkedInvoice) {
        const expectedInvTotal = Number(linkedInvoice.totalAmount || 0);
        const paidOnInvoice = updatedOrder ? totalPaidForOrder : amount;
        const isInvPaid = expectedInvTotal <= 0 || paidOnInvoice >= expectedInvTotal - 1;
        await tx.invoice.update({
          where: { id: linkedInvoice.id },
          data: {
            status: isInvPaid ? "PAID" : "PARTIALLY_PAID",
            outstandingAmount: isInvPaid ? 0 : Math.max(0, expectedInvTotal - paidOnInvoice),
          },
        });
      }

      const paymentRecord = await tx.paymentCollection.create({
        data: {
          companyId: retailerOrder?.companyId || linkedInvoice?.companyId || 1,
          invoiceId: linkedInvoice?.id || null,
          retailerOrderId: retailerOrder?.id || null,
          retailerId: targetRetailerId || scope.retailer?.id || null,
          stockistId: resolvedStockistId,
          orderNumber: retailerOrder?.orderNumber || reqOrderNo || null,
          invoiceNo: linkedInvoice?.invoiceNumber || reqInvoiceNo || null,
          receiptNumber,
          amount,
          paymentMode,
          transactionRef,
          status: orderPaymentStatus === "PARTIALLY_PAID" ? "PARTIALLY_PAID" : "COMPLETED",
          paymentDate: isNaN(paymentDate.getTime()) ? new Date() : paymentDate,
          remarks:
            remarks ||
            (retailerOrder
              ? `Payment for order ${retailerOrder.orderNumber}`
              : `Payment for invoice ${linkedInvoice?.invoiceNumber || reqInvoiceNo || ""}`),
        },
        include: {
          retailer: true,
          stockist: true,
          retailerOrder: true,
          invoice: true,
        },
      });

      return { payment: paymentRecord, order: updatedOrder };
    });

    res.status(201).json({
      success: true,
      data: result.payment,
      order: result.order,
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

module.exports = {
  getPaymentCollections,
  createPaymentCollection,
};
