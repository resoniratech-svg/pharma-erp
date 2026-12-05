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

    try {
      invoices = await billingService.loadInvoices();
    } catch (e) {}

    try {
      products = await productService.loadProducts();
    } catch (e) {}

    try {
      warehouses = await warehouseService.loadWarehouses();
    } catch (e) {}

    try {
      dispatches = await transportChallanService.loadDispatches();
    } catch (e) {}

    try {
      challans = await transportChallanService.loadChallans();
    } catch (e) {}

    try {
      distributors = await distributorMasterService.fetchFromApi();
    } catch (e) {}

    // 1. Sales & Revenue Calculations
    const calcRevenue = invoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
    const invoiceCount = invoices.length;

    const totalRevenueNum = calcRevenue;
    const totalOrdersNum = invoiceCount;
    const activeCustNum = distributors.length;

    const calcOutstanding = invoices
      .filter(inv => ['UNPAID', 'PENDING', 'Unpaid', 'Overdue'].includes(inv.status))
      .reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);

    const outstandingNum = calcOutstanding;

    // 2. Stock Metrics Calculations
    const calcStockVal = products.reduce(
      (sum, p) => sum + ((Number(p.ptr) || 0) * (Number(p.availableQty) || 0)),
      0
    );
    const totalStockValNum = calcStockVal;

    const lowStockCount = products.filter(p => (Number(p.availableQty) || 0) < 20).length;
    const nearExpiryCount = products.filter(p => p.nearExpiry).length;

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
            state: dName, // Reusing 'state' key for distributor name
            revenueVal: 0,
            orders: 0,
            activeCustomers: 1, // Treat each unique distributor as 1 customer for the group
            outstandingVal: 0
          });
        }
        const record = distributorSalesMap.get(dName);
        record.revenueVal += (Number(inv.grandTotal) || 0);
        record.orders += 1;
        if (['UNPAID', 'PENDING', 'Unpaid', 'Overdue'].includes(inv.status)) {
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
        growth: s.orders > 0 ? 'Live' : '0%',
        status: idx === 0 ? 'High' : idx < 3 ? 'Medium' : 'Low'
      }));

      const criticalCasesCount = invoices.filter(inv =>
        ['UNPAID', 'PENDING', 'Unpaid', 'Overdue'].includes(inv.status)
      ).length;
      const collectionEfficiencyStr =
        totalRevenueNum > 0
          ? `${(((totalRevenueNum - outstandingNum) / totalRevenueNum) * 100).toFixed(1)}%`
          : '0%';

      return {
        totalRevenue: totalRevenueNum,
        totalRevenueStr: `₹ ${(totalRevenueNum / 10000000).toFixed(1)} Cr`,
        totalOrders: totalOrdersNum,
        salesGrowthStr: invoiceCount > 0 ? 'Live' : '0%',
        activeCustomers: activeCustNum,
        outstandingReceivables: outstandingNum,
        outstandingReceivablesStr: `₹ ${(outstandingNum / 10000000).toFixed(1)} Cr`,
        topState: finalStateSales.length > 0 ? finalStateSales[0].state : 'No Data',
        
        totalInventoryValue: totalStockValNum,
        totalInventoryValueStr: `₹ ${(totalStockValNum / 10000000).toFixed(1)} Cr`,
        lowStockCount,
        nearExpiryCount,
        deadStockValueStr: '₹ 0.0 Cr',

        overdueAmountStr: `₹ ${(outstandingNum / 10000000).toFixed(1)} Cr`,
        criticalCasesCount,
        collectionEfficiencyStr,

        totalDispatchesMTD,
        inTransitCount,
        deliveredCount,
        delayedCount,

        totalExportOrders: 0,
        activeExportShipments: 0,
        exportRevenueStr: '$ 0.0M',
        pendingCustomsCount: 0,

        stateSales: finalStateSales,
        productProfitability: [],
        liveStockItems: [],
      pendingPayments: [],
      dispatchItems: dispatches,
      exportOrders: []
    };
  }
};
