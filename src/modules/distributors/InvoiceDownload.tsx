import { useState, useEffect, useMemo, useCallback } from 'react';
import { Download, ReceiptText, Printer } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { applyInvoiceTemplate } from '../../documents/templates/InvoiceTemplate';
import { salesInvoiceService } from '../../services/salesInvoiceService';
import { billingService } from '../../services/billingService';
import { orderService } from '../../services/orderService';
import { dispatchService } from '../../services/dispatchService';
import { distributorMasterService } from '../../services/distributorMasterService';
import authService from '../../services/authService';
import { calculateOrderPricing, resolveGstInclusiveOrderTotal } from '../../utils/orderPricing';
import {
  PageHeader,
  FilterBar,
  SearchInput,
  SelectFilter,
  TableCard,
  DataTable,
  Badge,
  Drawer,
  DrawerField
} from './components/shared';
import { type Column } from './components/shared';
import { ROLE_SUPER_ADMIN } from '../../constants/roles';

type InvoiceStatus = 'Paid' | 'Unpaid' | 'Partially Paid' | 'Overdue';

interface InvoiceItem {
  id: string;
  productName: string;
  productCode: string;
  quantity: number;
  unitPrice: number;
  gstPct: number;
  lineAmount: number;
  batchNumber?: string;
  expiry?: string;
}

interface Invoice {
  id: string;
  invoiceNo: string;
  orderNo: string;
  retailer?: string;
  retailerCode?: string;
  supplierName?: string;
  distributorCode?: string;
  billingAddress: string;
  gstNumber: string;
  date: string;
  dueDate: string;
  amount: number;
  subtotal: number;
  gstAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  status: InvoiceStatus;
  items: InvoiceItem[];
  invoiceType?: 'Purchase' | 'Sales';
  dispatchNo?: string;
  transporterName?: string;
  vehicleNumber?: string;
  lrNumber?: string;
  deliveryChallan?: string;
  dispatchDate?: string;
  fromDbApi?: boolean;
  fromSalesService?: boolean;
}

const ADMIN_ROLE_SET = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'COMPANY_ADMIN',
  'Super Admin',
  'Company Admin',
  'System Administrator',
  'WAREHOUSE_MANAGER',
  'ACCOUNTANT',
]);

const LEGACY_MOCK_INVOICE_NOS = new Set([
  'PUR-INV-2023-001',
  'PUR-INV-2023-002',
  'INV-26-9912',
  'INV-26-9900',
  'INV-26-9890',
]);

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
};

const parseInvoiceTimestamp = (dateStr: string): number => {
  if (!dateStr || dateStr === '-') return 0;
  const clean = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
  if (/^\d{2}-\d{2}-\d{4}$/.test(clean)) {
    const [d, m, y] = clean.split('-');
    return new Date(`${y}-${m}-${d}`).getTime() || 0;
  }
  const t = new Date(dateStr).getTime();
  return isNaN(t) ? 0 : t;
};

const getDDMMYYYY = (dateStr: string) => {
  if (!dateStr || dateStr === '-') return '-';
  let cleanStr = dateStr;
  if (dateStr.includes('T')) {
    cleanStr = dateStr.split('T')[0];
  }
  if (cleanStr.includes('-')) {
    const parts = cleanStr.split('-');
    if (parts.length === 3) {
      if (parts[2].length === 4) { // DD-MM-YYYY
        return cleanStr;
      } else if (parts[0].length === 4) { // YYYY-MM-DD
        const d = parts[2].padStart(2, '0');
        const m = parts[1].padStart(2, '0');
        const y = parts[0];
        return `${d}-${m}-${y}`;
      }
    }
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}-${month}-${d.getFullYear()}`;
};

const calculateStatus = (paid: number, amount: number, dueDateStr: string): InvoiceStatus => {
  if (paid >= amount && amount > 0) return 'Paid';
  if (paid > 0) return 'Partially Paid';
  
  let isOverdue = false;
  if (dueDateStr && dueDateStr !== '-') {
    const parts = dueDateStr.split('-');
    let due = new Date(NaN);
    if (parts.length === 3) {
      if (parts[2].length === 4) { 
        due = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
      } else if (parts[0].length === 4) { 
        due = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      }
    }
    if (isNaN(due.getTime())) {
      due = new Date(dueDateStr);
    }
    if (!isNaN(due.getTime()) && due < new Date()) {
      isOverdue = true;
    }
  }
  return isOverdue ? 'Overdue' : 'Unpaid';
};

export default function InvoiceDownload() {
  const activeRole = localStorage.getItem('activeRole') || ROLE_SUPER_ADMIN;
  const currentUser = useMemo(() => authService.getCurrentUser(), []);
  const isAdminOrOps =
    ADMIN_ROLE_SET.has(activeRole) || ADMIN_ROLE_SET.has(String(currentUser?.role || ''));

  const [distributorMasters, setDistributorMasters] = useState<any[]>(() => distributorMasterService.getAll());

  const loggedInDistributor = useMemo(() => {
    const uCode = (currentUser?.linkedDistributorCode || currentUser?.employeeCode || '').trim().toLowerCase();
    const uEmail = (currentUser?.email || '').trim().toLowerCase();
    const uName = (currentUser?.fullName || currentUser?.name || '').trim().toLowerCase();

    const matched = distributorMasters.find(
      (d) =>
        (uCode && d.code?.toLowerCase() === uCode) ||
        (uEmail && d.emailAddress?.toLowerCase() === uEmail) ||
        (uName && d.name?.toLowerCase() === uName)
    );

    const isAmitDemo = uEmail === 'distributor@pharmaerp.com' || uName.includes('amit');
    return {
      code: matched?.code || currentUser?.linkedDistributorCode || currentUser?.employeeCode || (isAmitDemo ? 'DIST-001' : ''),
      name: matched?.name || currentUser?.fullName || currentUser?.name || (isAmitDemo ? 'Amit Kumar' : ''),
      address: matched?.address || currentUser?.address || '',
      gstin: matched?.gstin || '',
    };
  }, [currentUser, distributorMasters]);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [invoiceDateFilter, setInvoiceDateFilter] = useState('');
  const [dueDateFilter, setDueDateFilter] = useState('');
  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);
  const [activeTab, setActiveTab] = useState<'Purchase' | 'Sales'>('Purchase');

  const loadInvoices = useCallback(async () => {
    try {
      const [dbInvoices, allOrders, backendDispatches, loadedMasters] = await Promise.all([
        billingService.loadInvoices().catch(() => billingService.getInvoices()),
        orderService.loadOrders().catch(() => []),
        dispatchService.getAll().catch(() => []),
        distributorMasterService.load().catch(() => distributorMasterService.getAll()),
      ]);

      const masters = Array.isArray(loadedMasters) && loadedMasters.length > 0
        ? loadedMasters
        : distributorMasterService.getAll();
      setDistributorMasters(masters);

      const distOrders = (allOrders || []).filter((o: any) => o.isDistributorOrder !== false);
      const retailerOrdersList = (allOrders || []).filter((o: any) => o.isDistributorOrder === false);

      const distOrderByNo = new Map<string, any>();
      distOrders.forEach((o: any) => {
        if (o.orderNo) distOrderByNo.set(String(o.orderNo), o);
      });

      const retailerOrderByNo = new Map<string, any>();
      retailerOrdersList.forEach((o: any) => {
        if (o.orderNo) retailerOrderByNo.set(String(o.orderNo), o);
      });

      const dispatchByOrderNo = new Map<string, any>();
      (backendDispatches || []).forEach((d: any) => {
        if (d.orderId || d.orderNo) {
          dispatchByOrderNo.set(String(d.orderId || d.orderNo), d);
        }
      });

      // Local outbound dispatches map for sales invoices transport metadata
      let outboundDispatches: any[] = [];
      try {
        outboundDispatches = JSON.parse(localStorage.getItem('pharma_erp_outbound_dispatches') || '[]');
      } catch {
        outboundDispatches = [];
      }

      // --- 1. Purchase Invoices (Order Placement / Super Admin -> Distributor: DIST-INV-*) ---
      const mappedPurchases: Invoice[] = [];
      const seenPurchaseInvNos = new Set<string>();
      const seenPurchaseOrderNos = new Set<string>();

      (dbInvoices || []).forEach((inv: any) => {
        const invNo = inv.invoiceNo || inv.invoiceNumber;
        if (!invNo || seenPurchaseInvNos.has(invNo) || LEGACY_MOCK_INVOICE_NOS.has(invNo)) return;

        const linkedOrder = inv.orderNo ? distOrderByNo.get(String(inv.orderNo)) : undefined;
        const isDistType =
          String(inv.invoiceType || '').toUpperCase() === 'DISTRIBUTOR' ||
          Boolean(inv.stockistId && !inv.retailerId) ||
          Boolean(linkedOrder);
        if (!isDistType) return;

        const distMaster = masters.find(
          (d) =>
            (inv.distributorCode && d.code?.toLowerCase() === String(inv.distributorCode).toLowerCase()) ||
            (inv.distributorName && d.name?.toLowerCase() === String(inv.distributorName).toLowerCase()) ||
            (inv.customerName && d.name?.toLowerCase() === String(inv.customerName).toLowerCase())
        );

        const linkedDispatch = inv.orderNo ? dispatchByOrderNo.get(String(inv.orderNo)) : undefined;
        const grandTotal = Number(inv.grandTotal || inv.totalAmount || 0);
        const gstTotal = Number(inv.cgstTotal || 0) + Number(inv.sgstTotal || 0) + Number(inv.igstTotal || 0);
        const subTotal = Number(inv.subTotal || (grandTotal > 0 ? Math.round((grandTotal / 1.12) * 100) / 100 : 0));
        const rawStatusUpper = String(inv.status || '').toUpperCase();
        const isOrderPaid = String(linkedOrder?.paymentStatus || '').toUpperCase() === 'PAID';
        const isPaid = rawStatusUpper === 'PAID' || isOrderPaid;
        const isPartial = !isPaid && (rawStatusUpper === 'PARTIALLY_PAID' || rawStatusUpper === 'PARTIALLY PAID');
        const paidAmt = isPaid ? grandTotal : isPartial ? Number(linkedOrder?.paidAmount || 0) : 0;

        seenPurchaseInvNos.add(invNo);
        if (inv.orderNo) seenPurchaseOrderNos.add(String(inv.orderNo));

        mappedPurchases.push({
          id: String(inv.id),
          invoiceNo: invNo,
          orderNo: inv.orderNo || '-',
          supplierName: 'MJ Healthcare Pvt. Ltd.',
          distributorCode: inv.distributorCode || linkedOrder?.distributorCode || distMaster?.code || '',
          retailer: inv.distributorName || inv.customerName || linkedOrder?.distributorName || distMaster?.name || 'Distributor',
          billingAddress: linkedOrder?.deliveryLocation || distMaster?.address || 'Address on record',
          gstNumber: distMaster?.gstin || '27DISTGST1234Z',
          date: getDDMMYYYY(inv.date || new Date().toISOString().split('T')[0]),
          dueDate: getDDMMYYYY(inv.dueDate || inv.date || new Date().toISOString().split('T')[0]),
          amount: grandTotal,
          subtotal: subTotal,
          gstAmount: gstTotal > 0 ? gstTotal : Math.round((grandTotal - subTotal) * 100) / 100,
          paidAmount: paidAmt,
          outstandingAmount: Math.max(0, grandTotal - paidAmt),
          status: isPaid ? 'Paid' : calculateStatus(paidAmt, grandTotal, inv.dueDate || inv.date || ''),
          items: Array.isArray(inv.items)
            ? inv.items.map((it: any, idx: number) => ({
                id: String(it.id || idx),
                productName: it.productName || 'Product',
                productCode: it.productCode || '',
                batchNumber: it.batchNo || it.batchNumber || '-',
                quantity: Number(it.qty ?? it.quantity ?? 1),
                unitPrice: Number(it.ptr ?? it.unitPrice ?? 0),
                gstPct: Number(it.gstPercent ?? it.gstPct ?? 12),
                lineAmount: Number(it.total ?? it.lineAmount ?? it.amount ?? 0),
              }))
            : [],
          invoiceType: 'Purchase',
          dispatchNo: inv.dispatchNo || linkedDispatch?.dispatchNo || linkedDispatch?.dispatchId || '-',
          transporterName: inv.transportCompany || linkedDispatch?.transporter || 'Express Logistics',
          vehicleNumber: inv.vehicleNo || linkedDispatch?.vehicleNumber || '-',
          lrNumber: inv.lrNumber || linkedDispatch?.lrNumber || '-',
          fromDbApi: Boolean(inv.fromDbApi),
        });
      });

      // Include Paid Approved / Invoiced / Dispatched Order Placement orders directly if not yet in /invoices
      distOrders.forEach((order: any) => {
        const ordNo = order.orderNo;
        if (!ordNo || seenPurchaseOrderNos.has(ordNo)) return;

        const statusUpper = String(order.status || '').trim().toUpperCase();
        const isPaid = String(order.paymentStatus || '').toUpperCase() === 'PAID';
        const hasInvoiceReady =
          statusUpper.includes('INVOICE') ||
          statusUpper === 'DISPATCHED' ||
          statusUpper === 'DELIVERED' ||
          statusUpper === 'FULFILLED' ||
          (statusUpper === 'APPROVED' && isPaid);
        if (!hasInvoiceReady) return;

        seenPurchaseOrderNos.add(ordNo);
        const seq = String(ordNo).replace(/[^0-9]/g, '').slice(-6) || String(order.id).padStart(4, '0');
        const invNo = `DIST-INV-${new Date().getFullYear()}-${seq}`;
        if (seenPurchaseInvNos.has(invNo)) return;
        seenPurchaseInvNos.add(invNo);

        const pricing = calculateOrderPricing(order.items || []);
        const grandTotal = resolveGstInclusiveOrderTotal(order.items || [], order.totalAmount);
        const subTotal = pricing.grossAmount > 0 ? pricing.afterDiscount : Math.round((grandTotal / 1.12) * 100) / 100;
        const gstAmt = pricing.grossAmount > 0 ? pricing.gstAmount : Math.round((grandTotal - subTotal) * 100) / 100;
        const paidAmt = isPaid ? grandTotal : Number(order.paidAmount || 0);
        const isPartial = !isPaid && paidAmt > 0;

        const distMaster = masters.find(
          (d) =>
            (order.distributorCode && d.code?.toLowerCase() === String(order.distributorCode).toLowerCase()) ||
            (order.distributorName && d.name?.toLowerCase() === String(order.distributorName).toLowerCase())
        );
        const linkedDispatch = dispatchByOrderNo.get(ordNo);
        const invDateRaw = order.date || new Date().toISOString().split('T')[0];
        const invDateTs = parseInvoiceTimestamp(invDateRaw) || Date.now();
        const dueDateRaw = new Date(invDateTs + 15 * 86400000).toISOString().split('T')[0];

        mappedPurchases.push({
          id: String(order.id),
          invoiceNo: invNo,
          orderNo: ordNo,
          supplierName: 'MJ Healthcare Pvt. Ltd.',
          distributorCode: order.distributorCode || distMaster?.code || '',
          retailer: order.distributorName || distMaster?.name || 'Distributor',
          billingAddress: order.deliveryLocation || distMaster?.address || 'Address on record',
          gstNumber: distMaster?.gstin || '27DISTGST1234Z',
          date: getDDMMYYYY(invDateRaw),
          dueDate: getDDMMYYYY(dueDateRaw),
          amount: grandTotal,
          subtotal: subTotal,
          gstAmount: gstAmt,
          paidAmount: paidAmt,
          outstandingAmount: Math.max(0, grandTotal - paidAmt),
          status: isPaid ? 'Paid' : isPartial ? 'Partially Paid' : 'Unpaid',
          items: Array.isArray(order.items)
            ? order.items.map((it: any, idx: number) => ({
                id: String(it.id || idx),
                productName: it.productName || 'Product',
                productCode: it.productCode || '',
                quantity: Number(it.quantity || 1),
                unitPrice: Number(it.ptr ?? it.rate ?? 0),
                gstPct: 12,
                lineAmount: Number(it.amount || 0),
              }))
            : [],
          invoiceType: 'Purchase',
          dispatchNo: linkedDispatch?.dispatchNo || linkedDispatch?.dispatchId || `DSP-DIST-${seq}`,
          transporterName: linkedDispatch?.transporter || 'Express Logistics',
          vehicleNumber: linkedDispatch?.vehicleNumber || '-',
          lrNumber: linkedDispatch?.lrNumber || '-',
        });
      });

      // Retain any real custom local purchase invoices (excluding hardcoded seed dummy rows)
      try {
        const saved = localStorage.getItem('pharma_erp_invoices');
        const parsed: Invoice[] = saved ? JSON.parse(saved) : [];
        parsed.forEach((inv) => {
          if (inv.invoiceType !== 'Purchase' || LEGACY_MOCK_INVOICE_NOS.has(inv.invoiceNo)) return;
          if (seenPurchaseInvNos.has(inv.invoiceNo)) return;
          seenPurchaseInvNos.add(inv.invoiceNo);
          const amt = inv.amount || 0;
          const paid = inv.paidAmount || 0;
          mappedPurchases.push({
            ...inv,
            invoiceType: 'Purchase',
            date: getDDMMYYYY(inv.date),
            dueDate: getDDMMYYYY(inv.dueDate),
            status: calculateStatus(paid, amt, inv.dueDate),
            outstandingAmount: inv.outstandingAmount ?? Math.max(0, amt - paid),
          });
        });
      } catch {
        // ignore invalid local storage
      }

      // --- 2. Sales Invoices (Distributor -> Retailer: SAL-INV-* & live RETAILER invoices) ---
      const mappedSales: Invoice[] = [];
      const seenSalesInvNos = new Set<string>();
      const seenSalesOrderNos = new Set<string>();

      const rawSalesInvoices = salesInvoiceService.getAll();
      rawSalesInvoices.forEach((inv) => {
        if (!inv.invoiceNo || LEGACY_MOCK_INVOICE_NOS.has(inv.invoiceNo)) return;
        seenSalesInvNos.add(inv.invoiceNo);
        if (inv.orderNo) seenSalesOrderNos.add(String(inv.orderNo));

        const amt = inv.grandTotal || 0;
        const paid = inv.paymentStatus === 'Paid' ? amt : 0;
        const outst = Math.max(0, amt - paid);

        const mappedItems: InvoiceItem[] = (inv.items || []).map((it: any) => ({
          id: it.id,
          productName: it.productName,
          productCode: it.productCode,
          quantity: it.qty ?? it.quantity ?? 0,
          unitPrice: it.ptr ?? it.rate ?? it.unitPrice ?? 0,
          gstPct: it.gst ?? it.gstPct ?? 12,
          lineAmount: it.amount ?? it.lineAmount ?? 0,
          batchNumber: it.batchNumber,
          expiry: it.expiry,
        }));

        const dispatch = outboundDispatches.find(
          (d: any) => d.dispatchNo === inv.dispatchNo || (inv.orderNo && d.orderNo === inv.orderNo)
        );

        mappedSales.push({
          id: inv.id,
          invoiceNo: inv.invoiceNo,
          orderNo: inv.orderNo,
          retailer: inv.retailerName || (inv as any).retailer,
          retailerCode: inv.retailerCode || '',
          supplierName: inv.distributorName || '',
          distributorCode: inv.distributorCode,
          billingAddress: inv.billingAddress,
          gstNumber: 'N/A',
          date: getDDMMYYYY(inv.date),
          dueDate: getDDMMYYYY(inv.dueDate || inv.date),
          amount: amt,
          subtotal: inv.taxableAmount,
          gstAmount: inv.totalGst,
          paidAmount: paid,
          outstandingAmount: outst,
          status: inv.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid',
          items: mappedItems,
          invoiceType: 'Sales',
          dispatchNo: inv.dispatchNo,
          transporterName: dispatch?.transporterName || dispatch?.transporter || inv.transportCompany,
          vehicleNumber: dispatch?.vehicleNumber || dispatch?.vehicleNo || inv.vehicleNo,
          lrNumber: dispatch?.lrNumber || dispatch?.lrNo || inv.lrNumber,
          deliveryChallan: dispatch?.deliveryChallan || dispatch?.challanNo,
          dispatchDate: dispatch?.dispatchDate ? getDDMMYYYY(dispatch.dispatchDate) : undefined,
          fromSalesService: true,
        });
      });

      // Merge live backend RETAILER invoices not present in salesInvoiceService
      (dbInvoices || []).forEach((inv: any) => {
        const invNo = inv.invoiceNo || inv.invoiceNumber;
        if (!invNo || seenSalesInvNos.has(invNo) || LEGACY_MOCK_INVOICE_NOS.has(invNo)) return;
        const invTypeUpper = String(inv.invoiceType || '').toUpperCase();
        if (invTypeUpper === 'DISTRIBUTOR' || (inv.stockistId && !inv.retailerId)) return;
        if (inv.orderNo && distOrderByNo.has(String(inv.orderNo))) return;

        const linkedOrder = inv.orderNo ? retailerOrderByNo.get(String(inv.orderNo)) : undefined;
        seenSalesInvNos.add(invNo);
        if (inv.orderNo) seenSalesOrderNos.add(String(inv.orderNo));

        const grandTotal = Number(inv.grandTotal || inv.totalAmount || 0);
        const gstTotal = Number(inv.cgstTotal || 0) + Number(inv.sgstTotal || 0) + Number(inv.igstTotal || 0);
        const subTotal = Number(inv.subTotal || (grandTotal > 0 ? Math.round((grandTotal / 1.12) * 100) / 100 : 0));
        const isOrderPaid = String(linkedOrder?.paymentStatus || '').toUpperCase() === 'PAID';
        const isPaid = String(inv.status || '').toUpperCase() === 'PAID' || isOrderPaid;
        const paidAmt = isPaid ? grandTotal : 0;

        mappedSales.push({
          id: String(inv.id),
          invoiceNo: invNo,
          orderNo: inv.orderNo || '-',
          retailer: inv.customerName || linkedOrder?.retailerName || 'Retailer',
          retailerCode: inv.retailerCode || linkedOrder?.retailerCode || '',
          supplierName: inv.distributorName || linkedOrder?.distributorName || '',
          distributorCode: inv.distributorCode || linkedOrder?.distributorCode || '',
          billingAddress: linkedOrder?.deliveryLocation || 'Retailer Address',
          gstNumber: 'N/A',
          date: getDDMMYYYY(inv.date || new Date().toISOString().split('T')[0]),
          dueDate: getDDMMYYYY(inv.dueDate || inv.date || new Date().toISOString().split('T')[0]),
          amount: grandTotal,
          subtotal: subTotal,
          gstAmount: gstTotal > 0 ? gstTotal : Math.round((grandTotal - subTotal) * 100) / 100,
          paidAmount: paidAmt,
          outstandingAmount: Math.max(0, grandTotal - paidAmt),
          status: isPaid ? 'Paid' : 'Unpaid',
          items: Array.isArray(inv.items)
            ? inv.items.map((it: any, idx: number) => ({
                id: String(it.id || idx),
                productName: it.productName || 'Product',
                productCode: it.productCode || '',
                quantity: Number(it.qty ?? it.quantity ?? 1),
                unitPrice: Number(it.ptr ?? it.unitPrice ?? 0),
                gstPct: Number(it.gstPercent ?? it.gstPct ?? 12),
                lineAmount: Number(it.total ?? it.lineAmount ?? it.amount ?? 0),
                batchNumber: it.batchNo || it.batchNumber || '-',
              }))
            : [],
          invoiceType: 'Sales',
          dispatchNo: inv.dispatchNo || '-',
          transporterName: inv.transportCompany,
          vehicleNumber: inv.vehicleNo,
          lrNumber: inv.lrNumber,
          fromDbApi: Boolean(inv.fromDbApi),
        });
      });

      const allCombined = [...mappedPurchases, ...mappedSales].sort(
        (a, b) => parseInvoiceTimestamp(b.date) - parseInvoiceTimestamp(a.date)
      );
      setInvoices(allCombined);
    } catch (e) {
      console.error('Failed to load distributor invoices:', e);
    }
  }, []);

  useEffect(() => {
    loadInvoices();

    const handleStorageChange = (e: StorageEvent) => {
      if (
        e.key === 'pharma_erp_sales_invoices' ||
        e.key === 'pharma_erp_outbound_dispatches' ||
        e.key === 'billing_gst_invoices'
      ) {
        loadInvoices();
      }
    };

    const onSync = () => {
      loadInvoices();
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('invoicesUpdated', onSync);
    window.addEventListener('retailerOrdersUpdated', onSync);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('invoicesUpdated', onSync);
      window.removeEventListener('retailerOrdersUpdated', onSync);
    };
  }, [loadInvoices]);

  const filteredData = useMemo(() => {
    const myCode = loggedInDistributor.code.trim().toLowerCase();
    const myName = loggedInDistributor.name.trim().toLowerCase();

    return invoices.filter((item) => {
      if (!isAdminOrOps) {
        const invCode = String(item.distributorCode || '').trim().toLowerCase();
        const invBuyerOrSeller =
          item.invoiceType === 'Purchase'
            ? String(item.retailer || '').trim().toLowerCase()
            : String(item.supplierName || '').trim().toLowerCase();
        const matchesMe =
          (myCode && invCode === myCode) ||
          (myName && invBuyerOrSeller === myName) ||
          Boolean(item.fromDbApi);
        if (!matchesMe) return false;
      }

      if (item.invoiceType !== activeTab) return false;

      const q = search.toLowerCase();
      let matchSearch = false;
      if (activeTab === 'Purchase') {
        matchSearch =
          item.invoiceNo.toLowerCase().includes(q) ||
          (item.orderNo || '').toLowerCase().includes(q) ||
          (item.supplierName || '').toLowerCase().includes(q) ||
          (item.retailer || '').toLowerCase().includes(q);
      } else {
        matchSearch =
          item.invoiceNo.toLowerCase().includes(q) ||
          (item.orderNo || '').toLowerCase().includes(q) ||
          (item.retailer || '').toLowerCase().includes(q);
      }

      const matchStatus = statusFilter ? item.status === statusFilter : true;
      const matchInvDate = invoiceDateFilter ? item.date === getDDMMYYYY(invoiceDateFilter) : true;
      const matchDueDate = dueDateFilter ? item.dueDate === getDDMMYYYY(dueDateFilter) : true;

      return matchSearch && matchStatus && matchInvDate && matchDueDate;
    });
  }, [invoices, search, statusFilter, invoiceDateFilter, dueDateFilter, activeTab, isAdminOrOps, loggedInDistributor]);

  const generatePDF = (invoice: Invoice | null, isDownload: boolean = true) => {
    if (!invoice) return;
    if (invoice.invoiceType === 'Sales' && invoice.fromSalesService) {
      if (isDownload) {
        salesInvoiceService.downloadInvoice(invoice.invoiceNo, 'Distributor');
      } else {
        salesInvoiceService.printInvoice(invoice.invoiceNo, 'Distributor');
      }
      return;
    }

    const doc = new jsPDF();
    const isPurchase = invoice.invoiceType === 'Purchase';
    applyInvoiceTemplate(
      doc,
      {
        invoiceNo: invoice.invoiceNo,
        orderNo: invoice.orderNo,
        dispatchNo: invoice.dispatchNo || '-',
        date: invoice.date,
        dueDate: invoice.dueDate,
        customerName: isPurchase ? (invoice.retailer || 'Distributor') : (invoice.retailer || 'Retailer'),
        customerAddress: invoice.billingAddress,
        billingAddress: invoice.billingAddress,
        gstin: invoice.gstNumber,
        distributorName: isPurchase ? invoice.retailer : invoice.supplierName,
        distributorCode: invoice.distributorCode,
        retailerName: isPurchase ? undefined : invoice.retailer,
        retailerCode: isPurchase ? undefined : invoice.retailerCode,
        transportMode: invoice.transporterName ? 'Road' : undefined,
        transportCompany: invoice.transporterName || 'Express Logistics',
        vehicleNo: invoice.vehicleNumber || '-',
        lrNumber: invoice.lrNumber || '-',
        subtotal: invoice.subtotal,
        gstAmount: invoice.gstAmount,
        cgstTotal: invoice.gstAmount / 2,
        sgstTotal: invoice.gstAmount / 2,
        igstTotal: 0,
        netAmount: invoice.amount,
        grandTotal: invoice.amount,
        items: (invoice.items || []).map((it) => ({
          description: it.productName,
          productName: it.productName,
          productCode: it.productCode,
          batchNumber: it.batchNumber || '-',
          expiry: it.expiry || '-',
          quantity: it.quantity,
          rate: it.unitPrice,
          gstPct: it.gstPct || 12,
          amount: it.lineAmount || it.quantity * it.unitPrice * 1.12,
        })),
      },
      isPurchase ? ROLE_SUPER_ADMIN : 'ROLE_DISTRIBUTOR'
    );

    if (isDownload) {
      doc.save(`${invoice.invoiceNo}.pdf`);
    } else {
      doc.autoPrint();
      window.open(doc.output('bloburl'), '_blank');
    }
  };

  const purchaseColumns: Column<Invoice>[] = [
    { key: 'invoiceNo', label: 'INVOICE NO', render: (row) => <span className="font-semibold text-slate-900">{row.invoiceNo}</span> },
    { key: 'orderNo', label: 'ORDER NO', render: (row) => <span className="text-slate-600">{row.orderNo || '-'}</span> },
    { key: 'supplierName', label: 'SUPPLIER', render: (row) => <span className="text-slate-700">{row.supplierName || 'MJ Healthcare Pvt. Ltd.'}</span> },
    { key: 'date', label: 'INVOICE DATE', render: (row) => <span className="text-slate-600">{row.date}</span> },
    { key: 'dueDate', label: 'DUE DATE', render: (row) => <span className={row.status === 'Overdue' ? 'text-rose-600 font-semibold' : 'text-slate-600'}>{row.dueDate}</span> },
    { key: 'amount', label: 'INVOICE AMOUNT', render: (row) => <span className="font-bold text-slate-800">{formatCurrency(row.amount)}</span> },
    { key: 'status', label: 'PAYMENT STATUS', render: (row) => <Badge variant={row.status === 'Paid' ? 'success' : row.status === 'Partially Paid' ? 'info' : row.status === 'Unpaid' ? 'warning' : 'danger'}>{row.status}</Badge> },
    {
      key: 'actions',
      label: 'ACTIONS',
      render: (row) => (
        <div className="flex items-center gap-3" onClick={e => e.stopPropagation()}>
          <button onClick={() => setViewInvoice(row)} className="text-slate-500 hover:text-slate-800" title="View Details"><ReceiptText className="w-4 h-4" /></button>
          <button onClick={() => generatePDF(row, true)} className="text-slate-500 hover:text-[#163c78]" title="Download Invoice PDF"><Download className="w-4 h-4" /></button>
          <button onClick={() => generatePDF(row, false)} className="text-slate-500 hover:text-slate-800" title="Print Invoice PDF"><Printer className="w-4 h-4" /></button>
        </div>
      )
    }
  ];

  const salesColumns: Column<Invoice>[] = [
    { key: 'invoiceNo', label: 'INVOICE NO', render: (row) => <span className="font-semibold text-slate-900">{row.invoiceNo}</span> },
    { key: 'orderNo', label: 'ORDER NO', render: (row) => <span className="text-slate-600">{(row as any).orderNo}</span> },
    { key: 'retailer', label: 'RETAILER', render: (row) => <span className="text-slate-700">{(row as any).retailer || 'N/A'}</span> },
    { key: 'date', label: 'INVOICE DATE', render: (row) => <span className="text-slate-600">{row.date}</span> },
    { key: 'dueDate', label: 'DUE DATE', render: (row) => <span className={row.status === 'Overdue' ? 'text-rose-600 font-semibold' : 'text-slate-600'}>{row.dueDate}</span> },
    { key: 'amount', label: 'INVOICE AMOUNT', render: (row) => <span className="font-bold text-slate-800">{formatCurrency(row.amount)}</span> },
    { key: 'status', label: 'PAYMENT STATUS', render: (row) => <Badge variant={row.status === 'Paid' ? 'success' : row.status === 'Partially Paid' ? 'info' : row.status === 'Unpaid' ? 'warning' : 'danger'}>{row.status}</Badge> },
    {
      key: 'actions',
      label: 'ACTIONS',
      render: (row) => (
        <div className="flex items-center gap-3" onClick={e => e.stopPropagation()}>
          <button onClick={() => setViewInvoice(row)} className="text-slate-500 hover:text-slate-800" title="View Details"><ReceiptText className="w-4 h-4" /></button>
          <button onClick={() => generatePDF(row, true)} className="text-slate-500 hover:text-[#163c78]" title="Download Statement PDF"><Download className="w-4 h-4" /></button>
          <button onClick={() => generatePDF(row, false)} className="text-slate-500 hover:text-slate-800" title="Print Statement PDF"><Printer className="w-4 h-4" /></button>
        </div>
      )
    }
  ];

  return (
    <div className="p-1 text-slate-700">
      <PageHeader
        title="Invoice Download"
        subtitle="View and download distributor purchase and sales invoices."
        actions={<></>}
      />

      <div className="flex border-b border-slate-200 mb-6">
        <button
          className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'Purchase'
              ? 'border-[#163c78] text-[#163c78]'
              : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
          }`}
          onClick={() => setActiveTab('Purchase')}
        >
          Purchase Invoices
        </button>
        <button
          className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'Sales'
              ? 'border-[#163c78] text-[#163c78]'
              : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
          }`}
          onClick={() => setActiveTab('Sales')}
        >
          Sales Invoices
        </button>
      </div>

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder={activeTab === 'Purchase' ? 'Search invoice, order no or supplier...' : 'Search invoice, order or retailer...'} />
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'All Status', value: '' },
            { label: 'Paid', value: 'Paid' },
            { label: 'Partially Paid', value: 'Partially Paid' },
            { label: 'Unpaid', value: 'Unpaid' },
            { label: 'Overdue', value: 'Overdue' },
          ]}
          placeholder="Filters"
        />
        <input 
          type="date" 
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-violet-500"
          value={invoiceDateFilter}
          onChange={(e) => setInvoiceDateFilter(e.target.value)}
          title="Invoice Date"
        />
        <input 
          type="date" 
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-violet-500"
          value={dueDateFilter}
          onChange={(e) => setDueDateFilter(e.target.value)}
          title="Due Date"
        />
      </FilterBar>

      <TableCard>
        <DataTable columns={activeTab === 'Purchase' ? purchaseColumns : salesColumns} data={filteredData} />
      </TableCard>

      <Drawer open={!!viewInvoice} onClose={() => setViewInvoice(null)} title={viewInvoice?.invoiceType === 'Purchase' ? 'Purchase Invoice Details' : 'Sales Invoice Details'}>
        {viewInvoice && (
          <div className="space-y-6 text-sm">
            
            {/* Invoice Information */}
            <div>
              <h3 className="font-semibold text-slate-900 border-b pb-2 mb-3">Invoice Information</h3>
              <div className="grid grid-cols-2 gap-4">
                <DrawerField label="Invoice Number" value={viewInvoice.invoiceNo} />
                {viewInvoice.orderNo && viewInvoice.orderNo !== '-' && (
                  <DrawerField label="Order Number" value={viewInvoice.orderNo} />
                )}
                <DrawerField label="Invoice Date" value={viewInvoice.date} />
                <DrawerField label="Due Date" value={viewInvoice.dueDate} />
                <DrawerField label="Payment Status" value={viewInvoice.status} />
                <DrawerField 
                  label="Price Basis" 
                  value={viewInvoice.invoiceType === 'Purchase' ? 'PTS (Price to Stockist)' : 'PTR (Price to Retailer)'} 
                />
              </div>
            </div>

            {/* Entity Information */}
            <div>
              <h3 className="font-semibold text-slate-900 border-b pb-2 mb-3">
                {viewInvoice.invoiceType === 'Purchase' ? 'Supplier Information' : 'Retailer Information'}
              </h3>
              <div className="grid grid-cols-2 gap-4">
                {viewInvoice.invoiceType === 'Purchase' ? (
                  <>
                    <DrawerField label="Supplier Name" value={viewInvoice.supplierName || 'N/A'} />
                    <DrawerField label="GST Number" value={viewInvoice.gstNumber || 'N/A'} />
                    <div className="col-span-2">
                      <DrawerField label="Billing Address" value={viewInvoice.billingAddress || 'N/A'} />
                    </div>
                  </>
                ) : (
                  <>
                    <DrawerField label="Retailer Name" value={viewInvoice.retailer || 'N/A'} />
                    <DrawerField label="Retailer Code" value={viewInvoice.retailerCode || 'N/A'} />
                    <DrawerField label="GST Number" value={viewInvoice.gstNumber || 'N/A'} />
                    <div className="col-span-2">
                      <DrawerField label="Billing Address" value={viewInvoice.billingAddress || 'N/A'} />
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Dispatch Information */}
            {viewInvoice.dispatchNo && viewInvoice.dispatchNo !== '-' && (
              <div>
                <h3 className="font-semibold text-slate-900 border-b pb-2 mb-3">Dispatch Information</h3>
                <div className="grid grid-cols-2 gap-4">
                  <DrawerField label="Dispatch Number" value={viewInvoice.dispatchNo} />
                  <DrawerField label="Delivery Challan" value={viewInvoice.deliveryChallan || 'N/A'} />
                  <DrawerField label="Dispatch Date" value={viewInvoice.dispatchDate || 'N/A'} />
                  <DrawerField label="Transporter Name" value={viewInvoice.transporterName || 'N/A'} />
                  <DrawerField label="Vehicle Number" value={viewInvoice.vehicleNumber || 'N/A'} />
                  <DrawerField label="LR Number" value={viewInvoice.lrNumber || 'N/A'} />
                </div>
              </div>
            )}

            {/* Amount Summary */}
            <div>
              <h3 className="font-semibold text-slate-900 border-b pb-2 mb-3">Amount Summary</h3>
              <div className="bg-slate-50 p-4 border rounded-xl space-y-2">
                <div className="flex justify-between"><span>Subtotal:</span><span>{formatCurrency(viewInvoice.subtotal)}</span></div>
                <div className="flex justify-between"><span>GST Amount:</span><span>{formatCurrency(viewInvoice.gstAmount)}</span></div>
                <div className="flex justify-between font-bold border-y py-2 text-slate-900"><span>Invoice Amount:</span><span>{formatCurrency(viewInvoice.amount)}</span></div>
                <div className="flex justify-between"><span>Paid Amount:</span><span className="text-emerald-600">{formatCurrency(viewInvoice.paidAmount)}</span></div>
                <div className="flex justify-between font-semibold"><span>Outstanding Amount:</span><span className="text-rose-600">{formatCurrency(viewInvoice.outstandingAmount)}</span></div>
              </div>
            </div>

            {/* Products Table */}
            <div>
              <h3 className="font-semibold text-slate-900 border-b pb-2 mb-3">Products</h3>
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="p-2 font-medium">Product</th>
                      <th className="p-2 font-medium">Code</th>
                      {viewInvoice.invoiceType === 'Sales' && (
                        <>
                          <th className="p-2 font-medium">Batch</th>
                          <th className="p-2 font-medium">Expiry</th>
                        </>
                      )}
                      <th className="p-2 font-medium text-right">Qty</th>
                      <th className="p-2 font-medium text-right">
                        {viewInvoice.invoiceType === 'Purchase' ? 'PTS' : 'PTR'}
                      </th>
                      <th className="p-2 font-medium text-right">GST %</th>
                      <th className="p-2 font-medium text-right">Line Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {viewInvoice.items && viewInvoice.items.length > 0 ? (
                      viewInvoice.items.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="p-2">{item.productName}</td>
                          <td className="p-2">{item.productCode}</td>
                          {viewInvoice.invoiceType === 'Sales' && (
                            <>
                              <td className="p-2">{item.batchNumber || '-'}</td>
                              <td className="p-2">{item.expiry || '-'}</td>
                            </>
                          )}
                          <td className="p-2 text-right">{item.quantity}</td>
                          <td className="p-2 text-right">{formatCurrency(item.unitPrice)}</td>
                          <td className="p-2 text-right">{item.gstPct}%</td>
                          <td className="p-2 text-right font-medium">{formatCurrency(item.lineAmount)}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={viewInvoice.invoiceType === 'Sales' ? 8 : 6} className="p-4 text-center text-slate-500">No products found.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        )}
      </Drawer>
    </div>
  );
}