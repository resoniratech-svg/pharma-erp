const prisma = require("../../config/db");

const getSuperAdminDashboardService = async () => {
  // 1. Total Sales
  const salesResult = await prisma.invoice.aggregate({
    _sum: { totalAmount: true }
  }).catch(() => ({ _sum: { totalAmount: 0 } }));
  const totalSales = salesResult._sum.totalAmount || 0;

  // 2. Outstanding Amount
  const outstandingResult = await prisma.invoice.aggregate({
    _sum: { totalAmount: true },
    where: {
      status: {
        notIn: ['PAID', 'CANCELLED']
      }
    }
  }).catch(() => ({ _sum: { totalAmount: 0 } }));
  const outstandingAmount = outstandingResult._sum.totalAmount || 0;

  // 3. Top Product
  const topProductsRaw = await prisma.invoiceItem.groupBy({
    by: ['productId'],
    _sum: { amount: true },
    orderBy: { _sum: { amount: 'desc' } },
    take: 1
  }).catch(() => []);

  let topProduct = 'N/A';
  let topProductSales = 0;
  if (topProductsRaw.length > 0) {
    const topProdDb = await prisma.product.findUnique({
      where: { id: topProductsRaw[0].productId }
    }).catch(() => null);
    topProduct = topProdDb ? topProdDb.name : 'Unknown Product';
    topProductSales = topProductsRaw[0]._sum.amount || 0;
  }

  // 4. Top Retailer (Distributor Perf)
  const topRetailersRaw = await prisma.invoice.groupBy({
    by: ['retailerId'],
    _sum: { totalAmount: true },
    orderBy: { _sum: { totalAmount: 'desc' } },
    take: 1
  }).catch(() => []);

  let topRetailer = 'N/A';
  let topRetailerSales = 0;
  let topRetailerObj = null;
  if (topRetailersRaw.length > 0 && topRetailersRaw[0].retailerId) {
    topRetailerObj = await prisma.retailer.findUnique({
      where: { id: topRetailersRaw[0].retailerId }
    }).catch(() => null);
    topRetailer = topRetailerObj ? topRetailerObj.name : 'Unknown Retailer';
    topRetailerSales = topRetailersRaw[0]._sum.totalAmount || 0;
  }

  // 5. State-wise Sales & 6-month Sales Trend from Invoices
  const allInvoices = await prisma.invoice.findMany({
    where: { status: { not: 'CANCELLED' } },
    select: {
      totalAmount: true,
      invoiceDate: true,
      retailer: { select: { address: true } },
      stockist: { select: { address: true } },
    },
  }).catch(() => []);

  const knownStates = [
    'Maharashtra', 'Karnataka', 'Gujarat', 'Delhi', 'Tamil Nadu', 'Telangana',
    'Andhra Pradesh', 'Uttar Pradesh', 'West Bengal', 'Rajasthan', 'Kerala',
    'Madhya Pradesh', 'Punjab', 'Haryana', 'Bihar', 'Odisha', 'Assam',
  ];
  const extractState = (address) => {
    if (!address) return null;
    const lower = address.toLowerCase();
    return knownStates.find((s) => lower.includes(s.toLowerCase())) || null;
  };

  const stateTotals = {};
  for (const inv of allInvoices) {
    const state =
      extractState(inv.retailer?.address) ||
      extractState(inv.stockist?.address) ||
      (topRetailerObj ? extractState(topRetailerObj.address) : null);
    if (state) {
      stateTotals[state] = (stateTotals[state] || 0) + Number(inv.totalAmount || 0);
    }
  }

  let topState = 'N/A';
  let topStateSales = 0;
  for (const [state, amount] of Object.entries(stateTotals)) {
    if (amount > topStateSales) {
      topState = state;
      topStateSales = amount;
    }
  }

  // 6. Pending Dispatches
  const pendingDispatchCount = await prisma.retailerOrder.count({
    where: { status: { in: ['PENDING', 'PROCESSING'] } }
  }).catch(() => 0);

  // 7. Low Stock Alerts
  let lowStockCount = 0;
  try {
    const { getLowStockProductsRepo } = require("../lowStockAlert/lowStockAlert.repository");
    const lowStockProducts = await getLowStockProductsRepo();
    lowStockCount = lowStockProducts.length;
  } catch (e) {
    console.error('Error calculating low stock', e);
  }

  // 8. Expiry Alerts
  const ninetyDaysFromNow = new Date();
  ninetyDaysFromNow.setDate(ninetyDaysFromNow.getDate() + 90);
  const expiryAlertsCount = await prisma.batch.count({
    where: {
      expiryDate: { lte: ninetyDaysFromNow, gte: new Date() }
    }
  }).catch(() => 0);

  // 9. Extra UI Metrics
  const leadFunnelCount = await prisma.lead.count({
    where: { status: { notIn: ['CONVERTED', 'DEAD'] } }
  }).catch(() => 0);
  
  const mrActivityCount = await prisma.doctorVisit.count({
    where: { visitDate: { gte: new Date(new Date().setHours(0,0,0,0)) } }
  }).catch(() => 0);

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const now = new Date();
  const chartSalesData = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const m = d.getMonth();
    const y = d.getFullYear();
    const monthSales = allInvoices
      .filter((inv) => {
        const dt = new Date(inv.invoiceDate);
        return dt.getMonth() === m && dt.getFullYear() === y;
      })
      .reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);
    chartSalesData.push({ name: monthNames[m], sales: monthSales });
  }

  return {
    totalSales,
    outstandingAmount,
    topProduct,
    topProductSales,
    topRetailer,
    topRetailerSales,
    topState,
    topStateSales,
    pendingDispatchCount,
    lowStockCount,
    expiryAlertsCount,
    leadFunnelCount,
    mrActivityCount,
    chartSalesData
  };
};

module.exports = { getSuperAdminDashboardService };
