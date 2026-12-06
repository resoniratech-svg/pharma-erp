import { useState, useRef, useEffect, useMemo } from 'react';
import { Download, Filter, ReceiptText, ChevronDown, Printer, CreditCard } from 'lucide-react';
import RetailerPaymentModal, { type PaymentTarget } from './components/RetailerPaymentModal';
import { calculateOrderPricing, resolveGstInclusiveOrderTotal } from '../../utils/orderPricing';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { applyInvoiceTemplate } from '../../documents/templates/InvoiceTemplate';
import {
  PageHeader,
  FilterBar,
  SearchInput,
  SelectFilter,
  ActionButton,
  TableCard,
  DataTable,
  Badge,
  Drawer,
  DrawerField
} from './components/shared';
import { type Column, type BadgeVariant } from './components/shared';

import authService from '../../services/authService';
import { retailerMasterService } from '../../services/retailerMasterService';
import { salesInvoiceService } from '../../services/salesInvoiceService';
import { billingService } from '../../services/billingService';
import { retailerOrderService } from '../../services/retailerOrderService';

type InvoiceStatus = 'Paid' | 'Unpaid' | 'Partially Paid' | 'Overdue';

interface InvoiceItem {
  id: string;
  productName: string;
  productCode: string;
  batchNumber?: string;
  expiryDate?: string;
  quantity: number;
  freeQuantity?: number;
  unitPrice: number; // PTR
  gstPct: number;
  discount?: number;
  schemeBenefit?: number;
  lineAmount: number;
}

interface Invoice {
  id: string;
  invoiceNo: string;
  orderNo: string;
  dispatchNo?: string;
  
  distributorName?: string;
  distributorGst?: string;
  
  retailer: string;
  retailerId?: string;
  retailerCode: string;
  gstNumber: string; // Retailer GST
  billingAddress: string;
  shippingAddress?: string;
  
  date: string;
  dueDate: string;
  paymentTerms?: string;
  
  grossAmount?: number;
  discountAmount?: number;
  schemeDiscountAmount?: number;
  taxableAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  roundOff?: number;
  
  amount: number; // Net amount
  subtotal: number;
  gstAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  
  status: InvoiceStatus;
  items: InvoiceItem[];
  transportMode?: string;
  transportCompany?: string;
  vehicleNo?: string;
  lrNumber?: string;
  packages?: number;
  fromDbApi?: boolean;
  isMyApiOrder?: boolean;
}

const formatCurrency = (amount: number | undefined) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount || 0);
};

export default function Invoices() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [distributorFilter, setDistributorFilter] = useState('');
  const [viewInvoice, setViewInvoice] = useState<any | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<PaymentTarget | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  
  const [userRetailerContext, setUserRetailerContext] = useState<any>(null);

  const isDistributorInvoiceRecord = (inv: any) => {
    const invType = String(inv?.invoiceType || inv?.jsonPayload?.invoiceType || '').toUpperCase();
    const invNo = String(inv?.invoiceNo || inv?.invoiceNumber || '').toUpperCase();
    const ordNo = String(inv?.orderNo || '').toUpperCase();
    const hasRetailer = Boolean(inv?.retailerId || inv?.retailerCode);
    if (invType === 'DISTRIBUTOR') return true;
    if (invNo.startsWith('DIST-INV-')) return true;
    if (ordNo.startsWith('ORD-') && !hasRetailer) return true;
    if (inv?.stockistId && !hasRetailer) return true;
    return false;
  };

  // Context Initialization
  useEffect(() => {
    let active = true;
    const initContext = async () => {
      try {
        const refreshed = await authService.refreshCurrentUser().catch(() => null);
        const user = refreshed || authService.getCurrentUser();
        if (!user || !active) return;
        const userEmail = String(user.email || '').trim().toLowerCase();
        const userName = String(user.fullName || (user as any).name || '').trim().toLowerCase();
        const userCode = String(user.employeeCode || (user as any).linkedRetailerCode || '').trim().toLowerCase();
        const isDemoArun = userEmail === 'retailer@pharmaerp.com' || userName.includes('arun') || userCode === 'ret-001';

        if (isDemoArun) {
          setUserRetailerContext({
            id: '25',
            code: 'RET-001',
            name: 'Arun Patel',
            emailAddress: 'retailer@pharmaerp.com'
          });
          return;
        }

        const retailers = await retailerMasterService.fetchFromApi().catch(() =>
          retailerMasterService.getAll ? retailerMasterService.getAll() : []
        );
        if (!active) return;

        const userId = String(user.id || '').trim().toLowerCase();
        const username = String((user as any).username || '').trim().toLowerCase();

        let matchedRetailer = null;
        matchedRetailer = retailers.find((r: any) => String(r.id || '').trim().toLowerCase() === userId);
        if (!matchedRetailer && userCode) matchedRetailer = retailers.find((r: any) => String(r.code || '').trim().toLowerCase() === userCode);
        if (!matchedRetailer && userEmail) matchedRetailer = retailers.find((r: any) => String(r.emailAddress || r.email || '').trim().toLowerCase() === userEmail);
        if (!matchedRetailer && username) matchedRetailer = retailers.find((r: any) => String(r.username || '').trim().toLowerCase() === username);
        if (!matchedRetailer && userName) matchedRetailer = retailers.find((r: any) => String(r.name || r.retailerName || '').trim().toLowerCase() === userName);

        setUserRetailerContext(matchedRetailer || { id: user.id, code: user.employeeCode || (user as any).linkedRetailerCode, name: user.fullName });
      } catch (e) {
        console.error("Context error:", e);
      }
    };
    initContext();
    return () => { active = false; };
  }, []);

  // Load invoices from Database API, billingService, salesInvoiceService and Auto-Sync
  useEffect(() => {
    const fetchInvoices = async () => {
      try {
        const user = authService.getCurrentUser();
        const userEmail = String(user?.email || '').trim().toLowerCase();
        const userName = String(user?.fullName || (user as any)?.name || '').trim().toLowerCase();
        const isDemoArun = userEmail === 'retailer@pharmaerp.com' || userName.includes('arun');

        // 1. Fetch live orders from database API
        let apiOrders: any[] = [];
        try {
          apiOrders = await retailerOrderService.getRetailerOrders();
        } catch (e) {
          console.warn("Could not load API orders for invoices:", e);
        }

        // 2. Fetch live invoices from database API via billingService
        let dbInvoices: any[] = [];
        try {
          dbInvoices = await billingService.loadInvoices();
        } catch (e) {
          console.warn("Could not load DB invoices:", e);
        }

        // 3. Local invoices from salesInvoiceService and billingService
        const localSalesInvoices = salesInvoiceService.getAll();

        const combined: Invoice[] = [];
        const seenInvoiceNos = new Set<string>();
        const seenOrderNos = new Set<string>();
        const apiOrderMap = new Map<string, any>();
        apiOrders.forEach(o => {
          if (o?.orderNumber) apiOrderMap.set(String(o.orderNumber), o);
        });

        // Priority 1: Map live DB invoices from billingService (/api/invoices), excluding distributor purchase invoices
        dbInvoices.forEach(inv => {
          if (isDistributorInvoiceRecord(inv)) return;
          const invNo = inv.invoiceNo || inv.invoiceNumber;
          if (!invNo || seenInvoiceNos.has(invNo)) return;

          const matchedOrder = inv.orderNo ? apiOrderMap.get(String(inv.orderNo)) : undefined;
          const isOrderPaid = String(matchedOrder?.paymentStatus || '').toUpperCase() === 'PAID';
          const isForArun = isDemoArun || inv.customerId === 'RET-001' || inv.customerId === '25' ||
                            inv.retailerCode === 'RET-001' ||
                            (inv.customerName && inv.customerName.toLowerCase().includes('arun'));

          seenInvoiceNos.add(invNo);
          if (inv.orderNo) seenOrderNos.add(String(inv.orderNo));

          const invGrandTotal = Number(inv.grandTotal || inv.totalAmount || 0);
          const invStatusUpper = String(inv.status || '').toUpperCase();
          const isPaid = invStatusUpper === 'PAID' || isOrderPaid;
          const isPartial = !isPaid && (invStatusUpper === 'PARTIALLY_PAID' || invStatusUpper === 'PARTIALLY PAID');
          const paidAmt = isPaid ? invGrandTotal : isPartial ? Number(matchedOrder?.paidAmount || 0) : 0;

          combined.push({
            id: String(inv.id),
            invoiceNo: invNo,
            orderNo: inv.orderNo || `RET-ORD-${invNo.replace(/[^0-9]/g, '').slice(-6)}`,
            dispatchNo: inv.dispatchNo,
            distributorName: inv.distributorName || matchedOrder?.stockist?.name || 'Metro Pharma Distributors',
            retailer: isForArun ? 'Arun Patel' : (inv.customerName || matchedOrder?.retailer?.name || 'Retailer'),
            retailerCode: inv.retailerCode || (isForArun ? 'RET-001' : (matchedOrder?.retailer?.code || inv.customerId || '')),
            retailerId: String(inv.retailerId || matchedOrder?.retailerId || (isForArun ? '25' : inv.customerId || '')),
            gstNumber: matchedOrder?.retailer?.gstNumber || '29ABCDE1234F1Z5',
            billingAddress: matchedOrder?.retailer?.address || '123 Health Ave, Bangalore, 560001',
            date: inv.date || new Date().toISOString().split('T')[0],
            dueDate: inv.dueDate || new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0],
            roundOff: Number(inv.roundOff || 0),
            amount: invGrandTotal,
            subtotal: Number(inv.subTotal || 0),
            gstAmount: Number(inv.cgstTotal || 0) + Number(inv.sgstTotal || 0) + Number(inv.igstTotal || 0),
            paidAmount: paidAmt,
            outstandingAmount: Math.max(0, invGrandTotal - paidAmt),
            status: isPaid ? 'Paid' : isPartial ? 'Partially Paid' : 'Unpaid',
            transportMode: inv.transportMode,
            transportCompany: inv.transportCompany,
            vehicleNo: inv.vehicleNo,
            lrNumber: inv.lrNumber,
            packages: inv.packages,
            fromDbApi: Boolean(inv.fromDbApi),
            isMyApiOrder: Boolean(matchedOrder),
            items: Array.isArray(inv.items) ? inv.items.map((it: any, idx: number) => ({
              id: String(it.id || idx),
              productName: it.productName || it.description || 'Medicine',
              productCode: it.productCode || String(it.productId || ''),
              batchNumber: it.batchNo || it.batchNumber || '',
              expiryDate: it.expiryDate || '',
              quantity: Number(it.quantity || it.qty || 1),
              freeQuantity: Number(it.freeQuantity || it.freeQty || 0),
              unitPrice: Number(it.unitPrice || it.ptr || it.rate || 0),
              gstPct: Number(it.gstPercent || it.gstPct || 12),
              lineAmount: Number(it.total || it.amount || 0)
            })) : []
          });
        });

        // Priority 2: Merge any local sales invoices from dispatch/salesInvoiceService not yet in DB list
        localSalesInvoices.forEach(si => {
          if (isDistributorInvoiceRecord(si)) return;
          if (!si.invoiceNo || seenInvoiceNos.has(si.invoiceNo)) return;
          if (si.orderNo && seenOrderNos.has(si.orderNo)) return;
          const isMock2023 = si.invoiceNo?.startsWith('SAL-INV-2023');
          if (isMock2023 && combined.length > 0) return;

          const matchedOrder = si.orderNo ? apiOrderMap.get(String(si.orderNo)) : undefined;
          seenInvoiceNos.add(si.invoiceNo);
          if (si.orderNo) seenOrderNos.add(String(si.orderNo));

          combined.push({
            id: String(si.id),
            invoiceNo: si.invoiceNo,
            orderNo: si.orderNo,
            dispatchNo: si.dispatchNo,
            distributorName: si.distributorName || 'Metro Pharma Distributors',
            retailer: si.retailerName || 'Retailer',
            retailerCode: si.retailerCode || '',
            retailerId: String(si.retailerId || matchedOrder?.retailerId || ''),
            gstNumber: si.gstNumber || '',
            billingAddress: si.billingAddress || '',
            shippingAddress: si.shippingAddress || '',
            date: si.date,
            dueDate: si.dueDate,
            paymentTerms: si.paymentTerms,
            roundOff: Number(si.roundOff || 0),
            amount: Number(si.grandTotal || 0),
            subtotal: Number(si.taxableAmount || 0),
            gstAmount: Number(si.totalGst || 0),
            paidAmount: si.paymentStatus === 'Paid' ? Number(si.grandTotal || 0) : 0,
            outstandingAmount: si.paymentStatus === 'Paid' ? 0 : Number(si.grandTotal || 0),
            status: si.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid',
            transportMode: si.transportMode,
            transportCompany: si.transportCompany,
            vehicleNo: si.vehicleNo,
            lrNumber: si.lrNumber,
            packages: si.packages,
            isMyApiOrder: Boolean(matchedOrder),
            items: Array.isArray(si.items) ? si.items.map((it: any, idx: number) => ({
              id: String(it.id || idx),
              productName: it.productName || 'Product',
              productCode: it.productCode || '',
              batchNumber: it.batchNumber || it.batchNo || '',
              expiryDate: it.expiryDate || '',
              quantity: Number(it.qty || it.quantity || 1),
              freeQuantity: Number(it.freeQty || it.freeQuantity || 0),
              unitPrice: Number(it.ptr || it.unitPrice || it.rate || 0),
              gstPct: Number(it.gst || it.gstPct || 12),
              discount: Number(it.discountAmount || it.discount || 0),
              lineAmount: Number(it.amount || it.lineAmount || 0)
            })) : []
          });
        });

        // Priority 3 (Fallback): Synthesize from orders that have invoice/dispatch/approved status when no invoice record exists yet
        apiOrders.forEach(order => {
          const isGenuineRetailerOrder = Boolean(
            order.retailerId ||
            order.retailer ||
            String(order.orderNumber || '').startsWith('RET-ORD-')
          );
          if (!isGenuineRetailerOrder) return;

          if (isDemoArun) {
            const isArunOrder = order.orderNumber?.startsWith('RET-ORD-') ||
                                order.retailer?.code === 'RET-001' ||
                                (order.retailer?.name && order.retailer.name.toLowerCase().includes('arun'));
            if (!isArunOrder) return;
          }

          const rawStatus = (order.status || '').toUpperCase();
          const isInvoiceStatus = rawStatus.includes('INVOICE') || rawStatus === 'APPROVED' || rawStatus === 'DISPATCHED' || rawStatus === 'DELIVERED' || rawStatus === 'FULFILLED';
          if (!isInvoiceStatus) return;

          const ordNo = order.orderNumber;
          if (seenOrderNos.has(ordNo)) return;
          seenOrderNos.add(ordNo);

          const invSeq = ordNo.replace(/[^0-9]/g, '').slice(-6) || String(order.id).padStart(4, '0');
          const invNo = `INV-2026-${invSeq}`;
          if (seenInvoiceNos.has(invNo)) return;
          seenInvoiceNos.add(invNo);

          const ordDate = order.orderDate ? new Date(order.orderDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
          const dueDateObj = new Date(ordDate);
          dueDateObj.setDate(dueDateObj.getDate() + 15);
          const dueDate = dueDateObj.toISOString().split('T')[0];

          const pricing = calculateOrderPricing(order.orderItems || []);
          const netAmt = resolveGstInclusiveOrderTotal(order.orderItems || [], order.totalAmount);
          const subTotal = pricing.grossAmount > 0 ? pricing.afterDiscount : Math.round((netAmt / 1.12) * 100) / 100;
          const gstAmt = pricing.grossAmount > 0 ? pricing.gstAmount : Math.round((netAmt - subTotal) * 100) / 100;
          const isOrderPaid = String(order.paymentStatus || '').toUpperCase() === 'PAID';
          const paidAmt = isOrderPaid ? netAmt : Number(order.paidAmount || 0);

          const items: InvoiceItem[] = Array.isArray(order.orderItems) ? order.orderItems.map((oi: any, idx: number) => ({
            id: String(oi.id || idx),
            productName: oi.product?.name || 'Product',
            productCode: oi.product?.code || String(oi.productId),
            batchNumber: 'BATCH-GEN',
            quantity: oi.quantity,
            freeQuantity: 0,
            unitPrice: oi.rate,
            gstPct: 12,
            lineAmount: oi.amount
          })) : [];

          combined.push({
            id: String(order.id),
            invoiceNo: invNo,
            orderNo: ordNo,
            dispatchNo: `DSP-${invSeq}`,
            distributorName: order.stockist?.name || 'Assigned Distributor',
            retailer: order.retailer?.name || (isDemoArun ? 'Arun Patel' : 'Retailer'),
            retailerCode: order.retailer?.code || (isDemoArun ? 'RET-001' : ''),
            retailerId: String(order.retailerId || (isDemoArun ? '25' : '')),
            gstNumber: order.retailer?.gstNumber || '',
            billingAddress: order.retailer?.address || '',
            date: ordDate,
            dueDate: dueDate,
            amount: netAmt,
            subtotal: subTotal,
            gstAmount: gstAmt,
            paidAmount: paidAmt,
            outstandingAmount: Math.max(0, netAmt - paidAmt),
            status: isOrderPaid ? 'Paid' : paidAmt > 0 ? 'Partially Paid' : 'Unpaid',
            isMyApiOrder: true,
            items: items
          });
        });

        setInvoices(combined);
      } catch (e) {
        console.error("Failed to load invoices:", e);
      }
    };
    
    fetchInvoices();
    
    const interval = setInterval(fetchInvoices, 3000);
    window.addEventListener('storage', fetchInvoices);
    window.addEventListener('invoicesUpdated', fetchInvoices);
    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', fetchInvoices);
      window.removeEventListener('invoicesUpdated', fetchInvoices);
    };
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getStatusVariant = (status: InvoiceStatus): BadgeVariant => {
    if (status === 'Paid') return 'success';
    if (status === 'Unpaid') return 'warning';
    if (status === 'Overdue') return 'danger';
    if (status === 'Partially Paid') return 'info';
    return 'neutral';
  };

  // --- Filtering Protocols ---
  const myInvoices = useMemo(() => {
    if (!userRetailerContext) return [];

    const retId = String(userRetailerContext.id || '').toLowerCase();
    const retCode = String(userRetailerContext.code || '').toLowerCase();
    const retEmail = String(userRetailerContext.emailAddress || userRetailerContext.email || '').toLowerCase();
    const retUsername = String(userRetailerContext.username || '').toLowerCase();
    const retName = String(userRetailerContext.name || userRetailerContext.retailerName || '').toLowerCase();
    const isDemoArun = retCode === 'ret-001' || retName.includes('arun') || retEmail === 'retailer@pharmaerp.com';
    const isRetailerRoleSession = String(authService.getCurrentUser()?.role || '').toUpperCase() === 'RETAILER';

    return invoices.filter(inv => {
      if (isDistributorInvoiceRecord(inv)) return false;

      if (isRetailerRoleSession && (inv.fromDbApi || inv.isMyApiOrder)) {
        return true;
      }

      const invRetId = String(inv.retailerId || '').toLowerCase();
      const invRetCode = String(inv.retailerCode || '').toLowerCase();
      const invRetEmail = String((inv as any).email || '').toLowerCase();
      const invRetName = String(inv.retailer || (inv as any).retailerName || '').toLowerCase();

      if (isDemoArun && (invRetCode === 'ret-001' || invRetName.includes('arun') || invRetId === '25')) {
        return true;
      }
      if (inv.isMyApiOrder) return true;
      if (retId && invRetId === retId) return true;
      if (retCode && invRetCode === retCode) return true;
      if (retEmail && invRetEmail === retEmail) return true;
      if (retUsername && invRetName === retUsername) return true;
      if (retName && invRetName === retName) return true;

      return false;
    });
  }, [invoices, userRetailerContext]);

  const filteredData = useMemo(() => {
    const result = myInvoices.filter((item) => {
      const searchStr = search.toLowerCase();
      const matchSearch = item.invoiceNo?.toLowerCase().includes(searchStr) || 
                          item.orderNo?.toLowerCase().includes(searchStr) ||
                          item.distributorName?.toLowerCase().includes(searchStr);
      const matchStatus = statusFilter ? item.status === statusFilter : true;
      const matchDistributor = distributorFilter ? item.distributorName === distributorFilter : true;
      return matchSearch && matchStatus && matchDistributor;
    });
    
    // Display newest invoices first
    result.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    
    return result;
  }, [myInvoices, search, statusFilter, distributorFilter]);
  
  const uniqueDistributors = useMemo(() => {
    const distributors = new Set(myInvoices.map(inv => inv.distributorName).filter(Boolean));
    return Array.from(distributors).map(d => ({ label: d as string, value: d as string }));
  }, [myInvoices]);

  const generatePDF = (invoice: Invoice | null, isDownload: boolean = true) => {
    if (!invoice) return;
    const doc = new jsPDF();
    // Enforcing RETAILER role format for PDF template
    applyInvoiceTemplate(doc, invoice, 'ROLE_RETAILER');
    
    if (isDownload) {
      doc.save(`${invoice.invoiceNo}.pdf`);
    } else {
      doc.autoPrint();
      window.open(doc.output('bloburl'), '_blank');
    }
  };

  // --- Table View Definitions ---
  const columns: Column<Invoice>[] = [
    { key: 'invoiceNo', label: 'Invoice No', render: (row) => <span className="font-semibold text-slate-900">{row.invoiceNo}</span> },
    { key: 'orderNo', label: 'Order No', render: (row) => <span className="text-slate-600">{row.orderNo}</span> },
    { key: 'date', label: 'Invoice Date', render: (row) => <span className="text-slate-600">{row.date}</span> },
    { key: 'dueDate', label: 'Due Date', render: (row) => <span className={row.status === 'Overdue' ? 'text-rose-600 font-medium' : 'text-slate-600'}>{row.dueDate}</span> },
    { key: 'amount', label: 'Invoice Amount', render: (row) => <span className="font-bold text-slate-800">{formatCurrency(row.amount)}</span> },
    { key: 'status', label: 'Payment Status', render: (row) => <Badge variant={getStatusVariant(row.status)}>{row.status}</Badge> },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
          <button onClick={() => setViewInvoice(row)} className="text-[#163c78] hover:text-[#0c1f3d] text-xs px-2 py-1 flex items-center bg-[#163c78]/10 rounded-md font-medium">
            <ReceiptText className="w-3.5 h-3.5 mr-1" /> View
          </button>
          {row.status !== 'Paid' && (
            <button
              onClick={() =>
                setPaymentTarget({
                  invoiceId: !isNaN(Number(row.id)) && row.fromDbApi ? row.id : undefined,
                  invoiceNo: row.invoiceNo,
                  orderNo: row.orderNo,
                  retailerId: row.retailerId,
                  retailerCode: row.retailerCode,
                  retailerName: row.retailer,
                  distributorName: row.distributorName,
                  totalAmount: row.amount,
                  paidAmount: row.paidAmount,
                })
              }
              className="text-white bg-emerald-600 hover:bg-emerald-700 text-xs px-2.5 py-1 flex items-center gap-1 rounded-md font-semibold shadow-sm"
            >
              <CreditCard className="w-3.5 h-3.5" /> Pay Now
            </button>
          )}
          <button onClick={() => generatePDF(row)} className="text-slate-500 hover:text-slate-700 p-1">
            <Download className="w-4 h-4" />
          </button>
        </div>
      )
    }
  ];

  const invoiceItemColumns: Column<InvoiceItem>[] = [
    { key: 'productName', label: 'Product Name', render: (row) => <span className="font-medium text-slate-900">{row.productName}</span> },
    { key: 'batchNumber', label: 'Batch No', render: (row) => <span className="text-slate-500 text-xs font-mono">{row.batchNumber || '-'}</span> },
    { key: 'expiryDate', label: 'Expiry', render: (row) => <span className="text-slate-600 text-xs">{row.expiryDate || '-'}</span> },
    { key: 'quantity', label: 'Qty', render: (row) => <span className="text-slate-600">{row.quantity}</span> },
    { key: 'freeQuantity', label: 'Free Qty', render: (row) => <span className="text-slate-600">{row.freeQuantity || 0}</span> },
    { key: 'unitPrice', label: 'PTR', render: (row) => <span className="text-slate-600">{formatCurrency(row.unitPrice)}</span> },
    { key: 'gstPct', label: 'GST %', render: (row) => <span className="text-slate-600">{row.gstPct}%</span> },
    { key: 'discount', label: 'Discount', render: (row) => <span className="text-slate-600">{formatCurrency(row.discount || 0)}</span> },
    { key: 'schemeBenefit', label: 'Scheme Benefit', render: (row) => <span className="text-slate-600">{formatCurrency(row.schemeBenefit || 0)}</span> },
    { key: 'lineAmount', label: 'Line Amount', render: (row) => <span className="font-medium text-slate-900">{formatCurrency(row.lineAmount)}</span> },
  ];

  // --- Native Exports Generators ---
  const getExportData = () => {
    return filteredData.map(item => ({
      'Invoice Number': item.invoiceNo,
      'Order Number': item.orderNo,
      'Invoice Date': item.date,
      'Due Date': item.dueDate,
      'Invoice Amount': item.amount,
      'Payment Status': item.status
    }));
  };

  const handleExportExcel = () => {
    const dataToExport = getExportData();
    if (dataToExport.length === 0) {
      setShowExportMenu(false);
      return;
    }
    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Invoices");
    XLSX.writeFile(wb, `Invoice_Register_${new Date().toISOString().slice(0,10)}.xlsx`);
    setShowExportMenu(false);
  };

  const handleExportCSV = () => {
    const dataToExport = getExportData();
    if (dataToExport.length === 0) {
      setShowExportMenu(false);
      return;
    }
    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "Invoice_Register.csv";
    link.click();
    setShowExportMenu(false);
  };

  const handleExportPDF = () => {
    const data = getExportData();
    if (data.length === 0) {
      setShowExportMenu(false);
      return;
    }
    const doc = new jsPDF('landscape');
    const headers = Object.keys(data[0] || {});
    const body = data.map(obj => headers.map(header => (obj as any)[header]));
    
    doc.text("MJ Healthcare ERP - Invoice Balances Ledger", 14, 15);
    autoTable(doc, {
      startY: 22,
      head: [headers],
      body: body,
      theme: 'striped',
      headStyles: { fillColor: [124, 58, 237] }
    });
    doc.save("Invoices_Master_Report.pdf");
    setShowExportMenu(false);
  };

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Invoice Manager"
        subtitle="View, download, and print invoices issued for your completed purchases and monitor their payment status."
        actions={
          <div className="flex items-center gap-3">
            <div className="relative inline-block text-left" ref={exportMenuRef}>
              <ActionButton 
                variant="secondary" 
                icon={<Download className="w-4 h-4" />}
                onClick={() => setShowExportMenu(!showExportMenu)}
              >
                Export <ChevronDown className="w-3 h-3 ml-1" />
              </ActionButton>
              {showExportMenu && (
                <div className="absolute right-0 mt-2 w-48 rounded-md shadow-lg bg-white ring-1 ring-black ring-opacity-5 z-50">
                  <div className="py-1">
                    <button onClick={handleExportCSV} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export CSV</button>
                    <button onClick={handleExportExcel} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export Excel</button>
                    <button onClick={handleExportPDF} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export PDF Matrix</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search by invoice number or order id..." />
        <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600">Filters:</span>
        </div>
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'All Statuses', value: '' },
            { label: 'Paid', value: 'Paid' },
            { label: 'Unpaid', value: 'Unpaid' },
            { label: 'Partially Paid', value: 'Partially Paid' },
            { label: 'Overdue', value: 'Overdue' },
          ]}
          placeholder="Status"
        />
        <div className="w-px h-6 bg-slate-200 mx-1 hidden sm:block" />
        <SelectFilter
          value={distributorFilter}
          onChange={setDistributorFilter}
          options={[
            { label: 'All Distributors', value: '' },
            ...uniqueDistributors
          ]}
          placeholder="Distributor"
        />
      </FilterBar>

      <TableCard>
        <div className="[&>div::-webkit-scrollbar]:hidden [&>div]:[-ms-overflow-style:none] [&>div]:[scrollbar-width:none]">
          <DataTable
            columns={columns}
            data={filteredData}
            emptyMessage="No available generation invoices found."
          />
        </div>
      </TableCard>

      {/* --- View Invoice Detail Layout Side Drawer --- */}
      <Drawer open={!!viewInvoice} onClose={() => setViewInvoice(null)} title="Invoice Details">
        {viewInvoice && (
          <div className="space-y-6 pb-20 text-xs">
            <div>
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">Invoice Information</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-4">
                <DrawerField label="Invoice Number" value={<span className="font-semibold text-violet-700">{viewInvoice.invoiceNo}</span>} />
                <DrawerField label="Invoice Date" value={viewInvoice.date} />
                <DrawerField label="Payment Status" value={<Badge variant={getStatusVariant(viewInvoice.status)}>{viewInvoice.status}</Badge>} />
                <DrawerField label="Order Number" value={viewInvoice.orderNo} />
                <DrawerField label="Dispatch Number" value={viewInvoice.dispatchNo || '-'} />
                <DrawerField label="Due Date" value={<span className={viewInvoice.status === 'Overdue' ? 'text-rose-600 font-medium' : ''}>{viewInvoice.dueDate}</span>} />
                <DrawerField label="Payment Terms" value={viewInvoice.paymentTerms || '-'} />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">Distributor Details</h3>
                <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-4">
                  <DrawerField label="Distributor Name" value={<span className="font-medium text-slate-900">{viewInvoice.distributorName || '-'}</span>} />
                  <DrawerField label="Distributor GST" value={<span className="font-mono text-slate-700">{viewInvoice.distributorGst || '-'}</span>} />
                </div>
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">Retailer Details</h3>
                <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-4">
                  <DrawerField label="Retailer Name" value={<span className="font-medium text-slate-900">{viewInvoice.retailer || '-'}</span>} />
                  <DrawerField label="Retailer GST" value={<span className="font-mono text-slate-700">{viewInvoice.gstNumber || '-'}</span>} />
                  <DrawerField label="Billing Address" value={viewInvoice.billingAddress || '-'} />
                  <DrawerField label="Shipping Address" value={viewInvoice.shippingAddress || '-'} />
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">Invoice Items</h3>
              <div className="border border-slate-200 rounded-xl overflow-hidden [&>div::-webkit-scrollbar]:hidden [&>div]:[-ms-overflow-style:none] [&>div]:[scrollbar-width:none]">
                <DataTable columns={invoiceItemColumns} data={viewInvoice.items} />
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">Invoice Summary</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">Gross Amount</span>
                      <span className="font-medium text-slate-900">{formatCurrency(viewInvoice.grossAmount || viewInvoice.subtotal)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">Discount</span>
                      <span className="font-medium text-slate-900">{formatCurrency(viewInvoice.discountAmount || 0)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">Scheme Discount</span>
                      <span className="font-medium text-slate-900">{formatCurrency(viewInvoice.schemeDiscountAmount || 0)}</span>
                    </div>
                    <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                      <span className="text-slate-700 font-medium">Taxable Amount</span>
                      <span className="font-medium text-slate-900">{formatCurrency(viewInvoice.taxableAmount || viewInvoice.subtotal)}</span>
                    </div>
                  </div>
                  
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">CGST</span>
                      <span className="font-medium text-slate-900">{formatCurrency(viewInvoice.cgstAmount || (viewInvoice.gstAmount / 2))}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">SGST</span>
                      <span className="font-medium text-slate-900">{formatCurrency(viewInvoice.sgstAmount || (viewInvoice.gstAmount / 2))}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">IGST</span>
                      <span className="font-medium text-slate-900">{formatCurrency(viewInvoice.igstAmount || 0)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">Round Off</span>
                      <span className="font-medium text-slate-900">{formatCurrency(viewInvoice.roundOff || 0)}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-200">
                  <div className="flex justify-between items-center mb-4">
                    <span className="font-bold text-slate-900 text-sm">Net Invoice Amount</span>
                    <span className="text-base font-bold text-violet-700">{formatCurrency(viewInvoice.amount)}</span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200">
                    <div className="bg-emerald-50 p-3 rounded-lg flex justify-between items-center border border-emerald-100">
                      <span className="text-emerald-800 font-medium">Paid Amount</span>
                      <span className="font-bold text-emerald-700">{formatCurrency(viewInvoice.paidAmount)}</span>
                    </div>
                    <div className="bg-rose-50 p-3 rounded-lg flex justify-between items-center border border-rose-100">
                      <span className="text-rose-800 font-medium">Outstanding Amount</span>
                      <span className={`font-bold ${viewInvoice.outstandingAmount > 0 ? 'text-rose-700' : 'text-slate-900'}`}>{formatCurrency(viewInvoice.outstandingAmount)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-4 border-t border-slate-200">
              {viewInvoice.status !== 'Paid' && (
                <button
                  type="button"
                  onClick={() => {
                    const inv = viewInvoice;
                    setViewInvoice(null);
                    setPaymentTarget({
                      invoiceId: !isNaN(Number(inv.id)) && inv.fromDbApi ? inv.id : undefined,
                      invoiceNo: inv.invoiceNo,
                      orderNo: inv.orderNo,
                      retailerId: inv.retailerId,
                      retailerCode: inv.retailerCode,
                      retailerName: inv.retailer,
                      distributorName: inv.distributorName,
                      totalAmount: inv.amount,
                      paidAmount: inv.paidAmount,
                    });
                  }}
                  className="flex-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5"
                >
                  <CreditCard className="w-4 h-4" /> Pay Now
                </button>
              )}
              <ActionButton className="flex-1" icon={<Download className="w-4 h-4" />} onClick={() => generatePDF(viewInvoice)}>
                Download PDF
              </ActionButton>
              <ActionButton variant="secondary" className="flex-1" icon={<Printer className="w-4 h-4" />} onClick={() => generatePDF(viewInvoice, false)}>
                Print Invoice
              </ActionButton>
            </div>
          </div>
        )}
      </Drawer>

      <RetailerPaymentModal
        open={!!paymentTarget}
        target={paymentTarget}
        onClose={() => setPaymentTarget(null)}
        onSuccess={() => window.dispatchEvent(new Event('invoicesUpdated'))}
      />
    </div>
  );
}