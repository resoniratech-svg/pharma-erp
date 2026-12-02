// PaymentTracking.tsx
import { useState, useRef, useEffect, useMemo } from 'react';
import { Download, Filter, ReceiptText, ChevronDown, Printer, CreditCard } from 'lucide-react';
import RetailerPaymentModal, { type PaymentTarget } from './components/RetailerPaymentModal';
import { resolveGstInclusiveOrderTotal } from '../../utils/orderPricing';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { applyPaymentReceiptTemplate } from '../../documents/templates/PaymentReceiptTemplate';
import authService from '../../services/authService';
import { retailerMasterService } from '../../services/retailerMasterService';
import { paymentService, type Payment, type PaymentStatus } from '../../services/paymentService';
import { salesInvoiceService } from '../../services/salesInvoiceService';
import { billingService } from '../../services/billingService';
import { retailerOrderService } from '../../services/retailerOrderService';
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

const formatCurrency = (amount: number | undefined) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount || 0);
};

const parseLocalDate = (dateStr?: string): Date | null => {
  if (!dateStr || dateStr === '-') return null;
  const trimmed = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const [y, m, d] = trimmed.slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  if (/^\d{2}-\d{2}-\d{4}$/.test(trimmed)) {
    const [d, m, y] = trimmed.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

export default function Payments() {
  const [payments, setPayments] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [distributorFilter, setDistributorFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  
  const [viewReceipt, setViewReceipt] = useState<any | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<PaymentTarget | null>(null);

  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [userRetailerContext, setUserRetailerContext] = useState<any>(null);

  // Dynamic Retailer Identity
  useEffect(() => {
    let isMounted = true;
    const initContext = async () => {
      try {
        const user = authService.getCurrentUser();
        if (!user) return;
        const userEmail = String(user.email || '').trim().toLowerCase();
        const userName = String(user.fullName || (user as any).name || '').trim().toLowerCase();
        const userCode = String(user.employeeCode || (user as any).linkedRetailerCode || '').trim().toLowerCase();
        const isDemoArun = userEmail === 'retailer@pharmaerp.com' || userName.includes('arun') || userCode === 'ret-001';

        if (isDemoArun) {
          if (isMounted) {
            setUserRetailerContext({
              id: '25',
              code: 'RET-001',
              name: 'Arun Patel',
              emailAddress: 'retailer@pharmaerp.com'
            });
          }
          return;
        }

        let retailers = retailerMasterService.getAll ? retailerMasterService.getAll() : [];
        if (retailers.length === 0 && retailerMasterService.fetchFromApi) {
          try {
            retailers = await retailerMasterService.fetchFromApi();
          } catch (e) {}
        }
        const userId = String(user.id || '').trim().toLowerCase();
        const username = String((user as any).username || '').trim().toLowerCase();

        let matchedRetailer = null;
        matchedRetailer = retailers.find((r: any) => String(r.id || '').trim().toLowerCase() === userId);
        if (!matchedRetailer && userCode) matchedRetailer = retailers.find((r: any) => String(r.code || '').trim().toLowerCase() === userCode);
        if (!matchedRetailer && userEmail) matchedRetailer = retailers.find((r: any) => String(r.emailAddress || r.email || '').trim().toLowerCase() === userEmail);
        if (!matchedRetailer && username) matchedRetailer = retailers.find((r: any) => String(r.username || '').trim().toLowerCase() === username);
        if (!matchedRetailer && userName) matchedRetailer = retailers.find((r: any) => String(r.name || r.retailerName || '').trim().toLowerCase() === userName);

        if (isMounted) {
          setUserRetailerContext(matchedRetailer || { id: user.id, code: user.employeeCode, email: user.email, username: (user as any).username, name: user.fullName });
        }
      } catch (e) {
        console.error("Context error:", e);
      }
    };
    initContext();
    return () => { isMounted = false; };
  }, []);

  // Load Invoices and Payments with synchronization
  useEffect(() => {
    if (!userRetailerContext) return;
    let isMounted = true;

    const fetchData = async () => {
      try {
        const retId = String(userRetailerContext.id || '').trim().toLowerCase();
        const retCode = String(userRetailerContext.code || '').trim().toLowerCase();
        const retEmail = String(userRetailerContext.emailAddress || userRetailerContext.email || '').trim().toLowerCase();
        const retUsername = String(userRetailerContext.username || '').trim().toLowerCase();
        const retName = String(userRetailerContext.name || userRetailerContext.retailerName || '').trim().toLowerCase();
        const isDemoArun = retCode === 'ret-001' || retName.includes('arun') || retEmail === 'retailer@pharmaerp.com';

        const matchesRetailer = (obj: {
          retailerId?: any;
          retailerCode?: any;
          email?: any;
          retailerName?: any;
          retailer?: any;
          orderNo?: any;
        }) => {
          const objId = String(obj.retailerId || '').trim().toLowerCase();
          const objCode = String(obj.retailerCode || '').trim().toLowerCase();
          const objEmail = String(obj.email || '').trim().toLowerCase();
          const objName = String(obj.retailerName || obj.retailer || '').trim().toLowerCase();

          if (isDemoArun && (objCode === 'ret-001' || objName.includes('arun') || objId === '25' || String(obj.orderNo || '').startsWith('RET-ORD-'))) {
            return true;
          }
          if (retId && objId === retId) return true;
          if (retCode && objCode === retCode) return true;
          if (retEmail && objEmail === retEmail) return true;
          if (retUsername && objName === retUsername) return true;
          if (retName && objName === retName) return true;
          return false;
        };

        // 1. Fetch live orders, DB invoices, and payments in parallel
        const [apiOrders, dbInvoices, initialPayments] = await Promise.all([
          retailerOrderService.getRetailerOrders().catch(() => []),
          billingService.loadInvoices().catch(() => []),
          paymentService.getAll().catch(() => [] as Payment[]),
        ]);

        let currentPayments: Payment[] = Array.isArray(initialPayments) ? [...initialPayments] : [];

        // 2. Auto-sync paid local orders from pharma_erp_retailer_orders into paymentService
        const rawOrders = localStorage.getItem('pharma_erp_retailer_orders');
        let localOrders: any[] = [];
        if (rawOrders) {
          try {
            const parsed = JSON.parse(rawOrders);
            if (Array.isArray(parsed)) localOrders = parsed;
          } catch (e) {}
        }

        for (const ord of localOrders) {
          if (ord.paymentStatus === 'Paid' || ord.paymentStatus === 'Partial') {
            const invNo = ord.invoiceNo || ord.orderNo;
            const exists = currentPayments.some(
              p =>
                p.invoiceNo === invNo ||
                (ord.orderNo && p.orderNo === ord.orderNo) ||
                p.transactionRef === `TXN-${ord.id}`
            );
            if (!exists) {
              const created = await paymentService.create({
                invoiceNo: invNo,
                amount: Number(ord.netAmount || ord.amount || ord.grossAmount || 0),
                paymentDate: ord.date || new Date().toISOString().split('T')[0],
                paymentMethod: 'Bank Transfer',
                transactionRef: `TXN-${ord.id || Math.floor(100000 + Math.random() * 900000)}`,
                status: ord.paymentStatus === 'Partial' ? 'Partially Paid' : 'Completed',
                notes: `Payment for order ${ord.orderNo}`,
                retailerId: ord.retailerId ? String(ord.retailerId) : retId,
                retailerCode: ord.retailerCode || userRetailerContext.code || '',
                retailerName: ord.retailerName || ord.retailer || userRetailerContext.name || ''
              });
              currentPayments = [created, ...currentPayments];
            }
          }
        }

        // 3. Build unified invoice list (DB Billing Invoices -> Local Sales Invoices -> DB Retailer Orders fallback)
        const allInvoices: any[] = [];
        const seenInvoiceNos = new Set<string>();
        const seenOrderNos = new Set<string>();
        const apiOrderByNo = new Map<string, any>();
        (apiOrders || []).forEach((o: any) => {
          if (o?.orderNumber) apiOrderByNo.set(String(o.orderNumber), o);
        });

        // Priority 1: DB Invoices from billingService
        (dbInvoices || []).forEach((inv: any) => {
          const invNo = inv.invoiceNo || inv.invoiceNumber;
          if (!invNo || seenInvoiceNos.has(invNo)) return;

          const matchedOrder = inv.orderNo ? apiOrderByNo.get(String(inv.orderNo)) : undefined;
          const isForArun = isDemoArun && (
            inv.customerId === 'RET-001' ||
            inv.customerId === '25' ||
            inv.retailerCode === 'RET-001' ||
            (inv.customerName && inv.customerName.toLowerCase().includes('arun'))
          );
          if (!isForArun && !matchedOrder && !matchesRetailer({
            retailerId: inv.retailerId || inv.customerId,
            retailerCode: inv.retailerCode || inv.customerId,
            retailerName: inv.customerName,
            orderNo: inv.orderNo
          })) {
            return;
          }

          seenInvoiceNos.add(invNo);
          if (inv.orderNo) seenOrderNos.add(String(inv.orderNo));

          const invStatusUpper = String(inv.status || '').toUpperCase();
          const isOrderPaid = String(matchedOrder?.paymentStatus || '').toUpperCase() === 'PAID';
          const isPaid = invStatusUpper === 'PAID' || isOrderPaid;
          const isPartial = !isPaid && (invStatusUpper === 'PARTIAL' || invStatusUpper === 'PARTIALLY PAID' || invStatusUpper === 'PARTIALLY_PAID');
          allInvoices.push({
            id: String(inv.id),
            invoiceId: !isNaN(Number(inv.id)) ? Number(inv.id) : undefined,
            invoiceNo: invNo,
            orderId: matchedOrder?.id,
            orderNo: inv.orderNo || `RET-ORD-${invNo.replace(/[^0-9]/g, '').slice(-6)}`,
            dispatchNo: inv.dispatchNo || '-',
            date: inv.date || new Date().toISOString().split('T')[0],
            dueDate: inv.dueDate || new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0],
            distributorId: 'DIST-001',
            distributorCode: inv.distributorCode || 'DIST-001',
            distributorName: inv.distributorName || matchedOrder?.stockist?.name || 'Metro Pharma Distributors',
            retailerId: isForArun ? '25' : String(inv.retailerId || matchedOrder?.retailerId || inv.customerId || ''),
            retailerCode: inv.retailerCode || (isForArun ? 'RET-001' : (inv.customerId || '')),
            retailerName: isForArun ? 'Arun Patel' : (inv.customerName || 'Retailer'),
            paymentMode: inv.paymentMode || 'UPI',
            grandTotal: Number(inv.grandTotal || inv.totalAmount || 0),
            paymentStatus: isPaid ? 'Paid' : isPartial ? 'Partial' : 'Pending',
          });
        });

        // Priority 2: Local sales invoices
        const localSalesInvoices = salesInvoiceService.getAll();
        localSalesInvoices.forEach((si: any) => {
          if (si.invoiceNo && !seenInvoiceNos.has(si.invoiceNo) && (!si.orderNo || !seenOrderNos.has(si.orderNo)) && matchesRetailer(si)) {
            const isMock2023 = si.invoiceNo?.startsWith('SAL-INV-2023');
            if (isMock2023 && allInvoices.length > 0) return;
            const matchedOrder = si.orderNo ? apiOrderByNo.get(String(si.orderNo)) : undefined;
            const isOrderPaid = String(matchedOrder?.paymentStatus || '').toUpperCase() === 'PAID';
            seenInvoiceNos.add(si.invoiceNo);
            if (si.orderNo) seenOrderNos.add(String(si.orderNo));
            allInvoices.push({
              ...si,
              orderId: matchedOrder?.id,
              paymentStatus: isOrderPaid ? 'Paid' : si.paymentStatus || 'Pending',
            });
          }
        });

        // Priority 3: DB Retailer Orders that are Approved / Dispatched / Invoiced without an explicit invoice yet
        (apiOrders || []).forEach((order: any) => {
          if (isDemoArun) {
            const isArunOrder = order.orderNumber?.startsWith('RET-ORD-') ||
                                order.retailer?.code === 'RET-001' ||
                                String(order.retailerId || '') === '25' ||
                                (order.retailer?.name && order.retailer.name.toLowerCase().includes('arun'));
            if (!isArunOrder) return;
          } else if (!matchesRetailer({
            retailerId: order.retailerId,
            retailerCode: order.retailer?.code,
            retailerName: order.retailer?.name,
            orderNo: order.orderNumber
          })) {
            return;
          }

          const rawStatus = (order.status || '').toUpperCase();
          const isInvoiceStatus = rawStatus.includes('INVOICE') || rawStatus === 'APPROVED' || rawStatus === 'DISPATCHED' || rawStatus === 'DELIVERED' || rawStatus === 'FULFILLED' || rawStatus === 'COMPLETED';
          if (!isInvoiceStatus) return;

          const ordNo = order.orderNumber;
          if (!ordNo || seenOrderNos.has(ordNo)) return;
          seenOrderNos.add(ordNo);

          const invSeq = ordNo.replace(/[^0-9]/g, '').slice(-6) || String(order.id).padStart(4, '0');
          const invNo = `INV-2026-${invSeq}`;
          if (seenInvoiceNos.has(invNo)) return;
          seenInvoiceNos.add(invNo);

          const ordDate = order.orderDate ? new Date(order.orderDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
          const dueDateObj = new Date(ordDate);
          dueDateObj.setDate(dueDateObj.getDate() + 15);
          const dueDate = dueDateObj.toISOString().split('T')[0];
          const netAmt = resolveGstInclusiveOrderTotal(order.orderItems || [], order.totalAmount);
          const isPaid = String(order.paymentStatus || '').toUpperCase() === 'PAID' || rawStatus === 'PAID';
          const isPartial = !isPaid && String(order.paymentStatus || '').toUpperCase() === 'PARTIALLY_PAID';

          allInvoices.push({
            id: String(order.id),
            orderId: order.id,
            invoiceNo: invNo,
            orderNo: ordNo,
            dispatchNo: `DSP-${invSeq}`,
            date: ordDate,
            dueDate,
            distributorId: order.stockist?.id || 'DIST-001',
            distributorCode: order.stockist?.code || 'DIST-001',
            distributorName: order.stockist?.name || 'Assigned Distributor',
            retailerId: String(order.retailerId || (isDemoArun ? '25' : retId)),
            retailerCode: order.retailer?.code || (isDemoArun ? 'RET-001' : userRetailerContext.code || ''),
            retailerName: order.retailer?.name || (isDemoArun ? 'Arun Patel' : userRetailerContext.name || ''),
            billingAddress: order.retailer?.address || userRetailerContext.address || '',
            gstNumber: order.retailer?.gstNumber || userRetailerContext.gstNumber || '',
            grandTotal: netAmt,
            paymentStatus: isPaid ? 'Paid' : isPartial ? 'Partial' : 'Unpaid',
          });
        });

        localOrders.forEach((ord: any) => {
          const invNo = ord.invoiceNo || ord.orderNo;
          if (!invNo || seenInvoiceNos.has(invNo)) return;
          if (!matchesRetailer(ord)) return;
          seenInvoiceNos.add(invNo);
          allInvoices.push({
            id: ord.id,
            invoiceNo: invNo,
            orderNo: ord.orderNo,
            dispatchNo: ord.dispatchNo || 'N/A',
            date: ord.date || new Date().toISOString().split('T')[0],
            dueDate: ord.dueDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            distributorId: ord.distributorId || 'DIST-001',
            distributorCode: ord.distributorCode || 'DIST-001',
            distributorName: ord.distributorName || 'Metro Pharma Distributors',
            retailerId: ord.retailerId || retId,
            retailerCode: ord.retailerCode || userRetailerContext.code || '',
            retailerName: ord.retailerName || ord.retailer || userRetailerContext.name || '',
            billingAddress: ord.address || '',
            grandTotal: Number(ord.netAmount || ord.amount || 0),
            paymentStatus: ord.paymentStatus || 'Pending',
          });
        });

        const myInvoices = allInvoices;
        const invoiceMap = new Map(myInvoices.map(inv => [inv.invoiceNo, inv]));

        // Filter payments to those belonging to this retailer (and skip legacy 2023 mock rows if real data exists)
        const hasRealInvoices = myInvoices.some(inv => !String(inv.invoiceNo || '').startsWith('SAL-INV-2023'));
        const relevantPayments: any[] = currentPayments.filter((p) => {
          const isMock2023 = String(p.invoiceNo || '').startsWith('SAL-INV-2023');
          if (isMock2023 && hasRealInvoices) return false;
          if (invoiceMap.has(p.invoiceNo)) return true;
          return matchesRetailer(p);
        });

        // Synthesize completed payment entries for DB invoices marked 'Paid' that don't have a payment row yet
        myInvoices.forEach((inv) => {
          const invStatus = String(inv.paymentStatus || '').toUpperCase();
          if (invStatus === 'PAID') {
            const hasPaymentRow = relevantPayments.some(p => p.invoiceNo === inv.invoiceNo);
            if (!hasPaymentRow && Number(inv.grandTotal || 0) > 0) {
              relevantPayments.push({
                id: `inv-paid-${inv.id}`,
                invoiceNo: inv.invoiceNo,
                amount: Number(inv.grandTotal || 0),
                paymentDate: inv.date || new Date().toISOString().split('T')[0],
                paymentMethod: inv.paymentMode || 'Bank Transfer',
                transactionRef: `RCP-${inv.invoiceNo}`,
                status: 'Completed' as PaymentStatus,
                notes: `Settled against ${inv.invoiceNo}`,
                retailerId: inv.retailerId,
                retailerCode: inv.retailerCode,
                retailerName: inv.retailerName,
              });
            }
          }
        });

        // Calculate Total Paid per invoice (or linked orderNo)
        const invoicePayments = new Map<string, number>();
        relevantPayments.forEach(p => {
          if (p.status === 'Completed' || p.status === 'Partially Paid') {
            if (p.invoiceNo && p.invoiceNo !== 'N/A') {
              invoicePayments.set(p.invoiceNo, (invoicePayments.get(p.invoiceNo) || 0) + (Number(p.amount) || 0));
            }
            if (p.orderNo && p.orderNo !== p.invoiceNo) {
              const matchingInv = myInvoices.find(i => i.orderNo === p.orderNo);
              if (matchingInv) {
                invoicePayments.set(matchingInv.invoiceNo, (invoicePayments.get(matchingInv.invoiceNo) || 0) + (Number(p.amount) || 0));
              }
            }
          }
        });

        // Compute paid & outstanding amounts per invoice
        const syncedInvoices = myInvoices.map(inv => {
          const invAmt = Number(inv.grandTotal || inv.amount || 0);
          const recordedPaid = invoicePayments.get(inv.invoiceNo) || 0;
          const totalPaid = inv.paymentStatus === 'Paid' ? Math.max(recordedPaid, invAmt) : recordedPaid;
          const outstanding = Math.max(0, invAmt - totalPaid);

          let newStatus = inv.paymentStatus;
          if (totalPaid >= invAmt - 0.5 && invAmt > 0) newStatus = 'Paid';
          else if (totalPaid > 0) newStatus = 'Partial';
          else newStatus = 'Pending';

          return { ...inv, paidAmount: totalPaid, outstandingAmount: outstanding, paymentStatus: newStatus };
        });

        const syncedInvoiceMap = new Map(syncedInvoices.map(inv => [inv.invoiceNo, inv]));
        const syncedOrderMap = new Map(syncedInvoices.filter(inv => inv.orderNo).map(inv => [inv.orderNo, inv]));
        const myPayments: any[] = [];

        for (const p of relevantPayments) {
          const inv = syncedInvoiceMap.get(p.invoiceNo) || (p.orderNo ? syncedOrderMap.get(p.orderNo) : undefined);
          const pAmt = Number(p.amount) || 0;
          const invAmt = inv ? Number(inv.grandTotal || inv.amount || 0) : pAmt;
          const totalPaid = (inv ? invoicePayments.get(inv.invoiceNo) : undefined) || pAmt;

          const outstandingAfter = Math.max(0, invAmt - totalPaid);
          const outstandingBefore = outstandingAfter + pAmt;

          let displayStatus = p.status;
          if (p.status === 'Pending' && inv && inv.dueDate && new Date(inv.dueDate) < new Date()) {
            displayStatus = 'Overdue';
          }

          myPayments.push({
            ...p,
            amount: pAmt,
            receiptNo: p.receiptNo || p.transactionRef || `RCP-${p.id}`,
            txnReference: p.transactionRef || `RCP-${p.id}`,
            bankName: p.bankName || (p.paymentMethod === 'UPI' ? 'UPI' : 'HDFC Bank'),
            status: displayStatus,
            date: p.paymentDate || p.date || new Date().toISOString().split('T')[0],
            mode: p.paymentMethod || p.mode || 'Bank Transfer',
            invoiceId: inv?.invoiceId,
            invoiceNo: inv?.invoiceNo || p.invoiceNo,
            invoiceAmount: invAmt,
            outstandingBefore,
            outstandingAfter,
            distributorName: inv?.distributorName || 'Metro Pharma Distributors',
            distributorCode: inv?.distributorCode || 'DIST-001',
            orderId: inv?.orderId || p.orderId,
            orderNo: inv?.orderNo || p.orderNo || p.invoiceNo,
            dispatchNo: inv?.dispatchNo || '-',
            invoiceDate: inv?.date || p.paymentDate,
            dueDate: inv?.dueDate || '-',
            billingAddress: inv?.billingAddress || userRetailerContext.address || '',
            gstin: inv?.gstNumber || userRetailerContext.gstNumber || '',
            retailerId: inv?.retailerId || p.retailerId,
            retailerCode: p.retailerCode || inv?.retailerCode || userRetailerContext.code || 'RET-001',
            retailerName: p.retailerName || inv?.retailerName || userRetailerContext.name || 'Retailer',
          });
        }

        // Also surface unpaid / overdue invoices that do not have any payment entry yet so pending settlements are visible
        syncedInvoices.forEach((inv) => {
          const hasAnyRow = myPayments.some(p => p.invoiceNo === inv.invoiceNo || (inv.orderNo && p.orderNo === inv.orderNo));
          if (!hasAnyRow && inv.outstandingAmount > 0) {
            const isOverdue = inv.dueDate && new Date(inv.dueDate) < new Date();
            myPayments.push({
              id: `pending-${inv.invoiceNo}`,
              receiptNo: `DUE-${inv.invoiceNo}`,
              txnReference: 'Pending Settlement',
              bankName: '-',
              invoiceId: inv.invoiceId,
              invoiceNo: inv.invoiceNo,
              orderId: inv.orderId,
              amount: 0,
              status: isOverdue ? 'Overdue' : 'Pending',
              date: inv.date || new Date().toISOString().split('T')[0],
              mode: 'Credit / Pending',
              invoiceAmount: inv.grandTotal,
              outstandingBefore: inv.outstandingAmount,
              outstandingAfter: inv.outstandingAmount,
              distributorName: inv.distributorName || 'Metro Pharma Distributors',
              distributorCode: inv.distributorCode || 'DIST-001',
              orderNo: inv.orderNo || inv.invoiceNo,
              dispatchNo: inv.dispatchNo || '-',
              invoiceDate: inv.date || '-',
              dueDate: inv.dueDate || '-',
              billingAddress: inv.billingAddress || userRetailerContext.address || '',
              gstin: inv.gstNumber || userRetailerContext.gstNumber || '',
              retailerId: inv.retailerId,
              retailerCode: inv.retailerCode || userRetailerContext.code || 'RET-001',
              retailerName: inv.retailerName || userRetailerContext.name || 'Retailer',
            });
          }
        });

        if (isMounted) {
          setInvoices(syncedInvoices);
          setPayments(myPayments);
        }
      } catch (e) {
        console.error("Error loading payments and invoices:", e);
      }
    };

    fetchData();
    const interval = setInterval(fetchData, 5000);
    window.addEventListener('storage', fetchData);
    window.addEventListener('invoicesUpdated', fetchData);
    window.addEventListener('retailerOrdersUpdated', fetchData);
    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener('storage', fetchData);
      window.removeEventListener('invoicesUpdated', fetchData);
      window.removeEventListener('retailerOrdersUpdated', fetchData);
    };
  }, [userRetailerContext]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const summary = useMemo(() => {
    let totalInvoiceAmount = 0;
    let totalPaid = 0;
    let totalOutstanding = 0;
    let pendingCount = 0;

    invoices.forEach(inv => {
      const invAmt = inv.grandTotal || inv.amount || 0;
      totalInvoiceAmount += invAmt;
      totalPaid += (inv.paidAmount || 0);
      totalOutstanding += (inv.outstandingAmount ?? invAmt);
    });
    
    pendingCount = payments.filter(p => p.status === 'Pending' || p.status === 'Overdue').length;

    return { totalInvoiceAmount, totalPaid, totalOutstanding, pendingCount };
  }, [invoices, payments]);

  const uniqueDistributors = useMemo(() => {
    const dists = new Set(
      payments.map(p => String(p.distributorName || '').trim()).filter(Boolean)
    );
    return Array.from(dists).map(d => ({ label: d, value: d }));
  }, [payments]);

  const uniqueModes = useMemo(() => {
    const modes = new Set(
      payments.map(p => String(p.mode || '').trim()).filter(Boolean)
    );
    return Array.from(modes).map(m => ({ label: m, value: m }));
  }, [payments]);

  const getStatusVariant = (status: PaymentStatus | 'Overdue'): BadgeVariant => {
    if (status === 'Completed') return 'success';
    if (status === 'Pending') return 'warning';
    if (status === 'Failed') return 'danger';
    if (status === 'Overdue') return 'danger';
    if (status === 'Partially Paid') return 'info';
    return 'neutral';
  };

  const filteredData = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    return payments.filter((item) => {
      const searchStr = search.trim().toLowerCase();
      const matchSearch = !searchStr ||
                          String(item.receiptNo || '').toLowerCase().includes(searchStr) ||
                          String(item.invoiceNo || '').toLowerCase().includes(searchStr) ||
                          String(item.orderNo || '').toLowerCase().includes(searchStr) ||
                          String(item.txnReference || '').toLowerCase().includes(searchStr) ||
                          String(item.distributorName || '').toLowerCase().includes(searchStr);
      const matchStatus = statusFilter
        ? String(item.status || '').trim().toLowerCase() === statusFilter.trim().toLowerCase()
        : true;
      const matchDistributor = distributorFilter
        ? String(item.distributorName || '').trim().toLowerCase() === distributorFilter.trim().toLowerCase()
        : true;
      const matchMode = modeFilter
        ? String(item.mode || '').trim().toLowerCase() === modeFilter.trim().toLowerCase()
        : true;

      let matchDate = true;
      if (dateFilter) {
        const paymentDate = parseLocalDate(item.date);
        if (!paymentDate) {
          matchDate = false;
        } else if (dateFilter === 'today') {
          matchDate = paymentDate.getTime() === todayStart.getTime();
        } else if (dateFilter === '7days') {
          const sevenDaysAgo = new Date(todayStart);
          sevenDaysAgo.setDate(todayStart.getDate() - 7);
          matchDate = paymentDate >= sevenDaysAgo;
        } else if (dateFilter === '30days') {
          const thirtyDaysAgo = new Date(todayStart);
          thirtyDaysAgo.setDate(todayStart.getDate() - 30);
          matchDate = paymentDate >= thirtyDaysAgo;
        } else if (dateFilter === 'this_month') {
          matchDate = paymentDate.getMonth() === todayStart.getMonth() && paymentDate.getFullYear() === todayStart.getFullYear();
        }
      }

      return matchSearch && matchStatus && matchDistributor && matchMode && matchDate;
    }).sort((a, b) => {
      const timeB = parseLocalDate(b.date)?.getTime() || 0;
      const timeA = parseLocalDate(a.date)?.getTime() || 0;
      return timeB - timeA;
    });
  }, [payments, search, statusFilter, distributorFilter, modeFilter, dateFilter]);

  const hasActiveFilters = Boolean(search || statusFilter || distributorFilter || modeFilter || dateFilter);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setDistributorFilter('');
    setModeFilter('');
    setDateFilter('');
  };

  const generatePDF = (payment: any | null, isDownload: boolean = true) => {
    if (!payment) return;
    const doc = new jsPDF();
    
    // We pass ROLE_RETAILER to ensure the template formats it correctly for a Retailer view.
    applyPaymentReceiptTemplate(doc, payment as Payment, 'ROLE_RETAILER');
    
    if (isDownload) {
      doc.save(`${payment.receiptNo}.pdf`);
    } else {
      doc.autoPrint();
      window.open(doc.output('bloburl'), '_blank');
    }
  };

  const columns: Column<any>[] = [
    { key: 'receiptNo', label: 'Receipt No', render: (row) => <span className="font-semibold text-slate-900">{row.receiptNo}</span> },
    { key: 'invoiceNo', label: 'Invoice No', render: (row) => <span className="text-slate-600">{row.invoiceNo}</span> },
    { key: 'distributorName', label: 'Distributor', render: (row) => <span className="text-slate-700 font-medium">{row.distributorName || '-'}</span> },
    { key: 'date', label: 'Payment Date', render: (row) => <span className="text-slate-600">{row.date}</span> },
    { key: 'mode', label: 'Payment Mode', render: (row) => <span className="text-slate-600">{row.mode}</span> },
    { key: 'amount', label: 'Amount Paid', render: (row) => <span className="font-bold text-emerald-600">{formatCurrency(row.amount)}</span> },
    { key: 'status', label: 'Payment Status', render: (row) => <Badge variant={getStatusVariant(row.status)}>{row.status}</Badge> },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
          {(row.status === 'Pending' || row.status === 'Overdue' || Number(row.outstandingAfter || 0) > 0) && (
            <button
              type="button"
              onClick={() =>
                setPaymentTarget({
                  invoiceId: row.invoiceId,
                  invoiceNo: row.invoiceNo,
                  orderId: row.orderId,
                  orderNo: row.orderNo,
                  retailerId: row.retailerId,
                  retailerCode: row.retailerCode,
                  retailerName: row.retailerName,
                  distributorName: row.distributorName,
                  totalAmount: Number(row.invoiceAmount || 0),
                  paidAmount: Math.max(0, Number(row.invoiceAmount || 0) - Number(row.outstandingAfter ?? row.invoiceAmount ?? 0)),
                })
              }
              className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors shadow-sm"
            >
              <CreditCard className="w-3.5 h-3.5" /> Pay Now
            </button>
          )}
          <ActionButton variant="ghost" className="text-brand-primary text-xs px-2 py-1" onClick={() => setViewReceipt(row)}>
            <ReceiptText className="w-4 h-4 mr-1" /> View Receipt
          </ActionButton>
          <ActionButton variant="ghost" className="text-slate-500 text-xs px-2 py-1 hover:text-brand-primary transition-colors" onClick={() => generatePDF(row)}>
            <Download className="w-4 h-4" />
          </ActionButton>
        </div>
      )
    }
  ];

  // Exports specifically formatted for the Retailer
  const getExportData = () => {
    return filteredData.map(item => ({
      'Receipt Number': item.receiptNo,
      'Invoice Number': item.invoiceNo,
      'Distributor': item.distributorName || '-',
      'Payment Date': item.date,
      'Payment Mode': item.mode,
      'Amount Paid': item.amount,
      'Payment Status': item.status
    }));
  };

  const handleExportExcel = () => {
    if (filteredData.length === 0) {
      setShowExportMenu(false);
      return;
    }
    const ws = XLSX.utils.json_to_sheet(getExportData());
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "My Payments");
    XLSX.writeFile(wb, "My_Payments.xlsx");
    setShowExportMenu(false);
  };

  const handleExportCSV = () => {
    if (filteredData.length === 0) {
      setShowExportMenu(false);
      return;
    }
    const ws = XLSX.utils.json_to_sheet(getExportData());
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "My_Payments.csv";
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportMenu(false);
  };

  const handleExportPDF = () => {
    const data = getExportData();
    if (data.length === 0) {
      setShowExportMenu(false);
      return;
    }
    const doc = new jsPDF('p', 'mm', 'a4');
    const headers = Object.keys(data[0] || {});
    const body = data.map(obj => headers.map(header => (obj as any)[header]));
    
    // Header
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(22, 60, 120);
    doc.text('MJ HEALTHCARE ERP', 14, 18);

    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(40, 40, 40);
    doc.text('Retailer Payment Register Report', 14, 25);

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 100, 100);
    doc.text(`Generated on: ${new Date().toLocaleDateString('en-GB')}`, 14, 31);

    autoTable(doc, {
      startY: 36,
      head: [headers],
      body: body,
      theme: 'grid',
      headStyles: { fillColor: [22, 60, 120], textColor: [255, 255, 255], fontStyle: 'bold' },
      styles: { fontSize: 8, cellPadding: 3 },
      margin: { left: 14, right: 14 }
    });
    doc.save("My_Payments.pdf");
    setShowExportMenu(false);
  };

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Payment Tracking"
        subtitle="Track your payment history, view payment receipts, monitor outstanding settlements, and download payment acknowledgements."
        actions={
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
                <div className="py-1" role="menu" aria-orientation="vertical">
                  <button onClick={handleExportCSV} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 hover:text-brand-primary transition-colors">Export CSV</button>
                  <button onClick={handleExportExcel} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 hover:text-brand-primary transition-colors">Export Excel</button>
                  <button onClick={handleExportPDF} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 hover:text-brand-primary transition-colors">Export PDF</button>
                </div>
              </div>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 flex flex-col">
          <span className="text-sm font-medium text-slate-500 mb-1">Total Invoice Amount</span>
          <span className="text-2xl font-bold text-slate-900">{formatCurrency(summary.totalInvoiceAmount)}</span>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 flex flex-col">
          <span className="text-sm font-medium text-emerald-600 mb-1">Total Amount Paid</span>
          <span className="text-2xl font-bold text-emerald-700">{formatCurrency(summary.totalPaid)}</span>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 flex flex-col">
          <span className="text-sm font-medium text-rose-600 mb-1">Total Outstanding</span>
          <span className="text-2xl font-bold text-rose-700">{formatCurrency(summary.totalOutstanding)}</span>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 flex flex-col">
          <span className="text-sm font-medium text-amber-600 mb-1">Pending Payments</span>
          <span className="text-2xl font-bold text-amber-700">{summary.pendingCount}</span>
        </div>
      </div>

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search receipt, invoice or distributor..." />
        <div className="w-px h-6 bg-slate-200 mx-1 hidden sm:block" />
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600">Filters:</span>
        </div>
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'Completed', value: 'Completed' },
            { label: 'Pending', value: 'Pending' },
            { label: 'Partially Paid', value: 'Partially Paid' },
            { label: 'Failed', value: 'Failed' },
            { label: 'Overdue', value: 'Overdue' },
          ]}
          placeholder="All Statuses"
        />
        <SelectFilter
          value={distributorFilter}
          onChange={setDistributorFilter}
          options={uniqueDistributors}
          placeholder="All Distributors"
        />
        <SelectFilter
          value={modeFilter}
          onChange={setModeFilter}
          options={uniqueModes}
          placeholder="All Modes"
        />
        <SelectFilter
          value={dateFilter}
          onChange={setDateFilter}
          options={[
            { label: 'Today', value: 'today' },
            { label: 'Last 7 Days', value: '7days' },
            { label: 'Last 30 Days', value: '30days' },
            { label: 'This Month', value: 'this_month' }
          ]}
          placeholder="All Dates"
        />
        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 px-2.5 py-2 rounded-lg hover:bg-slate-100 transition-colors"
          >
            Clear
          </button>
        )}
      </FilterBar>

      <TableCard>
        <div className="[&>div::-webkit-scrollbar]:hidden [&>div]:[-ms-overflow-style:none] [&>div]:[scrollbar-width:none]">
          <DataTable
            columns={columns}
            data={filteredData}
            emptyMessage="No payments found."
          />
        </div>
      </TableCard>

      {/* View Receipt Drawer */}
      <Drawer
        open={!!viewReceipt}
        onClose={() => setViewReceipt(null)}
        title="Receipt Details"
      >
        {viewReceipt && (
          <div className="space-y-6 pb-20">
            {/* Section 1: Receipt Information */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Receipt Information</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
                <DrawerField label="Receipt Number" value={<span className="font-semibold text-brand-primary">{viewReceipt.receiptNo}</span>} />
                <DrawerField label="Invoice Number" value={viewReceipt.invoiceNo} />
                <DrawerField label="Payment Date" value={viewReceipt.date} />
                <DrawerField label="Payment Mode" value={viewReceipt.mode} />
                <DrawerField label="Payment Status" value={<Badge variant={getStatusVariant(viewReceipt.status)}>{viewReceipt.status}</Badge>} />
              </div>
            </div>

            {/* Section 1.5: Distributor Information */}
            {viewReceipt.distributorName && (
              <div>
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Distributor Information</h3>
                <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <DrawerField label="Distributor Name" value={<span className="font-medium text-slate-900">{viewReceipt.distributorName}</span>} />
                  <DrawerField label="Distributor Code" value={<span className="font-mono text-slate-700">{viewReceipt.distributorCode}</span>} />
                </div>
              </div>
            )}

            {/* Section 2: Payment Information */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Payment Information</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
                <DrawerField label="Amount Paid" value={<span className="font-bold text-emerald-600 text-lg">{formatCurrency(viewReceipt.amount)}</span>} />
                <DrawerField label="Payment Mode" value={viewReceipt.mode} />
                <DrawerField label="Bank Name" value={viewReceipt.bankName} />
                <DrawerField label="Transaction Reference" value={<span className="font-mono text-slate-700">{viewReceipt.txnReference}</span>} />
                <DrawerField label="Payment Date" value={viewReceipt.date} />
              </div>
            </div>

            {/* Section 3: Invoice Information */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Invoice Information</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-4 mb-3">
                    <DrawerField label="Invoice Number" value={<span className="font-medium text-slate-900">{viewReceipt.invoiceNo}</span>} />
                    <DrawerField label="Order Number" value={viewReceipt.orderNo || '-'} />
                    <DrawerField label="Dispatch Number" value={viewReceipt.dispatchNo || '-'} />
                    <DrawerField label="Invoice Date" value={viewReceipt.invoiceDate || '-'} />
                    <DrawerField label="Due Date" value={viewReceipt.dueDate || '-'} />
                  </div>
                  <div className="flex justify-between items-center text-sm pt-3 border-t border-slate-200">
                    <span className="text-slate-600">Invoice Amount</span>
                    <span className="font-medium text-slate-900">{formatCurrency(viewReceipt.invoiceAmount)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-600">Outstanding Before Payment</span>
                    <span className="font-medium text-slate-900">{formatCurrency(viewReceipt.outstandingBefore)}</span>
                  </div>
                  <div className="flex justify-between items-center text-sm pt-1">
                    <span className="font-semibold text-slate-900">Outstanding After Payment</span>
                    <span className={`font-bold ${viewReceipt.outstandingAfter > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{formatCurrency(viewReceipt.outstandingAfter)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 4: Drawer Actions */}
            <div className="flex gap-3 pt-4 border-t border-slate-200">
              <ActionButton className="flex-1 bg-brand-primary hover:bg-brand-secondary transition-colors text-white" icon={<Download className="w-4 h-4" />} onClick={() => generatePDF(viewReceipt)}>
                Download Receipt
              </ActionButton>
              <ActionButton variant="secondary" className="flex-1 border-brand-primary text-brand-primary hover:bg-brand-light transition-colors" icon={<Printer className="w-4 h-4" />} onClick={() => generatePDF(viewReceipt, false)}>
                Print Receipt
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
