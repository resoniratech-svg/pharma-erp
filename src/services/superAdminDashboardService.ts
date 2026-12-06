import { apiRequest } from './apiClient';
import { billingService } from './billingService';
import { productService } from './productService';
import { warehouseService } from './warehouseService';
import { transportChallanService } from './transportChallanService';
import { distributorMasterService } from './distributorMasterService';

export interface DashboardMetrics {
  totalRevenue: number;
  totalRevenueStr: string;
  totalOrders: number;
  salesGrowthStr: string;
  activeCustomers: number;
  outstandingReceivables: number;
  outstandingReceivablesStr: string;
  topState: string;
  
  // Stock Metrics
  totalInventoryValue: number;
  totalInventoryValueStr: string;
  lowStockCount: number;
  nearExpiryCount: number;
  deadStockValueStr: string;

  // Payment Metrics
  overdueAmountStr: string;
  criticalCasesCount: number;
  collectionEfficiencyStr: string;

  // Dispatch Metrics
  totalDispatchesMTD: number;
  inTransitCount: number;
  deliveredCount: number;
  delayedCount: number;

  // Export Metrics
  totalExportOrders: number;
  activeExportShipments: number;
  exportRevenueStr: string;
  pendingCustomsCount: number;

  // Dynamic Lists
  stateSales: any[];
  monthlyTrend: { month: string; target: number; revenue: number }[];
  productProfitability: any[];
  liveStockItems: any[];
  pendingPayments: any[];
  dispatchItems: any[];
  exportOrders: any[];
}

export const superAdminDashboardService = {
  async loadDashboardMetrics(): Promise<DashboardMetrics> {
    let invoices: any[] = [];
    let products: any[] = [];
    let warehouses: any[] = [];
    let dispatches: any[] = [];
    let challans: any[] = [];
    let distributors: any[] = [];
    let deadStockItems: any[] = [];
    let exportStats: any = null;
    let exportOrders: any[] = [];

    const [invRes, prodRes, whRes, dispRes, chRes, distRes, deadRes, expStatsRes, expOrdersRes] = await Promise.allSettled([
      billingService.loadInvoices(),
      productService.loadProducts(),
      warehouseService.loadWarehouses(),
      transportChallanService.loadDispatches(),
      transportChallanService.loadChallans(),
      distributorMasterService.fetchFromApi(),
      apiRequest<any>('/alerts/dead-stock'),
      apiRequest<any>('/exports/dashboard-stats'),
      apiRequest<any>('/exports/orders'),
    ]);

    if (invRes.status === 'fulfilled' && Array.isArray(invRes.value)) invoices = invRes.value;
    if (prodRes.status === 'fulfilled' && Array.isArray(prodRes.value)) products = prodRes.value;
    if (whRes.status === 'fulfilled' && Array.isArray(whRes.value)) warehouses = whRes.value;
    if (dispRes.status === 'fulfilled' && Array.isArray(dispRes.value)) dispatches = dispRes.value;
    if (chRes.status === 'fulfilled' && Array.isArray(chRes.value)) challans = chRes.value;
    if (distRes.status === 'fulfilled' && Array.isArray(distRes.value)) distributors = distRes.value;
    if (deadRes.status === 'fulfilled' && deadRes.value?.data) deadStockItems = Array.isArray(deadRes.value.data) ? deadRes.value.data : [];
    if (expStatsRes.status === 'fulfilled' && expStatsRes.value?.data) exportStats = expStatsRes.value.data;
    if (expOrdersRes.status === 'fulfilled' && expOrdersRes.value?.data) exportOrders = Array.isArray(expOrdersRes.value.data) ? expOrdersRes.value.data : [];

    // 1. Sales & Revenue Calculations
    const totalRevenueNum = invoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
    const totalOrdersNum = invoices.length;
    const activeCustNum = distributors.length;

    const outstandingNum = invoices
      .filter(inv => inv.status === 'UNPAID' || inv.status === 'PENDING' || inv.status === 'Unpaid')
      .reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);

    // Monthly Trend & MoM Growth (last 6 calendar months)
    const now = new Date();
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyTrend: { month: string; target: number; revenue: number }[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = d.getMonth();
      const y = d.getFullYear();
      const monthRev = invoices
        .filter((inv) => {
          const dt = inv.invoiceDate ? new Date(inv.invoiceDate) : null;
          return dt && dt.getMonth() === m && dt.getFullYear() === y;
        })
        .reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
      monthlyTrend.push({
        month: monthNames[m],
        target: 0,
        revenue: Number((monthRev / 10000000).toFixed(2)),
      });
    }
    const currMonthRev = monthlyTrend[monthlyTrend.length - 1]?.revenue || 0;
    const prevMonthRev = monthlyTrend[monthlyTrend.length - 2]?.revenue || 0;
    const growthPct = prevMonthRev > 0 ? (((currMonthRev - prevMonthRev) / prevMonthRev) * 100).toFixed(1) : '0';
    const salesGrowthStr = `${Number(growthPct) > 0 ? '+' : ''}${growthPct}%`;

    // 2. Stock Metrics Calculations
    const totalStockValNum = products.reduce((sum, p) => sum + ((Number(p.ptr) || 0) * (Number(p.availableQty) || 0)), 0);
    const lowStockCount = products.filter(p => (Number(p.availableQty) || 0) < 20).length;
    const nearExpiryCount = products.filter(p => p.nearExpiry).length;
    const deadStockValNum = deadStockItems.reduce((sum, item) => {
      const qty = Number(item.availableQty ?? item.quantity ?? 0);
      const ptr = Number(item.batch?.product?.ptr ?? item.batch?.product?.mrp ?? item.ptr ?? 0);
      return sum + qty * ptr;
    }, 0);

    // 3. Dispatch Metrics Calculations
    const totalDispatchesMTD = dispatches.length;
    const inTransitCount = dispatches.filter(d => d.status === 'In Transit' || d.status === 'Dispatched').length;
    const deliveredCount = dispatches.filter(d => d.status === 'Delivered').length;
    const delayedCount = dispatches.filter(d => d.status === 'Delayed' || d.status === 'Cancelled').length;

      // 4. Calculate distributor-wise sales from invoices
      const distributorSalesMap = new Map<string, any>();
      invoices.forEach(inv => {
        const dName = inv.customerName || 'Unknown Distributor';
        if (!distributorSalesMap.has(dName)) {
          distributorSalesMap.set(dName, {
            id: dName,
            state: dName,
            revenueVal: 0,
            orders: 0,
            activeCustomers: 1,
            outstandingVal: 0
          });
        }
        const record = distributorSalesMap.get(dName);
        record.revenueVal += (Number(inv.grandTotal) || 0);
        record.orders += 1;
        if (['UNPAID', 'PENDING', 'Unpaid', 'OVERDUE', 'Overdue'].includes(inv.status)) {
          record.outstandingVal += (Number(inv.grandTotal) || 0);
        }
      });

      const sortedSales = Array.from(distributorSalesMap.values()).sort((a, b) => b.revenueVal - a.revenueVal);
      const formatCurrency = (val: number) => `₹ ${(val / 10000000).toFixed(2)} Cr`;

      const finalStateSales = sortedSales.map((s, idx) => ({
        id: String(idx + 1),
        state: s.state,
        revenue: formatCurrency(s.revenueVal),
        revenueVal: s.revenueVal,
        orders: s.orders,
        activeCustomers: s.activeCustomers,
        outstanding: formatCurrency(s.outstandingVal),
        growth: '0%',
        status: idx === 0 ? 'High' : idx < 3 ? 'Medium' : 'Low'
      }));

      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const criticalInvoices = invoices.filter(inv => {
        if (inv.status === 'OVERDUE' || inv.status === 'Overdue') return true;
        if (['UNPAID', 'PENDING', 'Unpaid'].includes(inv.status) && inv.invoiceDate) {
          return new Date(inv.invoiceDate) < thirtyDaysAgo;
        }
        return false;
      });
      const overdueAmountNum = criticalInvoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
      const collectionPct = totalRevenueNum > 0 ? Math.round(((totalRevenueNum - outstandingNum) / totalRevenueNum) * 1000) / 10 : 0;

      const exportRevNum = Number(exportStats?.totalRevenue ?? exportOrders.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0));
      const pendingCustomsCount = exportOrders.filter(o =>
        o.customsStatus === 'Pending' || o.status === 'Draft' || o.status === 'Processing'
      ).length;

      return {
        totalRevenue: totalRevenueNum,
        totalRevenueStr: `₹ ${(totalRevenueNum / 10000000).toFixed(1)} Cr`,
        totalOrders: totalOrdersNum,
        salesGrowthStr,
        activeCustomers: activeCustNum,
        outstandingReceivables: outstandingNum,
        outstandingReceivablesStr: `₹ ${(outstandingNum / 10000000).toFixed(1)} Cr`,
        topState: finalStateSales.length > 0 ? finalStateSales[0].state : 'No Data',
        
        totalInventoryValue: totalStockValNum,
        totalInventoryValueStr: `₹ ${(totalStockValNum / 10000000).toFixed(1)} Cr`,
        lowStockCount,
        nearExpiryCount,
        deadStockValueStr: `₹ ${(deadStockValNum / 10000000).toFixed(2)} Cr`,

        overdueAmountStr: `₹ ${(overdueAmountNum / 10000000).toFixed(1)} Cr`,
        criticalCasesCount: criticalInvoices.length,
        collectionEfficiencyStr: `${collectionPct}%`,

        totalDispatchesMTD,
        inTransitCount,
        deliveredCount,
        delayedCount,

        totalExportOrders: exportOrders.length,
        activeExportShipments: Number(exportStats?.activeShipments ?? exportOrders.filter(o => o.status === 'Shipped' || o.status === 'In Transit').length),
        exportRevenueStr: `$ ${Math.round(exportRevNum).toLocaleString('en-IN')}`,
        pendingCustomsCount,

        stateSales: finalStateSales,
        monthlyTrend,
        productProfitability: [],
        liveStockItems: [],
        pendingPayments: [],
        dispatchItems: dispatches,
        exportOrders
      };
  }
};
