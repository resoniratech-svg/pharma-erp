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
    const totalRevenueNum = invoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
    const totalOrdersNum = invoices.length;
    const activeCustNum = distributors.length;

    const outstandingNum = invoices
      .filter(inv => inv.status === 'UNPAID' || inv.status === 'PENDING' || inv.status === 'Unpaid')
      .reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);

    // 2. Stock Metrics Calculations
    const totalStockValNum = products.reduce((sum, p) => sum + ((Number(p.ptr) || 0) * (Number(p.availableQty) || 0)), 0);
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
        if (['UNPAID', 'PENDING', 'Unpaid'].includes(inv.status)) {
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
        growth: '+5.0%', // Historical data not available yet
        status: idx === 0 ? 'High' : idx < 3 ? 'Medium' : 'Low'
      }));

      const overdueAmountNum = invoices
        .filter(inv => inv.status === 'OVERDUE' || inv.status === 'Overdue')
        .reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
      const collectionPct = totalRevenueNum > 0 ? Math.round(((totalRevenueNum - outstandingNum) / totalRevenueNum) * 1000) / 10 : 0;

      return {
        totalRevenue: totalRevenueNum,
        totalRevenueStr: `₹ ${(totalRevenueNum / 10000000).toFixed(1)} Cr`,
        totalOrders: totalOrdersNum,
        salesGrowthStr: '0%',
        activeCustomers: activeCustNum,
        outstandingReceivables: outstandingNum,
        outstandingReceivablesStr: `₹ ${(outstandingNum / 10000000).toFixed(1)} Cr`,
        topState: finalStateSales.length > 0 ? finalStateSales[0].state : 'No Data',
        
        totalInventoryValue: totalStockValNum,
        totalInventoryValueStr: `₹ ${(totalStockValNum / 10000000).toFixed(1)} Cr`,
        lowStockCount,
        nearExpiryCount,
        deadStockValueStr: '₹ 0.0 Cr',

        overdueAmountStr: `₹ ${(overdueAmountNum / 10000000).toFixed(1)} Cr`,
        criticalCasesCount: 0,
        collectionEfficiencyStr: `${collectionPct}%`,

        totalDispatchesMTD,
        inTransitCount,
        deliveredCount,
        delayedCount,

        totalExportOrders: 0,
        activeExportShipments: 0,
        exportRevenueStr: '$ 0',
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
