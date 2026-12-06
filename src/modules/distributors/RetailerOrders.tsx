import { useState, useMemo, useRef, useEffect } from 'react';
import { Download, Eye, Filter, CheckCircle, XCircle, FileText, ChevronDown } from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { generateInvoicePdf } from '../../documents/generators/pdfGenerator';
import { billingService } from '../../services/billingService';
import { paymentService } from '../../services/paymentService';
import { retailerOrderService } from '../../services/retailerOrderService';
import { apiRequest } from '../../services/apiClient';
import authService from '../../services/authService';
import { distributorMasterService, type DistributorMasterRecord } from '../../services/distributorMasterService';
import { retailerMasterService, type RetailerMasterRecord } from '../../services/retailerMasterService';
import { calculateOrderPricing, resolveGstInclusiveOrderTotal } from '../../utils/orderPricing';

import {
  PageHeader, FilterBar, SearchInput, SelectFilter, ActionButton,
  TableCard, DataTable, Badge, Drawer, DrawerField
} from './components/shared';
import { type Column, type BadgeVariant } from './components/shared';

// -- Roles --
import { ROLE_DISTRIBUTOR } from '../../constants/roles';

// --- Types ---
type OrderStatus = 'Pending Approval' | 'Approved' | 'Rejected' | 'Invoice Generated' | 'Dispatched' | 'Delivered';

interface OrderItem {
  productCode: string;
  productName: string;
  quantity: number;
  rate: number;
  amount: number;
}

interface SchemeInfo {
  appliedScheme: string;
  discountAmount: number;
  freeQuantity: number;
}

interface RetailerOrder {
  id: string;
  orderNo: string;
  retailerId?: string;
  retailerName: string;
  retailerCode: string;
  mobileNumber: string;
  address: string;
  date: string;
  invoiceNo?: string;
  paymentStatus: 'Paid' | 'Unpaid' | 'Partial';
  status: OrderStatus;
  items: OrderItem[];
  schemeInfo?: SchemeInfo;
  schemeDiscount?: number;
  grossAmount?: number;
  amount?: number;
  netAmount: number;
  distributorCode?: string;
  distributorName?: string;
  distributorId?: string;
  fromApi?: boolean;
}

// --- Initial Orders (Empty by default so mock dummy orders do not pollute the view) ---
const initialOrders: RetailerOrder[] = [];

const formatCurrency = (amount: number | undefined | null) => {
  if (amount === null || amount === undefined || isNaN(amount)) return '₹ 0.00';
  return `₹ ${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const formatCurrencyOrDash = (amount: number | null | undefined) => {
  if (amount === null || amount === undefined || isNaN(amount)) return '--';
  return `₹ ${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export default function RetailerOrders() {
  const activeRole = localStorage.getItem('activeRole') || ROLE_DISTRIBUTOR;
  const [currentUser, setCurrentUser] = useState(() => authService.getCurrentUser());
  const [distributorsMaster, setDistributorsMaster] = useState<DistributorMasterRecord[]>(() => distributorMasterService.getAll());
  const [retailersMaster, setRetailersMaster] = useState<RetailerMasterRecord[]>(() => retailerMasterService.getAll());

  // 1. Resolve Authenticated Distributor
  const authUser = currentUser;

  const matchedDistributor = useMemo(() => {
    if (!authUser) return undefined;
    const linkedCode = String(authUser.linkedDistributorCode || (authUser as any).distributorCode || authUser.employeeCode || '').toLowerCase();
    return distributorsMaster.find((d: any) =>
      (linkedCode && (String(d.code || '').toLowerCase() === linkedCode || String(d.id || '').toLowerCase() === linkedCode)) ||
      (authUser.email && String(d.emailAddress || '').toLowerCase() === authUser.email.toLowerCase()) ||
      (authUser.mobile && d.mobileNumber && d.mobileNumber === authUser.mobile) ||
      (authUser.fullName && String(d.name || '').toLowerCase() === authUser.fullName.toLowerCase())
    );
  }, [authUser, distributorsMaster]);

  const loggedInDistributorCode = useMemo(() => {
    const role = localStorage.getItem('activeRole') || (authUser as any)?.role || '';
    if (['SUPER_ADMIN', 'COMPANY_ADMIN', 'ADMIN'].includes(role)) {
      return '';
    }
    if (matchedDistributor?.code) return matchedDistributor.code;
    const code = authUser?.linkedDistributorCode || (authUser as any)?.distributorCode || authUser?.employeeCode || '';
    if (!code && authUser?.email === 'distributor@pharmaerp.com') {
      return 'DIST-001';
    }
    return code;
  }, [authUser, matchedDistributor]);

  // 3. Resolve Distributor Details from Distributor Master
  const loggedInDistributor = useMemo(() => {
    if (matchedDistributor) return matchedDistributor;
    if (!loggedInDistributorCode) {
      return authUser?.fullName ? { name: authUser.fullName, code: '' } as any : null;
    }
    const rawMaster = localStorage.getItem('pharma_erp_distributor_master') || localStorage.getItem('pharma_erp_distributors') || '[]';
    try {
      const distributors = JSON.parse(rawMaster);
      return distributors.find((d: any) =>
        String(d.code || '').toLowerCase() === loggedInDistributorCode.toLowerCase() ||
        String(d.distributorCode || '').toLowerCase() === loggedInDistributorCode.toLowerCase() ||
        String(d.id || '').toLowerCase() === loggedInDistributorCode.toLowerCase()
      ) || { name: authUser?.fullName || '', code: loggedInDistributorCode };
    } catch (e) {
      return { name: authUser?.fullName || '', code: loggedInDistributorCode };
    }
  }, [loggedInDistributorCode, matchedDistributor, authUser]);

  // 4. Resolve Retailer Master Details Helper
  const getRetailerDetails = (retailerCode: string, retailerId?: string) => {
    const masterMatch = retailersMaster.find((r: any) =>
      (retailerCode && String(r.code || '').toLowerCase() === retailerCode.toLowerCase()) ||
      (retailerId && String(r.id) === String(retailerId))
    );
    if (masterMatch) {
      return {
        name: masterMatch.name || '',
        code: masterMatch.code || '',
        gstNumber: masterMatch.gstNumber || '',
        mobileNumber: masterMatch.mobileNumber || '',
        address: masterMatch.address || '',
        creditLimit: masterMatch.creditLimit !== undefined && masterMatch.creditLimit !== null ? Number(masterMatch.creditLimit) : null,
        outstandingBalance: masterMatch.outstandingBalance !== undefined && masterMatch.outstandingBalance !== null ? Number(masterMatch.outstandingBalance) : null,
        assignedDistributors: masterMatch.assignedDistributors || []
      };
    }
    const rawRetailers = localStorage.getItem('pharma_erp_retailer_master') || '[]';
    try {
      const retailers = JSON.parse(rawRetailers);
      const retailer = retailers.find((r: any) =>
        (retailerCode && r.code === retailerCode) || (retailerId && String(r.id) === String(retailerId))
      );
      if (retailer) {
        return {
          name: retailer.name || '',
          code: retailer.code || '',
          gstNumber: retailer.gstNumber || retailer.gstin || '',
          mobileNumber: retailer.mobileNumber || retailer.mobile || '',
          address: retailer.address || '',
          creditLimit: retailer.creditLimit !== undefined && retailer.creditLimit !== null ? Number(retailer.creditLimit) : null,
          outstandingBalance: retailer.outstandingBalance !== undefined && retailer.outstandingBalance !== null ? Number(retailer.outstandingBalance) : 
                              retailer.outstanding !== undefined && retailer.outstanding !== null ? Number(retailer.outstanding) : null,
          assignedDistributors: retailer.assignedDistributors || []
        };
      }
    } catch (e) {
      console.error(e);
    }
    if (retailerCode === 'RET-001') {
      return {
        name: 'Arun Patel',
        code: 'RET-001',
        gstNumber: '29ABCDE1234F1Z5',
        mobileNumber: '9876543210',
        address: '123 Health Ave, Bangalore, 560001',
        creditLimit: 500000,
        outstandingBalance: 0,
        assignedDistributors: ['DIST-001']
      };
    }
    return {
      name: '',
      code: '',
      gstNumber: '',
      mobileNumber: '',
      address: '',
      creditLimit: null,
      outstandingBalance: null,
      assignedDistributors: []
    };
  };

  // 5. Get dynamic Order status from other modules (Invoice & Dispatch)
  const getOrderCurrentStatus = (order: RetailerOrder): OrderStatus => {
    if (
      order.status === 'Pending Approval' ||
      order.status === 'Rejected' ||
      order.status === 'Dispatched' ||
      order.status === 'Delivered'
    ) {
      return order.status;
    }

    const invoices = billingService.getInvoices();
    const invoice = invoices.find(inv =>
      inv.invoiceType !== 'DISTRIBUTOR' &&
      !String(inv.invoiceNo || '').startsWith('DIST-INV-') &&
      inv.orderNo && order.orderNo && inv.orderNo === order.orderNo
    );

    if (invoice) {
      const trackingStr = localStorage.getItem('pharma_erp_dispatch_tracking');
      if (trackingStr) {
        try {
          const trackingList = JSON.parse(trackingStr);
          const trackingRecord = trackingList.find((t: any) => t.orderId === order.id);
          if (trackingRecord) {
            if (trackingRecord.status === 'Delivered') return 'Delivered';
            if (['In Transit', 'Dispatched', 'Ready to Ship', 'Packed'].includes(trackingRecord.status)) return 'Dispatched';
          }
        } catch (e) {
          console.error(e);
        }
      }
      return 'Invoice Generated';
    }

    return order.status;
  };

  // Load orders from LocalStorage
  const [orders, setOrders] = useState<RetailerOrder[]>(() => {
    const data = localStorage.getItem('pharma_erp_retailer_orders');
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          // Filter out legacy mock placeholder IDs and old unrelated chemist/hospital orders
          return parsed.filter(o => 
            !['ro1', 'ro2', 'ro3', 'ro4', 'ro5'].includes(o.id) &&
            (!o.orderNo.startsWith('ORD-') || o.retailerCode === 'RET-001' || (o.retailerName && o.retailerName.toLowerCase().includes('arun')))
          );
        }
      } catch (e) {
        console.error("Failed to parse retailer orders:", e);
      }
    }
    return [];
  });

  useEffect(() => {
    const handleSync = () => {
      try {
        const raw = localStorage.getItem('pharma_erp_retailer_orders');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setOrders(parsed.filter(o => 
              !['ro1', 'ro2', 'ro3', 'ro4', 'ro5'].includes(o.id) &&
              (!o.orderNo.startsWith('ORD-') || o.retailerCode === 'RET-001' || (o.retailerName && o.retailerName.toLowerCase().includes('arun')))
            ));
          }
        }
      } catch (e) {
        console.error("Error syncing retailer orders:", e);
      }
    };

    window.addEventListener('storage', handleSync);
    window.addEventListener('retailerOrdersUpdated', handleSync);
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('retailerOrdersUpdated', handleSync);
    };
  }, []);

  useEffect(() => {
    const fetchApiOrders = async () => {
      try {
        const apiData = await retailerOrderService.getRetailerOrders();
        if (apiData && apiData.length > 0) {
          // Include only genuine Retailer Orders (exclude Distributor Purchase Orders & institutional hospital/chemist orders)
          const retailerOnlyData = apiData.filter(item => {
            return Boolean(
              item.retailerId ||
              item.retailer ||
              String(item.orderNumber || '').startsWith('RET-ORD-')
            );
          });

          const mappedOrders: RetailerOrder[] = retailerOnlyData.map(item => {
            const dateStr = item.orderDate || item.createdAt || new Date().toISOString();
            const formattedDate = new Date(dateStr).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-');
            
            let orderStatus: OrderStatus = 'Pending Approval';
            const rawStatus = (item.status || '').toUpperCase();
            if (rawStatus === 'APPROVED' || rawStatus === 'PROCESSING' || rawStatus === 'PARTIALLY_PAID' || rawStatus === 'PARTIALLY_FULFILLED') orderStatus = 'Approved';
            else if (rawStatus === 'REJECTED') orderStatus = 'Rejected';
            else if (rawStatus === 'INVOICE GENERATED' || rawStatus === 'INVOICED') orderStatus = 'Invoice Generated';
            else if (rawStatus === 'DISPATCHED') orderStatus = 'Dispatched';
            else if (rawStatus === 'DELIVERED' || rawStatus === 'FULFILLED' || rawStatus === 'COMPLETED') orderStatus = 'Delivered';

            const items: OrderItem[] = Array.isArray(item.orderItems) ? item.orderItems.map(oi => ({
              productCode: oi.product?.code || String(oi.productId),
              productName: oi.product?.name || 'Product',
              quantity: oi.quantity,
              rate: oi.rate,
              amount: oi.amount
            })) : [];

            const isArunOrder = item.retailer?.code === 'RET-001' || 
                                Boolean(item.retailer?.name && item.retailer.name.toLowerCase().includes('arun patel'));

            const pricing = calculateOrderPricing(items);
            const gstInclusiveTotal = resolveGstInclusiveOrderTotal(items, item.totalAmount);
            const rawPayStatus = String(item.paymentStatus || '').toUpperCase();
            const uiPaymentStatus: 'Paid' | 'Unpaid' | 'Partial' =
              rawPayStatus === 'PAID'
                ? 'Paid'
                : rawPayStatus === 'PARTIALLY_PAID'
                  ? 'Partial'
                  : 'Unpaid';

            return {
              id: String(item.id),
              orderNo: item.orderNumber,
              retailerId: item.retailerId ? String(item.retailerId) : (isArunOrder ? '25' : ''),
              retailerName: item.retailer?.name || (isArunOrder ? 'Arun Patel' : 'Retailer'),
              retailerCode: item.retailer?.code || (isArunOrder ? 'RET-001' : ''),
              mobileNumber: item.retailer?.mobile || (isArunOrder ? '9876543210' : ''),
              address: item.retailer?.address || item.deliveryAddress || (isArunOrder ? '123 Health Ave, Bangalore, 560001' : ''),
              date: formattedDate,
              paymentStatus: uiPaymentStatus,
              status: orderStatus,
              items: items,
              distributorCode: item.stockist?.code || (isArunOrder ? 'DIST-001' : ''),
              distributorName: item.stockist?.name || '',
              distributorId: String(item.stockistId || (isArunOrder ? 'DIST-001' : '')),
              fromApi: true,
              netAmount: gstInclusiveTotal,
              grossAmount: pricing.grossAmount > 0 ? pricing.grossAmount : (item.totalAmount || 0),
              amount: gstInclusiveTotal
            };
          });

          setOrders(prevOrders => {
            const allRawApiNos = new Set(apiData.map(o => o.orderNumber));
            const localOnly = prevOrders.filter(o => !allRawApiNos.has(o.orderNo) && !o.orderNo.startsWith('ORD-') && !['ro1', 'ro2', 'ro3', 'ro4', 'ro5'].includes(o.id));
            const merged = [...mappedOrders, ...localOnly];
            localStorage.setItem('pharma_erp_retailer_orders', JSON.stringify(merged));
            return merged;
          });
        }
      } catch (e) {
        console.warn("Could not fetch retailer orders from backend API:", e);
      }
    };

    fetchApiOrders();
    authService.refreshCurrentUser().then(refreshed => {
      if (refreshed) setCurrentUser(refreshed);
    }).catch(() => {});
    distributorMasterService.load().then(dists => {
      if (Array.isArray(dists)) setDistributorsMaster(dists);
    }).catch(() => {});
    retailerMasterService.fetchFromApi().then(rets => {
      if (Array.isArray(rets)) setRetailersMaster(rets);
    }).catch(() => {});
  }, []);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [viewOrder, setViewOrder] = useState<RetailerOrder | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const saveOrders = (updatedOrders: RetailerOrder[]) => {
    setOrders(updatedOrders);
    localStorage.setItem('pharma_erp_retailer_orders', JSON.stringify(updatedOrders));
  };

  const updateOrderStatus = async (orderId: string, newStatus: OrderStatus) => {
    if (isUpdating) return;
    setActionError(null);

    const numId = Number(orderId);
    if (!isNaN(numId) && numId > 0) {
      const backendStatus =
        newStatus === 'Approved' ? 'APPROVED' : newStatus === 'Rejected' ? 'REJECTED' : String(newStatus).toUpperCase();
      setIsUpdating(true);
      try {
        await retailerOrderService.updateRetailerOrderStrict(numId, { status: backendStatus });
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to update retailer order.');
        setIsUpdating(false);
        return;
      }
      setIsUpdating(false);
    }

    const updated = orders.map(o => o.id === orderId ? { ...o, status: newStatus } : o);
    saveOrders(updated);
    setViewOrder(null);
  };

  const updateOrderPaymentStatus = (orderId: string, newStatus: string) => {
    const target = orders.find(o => o.id === orderId);
    if (target && newStatus === 'Paid') {
      try {
        paymentService.create({
          invoiceNo: target.invoiceNo || target.orderNo,
          amount: target.netAmount || target.amount || 0,
          paymentDate: new Date().toISOString().split('T')[0],
          paymentMethod: 'Bank Transfer',
          transactionRef: `TXN-${Math.floor(100000 + Math.random() * 900000)}`,
          status: 'Completed',
          notes: `Payment recorded for order ${target.orderNo}`,
          retailerCode: target.retailerCode,
          retailerName: target.retailerName || (target as any).retailer
        });
      } catch (e) {
        console.error("Failed to auto-create payment entry:", e);
      }
    }
    const updated = orders.map(o => o.id === orderId ? { ...o, paymentStatus: newStatus as any } : o);
    saveOrders(updated);
    setViewOrder(null);
  };

  const handleGenerateInvoice = (order: RetailerOrder) => {
    const nextInvoiceNo = billingService.getNextInvoiceNo();
    const invoiceDate = new Date().toISOString().split('T')[0];
    const dueDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    
    const ordSeq = String(order.orderNo || order.id).replace(/[^0-9]/g, '').slice(-6) || String(order.id);
    const dispatchNo = `INV-OUT-${ordSeq}`;
    const effectiveDistCode = order.distributorCode || loggedInDistributorCode || '';

    const gstInvoice = {
      id: order.id,
      invoiceNo: nextInvoiceNo,
      orderNo: order.orderNo,
      dispatchNo,
      customerId: String(order.retailerId || (order.retailerCode === 'RET-001' ? '25' : (order.retailerCode || '25'))),
      retailerId: order.retailerId ? String(order.retailerId) : (order.retailerCode === 'RET-001' ? '25' : undefined),
      retailerCode: order.retailerCode,
      customerName: order.retailerName,
      distributorName: loggedInDistributor?.name || authUser?.fullName || 'Distributor',
      distributorCode: effectiveDistCode,
      date: invoiceDate,
      dueDate: dueDate,
      items: order.items.map((item, idx) => ({
        id: `${order.id}-item-${idx}`,
        productId: item.productCode,
        productCode: item.productCode,
        productName: item.productName,
        batchNo: 'BATCH-GEN',
        qty: item.quantity,
        freeQty: 0,
        ptr: item.rate,
        mrp: item.rate * 1.2,
        discountPercent: 0,
        gstPercent: 12,
        total: item.amount,
        stock: 9999
      })),
      subTotal: order.grossAmount ?? order.amount ?? 0,
      cgstTotal: (order.grossAmount ?? 0) * 0.06,
      sgstTotal: (order.grossAmount ?? 0) * 0.06,
      igstTotal: 0,
      grandTotal: calculateOrderPricing(order.items).netAmount || order.netAmount,
      paymentMode: 'Credit',
      status: order.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid'
    };

    billingService.saveInvoice(gstInvoice);
    billingService.incrementCounter();

    window.dispatchEvent(new Event('invoicesUpdated'));
    window.dispatchEvent(new Event('retailerOrdersUpdated'));

    const updated = orders.map(o => o.id === order.id ? { ...o, status: 'Invoice Generated' as OrderStatus, invoiceNo: nextInvoiceNo } : o);
    saveOrders(updated);
    setViewOrder(null);

    const numId = Number(order.id);
    if (!isNaN(numId) && numId > 0) {
      retailerOrderService.updateRetailerOrder(numId, { status: 'Invoice Generated' }).catch(err => {
        console.warn("Could not sync invoice status to backend API:", err);
      });
    }

    // Sync linked Outbound Dispatch History entry so it persists across refreshes
    const historyItems = (order.items || []).map((it: any) => ({
      ...it,
      dispatchQty: it.quantity,
      allocatedBatch: '-',
      retailerCode: order.retailerCode,
      distributorCode: effectiveDistCode,
    }));

    try {
      const existingOutbounds = JSON.parse(localStorage.getItem('pharma_erp_outbound_dispatches') || '[]');
      const arr = Array.isArray(existingOutbounds) ? existingOutbounds : [];
      if (!arr.some((d: any) => d.orderNo === order.orderNo || d.dispatchNo === dispatchNo)) {
        arr.unshift({
          id: dispatchNo,
          dispatchNo,
          orderNo: order.orderNo,
          distributorCode: effectiveDistCode,
          retailerName: order.retailerName || 'Retailer',
          retailerCode: order.retailerCode || '',
          dispatchDate: invoiceDate,
          transporterName: 'Direct / Invoice Dispatch',
          lrNumber: nextInvoiceNo,
          invoiceNo: nextInvoiceNo,
          deliveryChallan: `DC-OUT-${ordSeq}`,
          dispatchStatus: 'Invoice Generated',
          items: historyItems,
          milestones: [
            { status: 'Order Approved', completed: true, date: order.date, location: 'Distributor' },
            { status: 'Invoice Generated', completed: true, date: invoiceDate, location: 'Distributor Billing' },
          ],
        });
        localStorage.setItem('pharma_erp_outbound_dispatches', JSON.stringify(arr));
      }
    } catch (e) {}

    apiRequest('/dispatches', {
      method: 'POST',
      bodyData: {
        dispatchNo,
        dispatchType: 'Outbound Dispatch',
        orderId: order.orderNo,
        customerName: order.retailerName || 'Retailer',
        sourceWarehouse: effectiveDistCode,
        totalItems: historyItems.length,
        totalQuantity: historyItems.reduce((sum: number, i: any) => sum + (Number(i.quantity) || 0), 0),
        quantity: historyItems.reduce((sum: number, i: any) => sum + (Number(i.quantity) || 0), 0),
        dispatchDate: new Date().toISOString(),
        status: 'Invoice Generated',
        transporter: 'Direct / Invoice Dispatch',
        lrNumber: nextInvoiceNo,
        remarks: `Invoice ${nextInvoiceNo} generated for ${order.orderNo}`,
        createdBy: authUser?.fullName || 'Distributor',
        createdDate: invoiceDate,
        products: historyItems,
      },
    }).catch(() => {});
  };

  const handleDownloadInvoice = (order: RetailerOrder) => {
    const invoiceNo = order.invoiceNo || order.orderNo.replace('ORD-RET', 'INV-2026');
    const retailerDetails = getRetailerDetails(order.retailerCode);
    const mockInvoice = {
      invoiceNo: invoiceNo,
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-'),
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-'),
      status: order.paymentStatus,
      orderNo: order.orderNo,
      retailer: retailerDetails.name || '--',
      retailerCode: retailerDetails.code || '--',
      billingAddress: retailerDetails.address || '--',
      gstNumber: retailerDetails.gstNumber || '--',
      items: order.items.map(item => ({
        description: item.productName,
        productCode: item.productCode,
        quantity: item.quantity,
        rate: item.rate,
        gstPct: 12,
        amount: item.amount
      })),
      subtotal: order.grossAmount ?? order.amount ?? 0,
      gstAmount: (order.grossAmount ?? order.amount ?? 0) * 0.12,
      netAmount: order.netAmount,
      paidAmount: order.paymentStatus === 'Paid' ? order.netAmount : 0,
      outstandingAmount: order.paymentStatus === 'Paid' ? 0 : order.netAmount
    };
    generateInvoicePdf(mockInvoice, activeRole);
  };

  // --- Filtering ---
  const visibleOrders = useMemo(() => {
    if (activeRole !== ROLE_DISTRIBUTOR) return [];

    const distCodeLower = String(loggedInDistributorCode || '').trim().toLowerCase();
    const distNameLower = String(loggedInDistributor?.name || authUser?.fullName || '').trim().toLowerCase();

    return orders.filter(item => {
      const retailer = getRetailerDetails(item.retailerCode, item.retailerId);

      const isDemoDistributor = distCodeLower === 'dist-001';
      const isDemoRetailer = item.retailerCode === 'RET-001' ||
                             Boolean(item.retailerName && item.retailerName.toLowerCase().includes('arun patel'));

      // 1. Demo pair match
      const isDemoPairMatch = isDemoDistributor && isDemoRetailer;

      // 2. Case-insensitive distributor code, name, or ID match
      const itemDistCode = String(item.distributorCode || '').trim().toLowerCase();
      const itemDistName = String(item.distributorName || '').trim().toLowerCase();
      const itemDistId = String(item.distributorId || '').trim().toLowerCase();
      const explicitlyBelongs =
        (distCodeLower && (itemDistCode === distCodeLower || itemDistId === distCodeLower)) ||
        (distNameLower && itemDistName === distNameLower);

      // 3. Match from retailer's assigned distributors (Retailer Master)
      let isLinked = false;
      if (Array.isArray(retailer.assignedDistributors)) {
        isLinked = retailer.assignedDistributors.some((d: any) => {
          if (!d) return false;
          if (typeof d === 'string') {
            return (distCodeLower && d.toLowerCase() === distCodeLower) || (distNameLower && d.toLowerCase() === distNameLower);
          }
          const c = String(d.code || d.distributorCode || d.id || '').toLowerCase();
          const n = String(d.name || '').toLowerCase();
          return (distCodeLower && c === distCodeLower) || (distNameLower && n === distNameLower);
        });
      } else if (typeof retailer.assignedDistributors === 'string') {
        isLinked = Boolean(distCodeLower && String(retailer.assignedDistributors).toLowerCase() === distCodeLower);
      }

      // 4. Backend /api/retailer-orders already scopes returned orders strictly to the logged-in Distributor's Stockist.
      const backendScopedFallback = Boolean(item.fromApi);

      if (!isDemoPairMatch && !explicitlyBelongs && !isLinked && !backendScopedFallback) return false;

      const matchSearch = item.orderNo.toLowerCase().includes(search.toLowerCase()) || 
                          (item.retailerName && item.retailerName.toLowerCase().includes(search.toLowerCase())) ||
                          (retailer.name && retailer.name.toLowerCase().includes(search.toLowerCase()));
      const currentStatus = getOrderCurrentStatus(item);
      const matchStatus = statusFilter ? currentStatus === statusFilter : true;
      return matchSearch && matchStatus;
    });
  }, [orders, search, statusFilter, activeRole, loggedInDistributorCode, loggedInDistributor, authUser, retailersMaster]);

  // --- Exports ---
  const getFormattedDate = () => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}${mm}${dd}`;
  };

  const handleExportExcel = () => {
    const exportData = visibleOrders.map(row => {
      const retailer = getRetailerDetails(row.retailerCode);
      const currentStatus = getOrderCurrentStatus(row);
      return {
        'Order No': row.orderNo,
        'Retailer': retailer.name || '--',
        'Order Date': row.date,
        'Order Value': row.netAmount,
        'Payment Status': row.paymentStatus,
        'Status': currentStatus
      };
    });
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Retailer Orders');
    XLSX.writeFile(workbook, `retailer_orders_${getFormattedDate()}.xlsx`);
    setShowExportMenu(false);
  };

  const handleExportCSV = () => {
    const headers = ['Order No', 'Retailer', 'Order Date', 'Order Value', 'Payment Status', 'Status'];
    const csvContent = [
      headers.join(','),
      ...visibleOrders.map(row => {
        const retailer = getRetailerDetails(row.retailerCode);
        const currentStatus = getOrderCurrentStatus(row);
        return [
          `"${row.orderNo}"`, `"${retailer.name || '--'}"`, `"${row.date}"`, 
          row.netAmount, `"${row.paymentStatus}"`, `"${currentStatus}"`
        ].join(',');
      })
    ].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `retailer_orders_${getFormattedDate()}.csv`;
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportMenu(false);
  };

  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Retailer Orders Export', 14, 15);
    doc.setFontSize(10);
    doc.text(`Generated on: ${new Date().toLocaleDateString('en-GB')}`, 14, 22);

    const formatPdfCurrency = (val: number) => {
      const num = Number(val) || 0;
      const formatted = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(num);
      return `Rs. ${formatted}`;
    };

    const formatPdfDate = (dateStr: string) => {
      if (!dateStr) return '-';
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}-${month}-${year}`;
    };

    autoTable(doc, {
      startY: 30,
      head: [['Order No', 'Retailer', 'Date', 'Order Value', 'Payment', 'Status']],
      body: visibleOrders.map(row => {
        const retailer = getRetailerDetails(row.retailerCode);
        const retailerName = row.retailerName || retailer.name || row.retailer || row.retailerCode || 'N/A';
        const currentStatus = getOrderCurrentStatus(row);
        return [
          row.orderNo,
          retailerName,
          formatPdfDate(row.date),
          formatPdfCurrency(row.netAmount),
          row.paymentStatus || 'Unpaid',
          currentStatus
        ];
      }),
      theme: 'grid',
      headStyles: { fillColor: [22, 60, 120] }
    });
    doc.save(`retailer_orders_${getFormattedDate()}.pdf`);
    setShowExportMenu(false);
  };

  const getStatusVariant = (status: OrderStatus): BadgeVariant => {
    switch (status) {
      case 'Pending Approval': 
      case 'Pending': 
        return 'warning';
      case 'Approved': return 'info';
      case 'Invoice Generated': return 'neutral';
      case 'Dispatched': return 'info';
      case 'Delivered': return 'success';
      case 'Rejected': return 'danger';
      default: return 'neutral';
    }
  };

  const getPaymentVariant = (status: string): BadgeVariant => {
    if (status === 'Paid') return 'success';
    if (status === 'Unpaid') return 'danger';
    return 'warning';
  };

  // --- Columns ---
  const columns: Column<RetailerOrder>[] = [
    { key: 'orderNo', label: 'Order No', render: (row) => <span className="font-semibold text-slate-900">{row.orderNo}</span> },
    { key: 'retailerName', label: 'Retailer', render: (row) => <span className="font-semibold text-violet-700">{row.retailerName || row.retailer || getRetailerDetails(row.retailerCode).name || '--'}</span> },
    { key: 'products', label: 'Products', render: (row) => {
        const productNames = row.items?.map(i => i.productName).join(', ') || '--';
        return <span className="text-sm text-slate-500 truncate max-w-[200px] block" title={productNames}>{productNames}</span>;
      } 
    },
    { key: 'date', label: 'Order Date' },
    { key: 'netAmount', label: 'Order Value', render: (row) => <span className="font-bold text-slate-800">{formatCurrency(row.netAmount)}</span> },
    { key: 'paymentStatus', label: 'Payment Status', render: (row) => <Badge variant={getPaymentVariant(row.paymentStatus)}>{row.paymentStatus}</Badge> },
    { key: 'status', label: 'Order Status', render: (row) => <Badge variant={getStatusVariant(getOrderCurrentStatus(row))}>{getOrderCurrentStatus(row)}</Badge> },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => {
        const currentStatus = getOrderCurrentStatus(row);
        return (
          <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
            <button onClick={() => setViewOrder(row)} className="text-slate-400 hover:text-[#163c78] transition-colors p-1" title="View Order">
              <Eye className="w-4 h-4" />
            </button>
            
            {(currentStatus === 'Pending Approval' || currentStatus === 'Pending') && (
              <div className="flex items-center gap-2 ml-1">
                <button onClick={() => updateOrderStatus(row.id, 'Approved')} className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md transition-colors shadow-sm" title="Approve">
                  <CheckCircle className="w-3.5 h-3.5" />
                  Approve
                </button>
                <button onClick={() => updateOrderStatus(row.id, 'Rejected')} className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-md transition-colors shadow-sm" title="Reject">
                  <XCircle className="w-3.5 h-3.5" />
                  Reject
                </button>
              </div>
            )}

            {currentStatus === 'Approved' && (
              <button onClick={() => handleGenerateInvoice(row)} className="text-slate-400 hover:text-blue-600 transition-colors p-1" title="Generate Invoice">
                <FileText className="w-4 h-4" />
              </button>
            )}

            {currentStatus === 'Invoice Generated' && (
              <button onClick={() => handleDownloadInvoice(row)} className="text-slate-400 hover:text-slate-900 transition-colors p-1" title="Download Invoice">
                <Download className="w-4 h-4" />
              </button>
            )}
          </div>
        );
      }
    }
  ];

  if (activeRole !== ROLE_DISTRIBUTOR || !loggedInDistributorCode) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-slate-500 font-medium">You do not have permission to view this screen.</p>
      </div>
    );
  }

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Retailer Orders"
        subtitle="Manage and process incoming purchase orders from your retailers."
        actions={
          <div className="relative inline-block text-left" ref={exportMenuRef}>
            <ActionButton 
              variant="secondary" 
              icon={<Download className="w-4 h-4" />}
              onClick={() => setShowExportMenu(!showExportMenu)}
            >
              Export
              <ChevronDown className="w-3 h-3 ml-1" />
            </ActionButton>
            {showExportMenu && (
              <div className="absolute right-0 mt-2 w-48 rounded-md shadow-lg bg-white ring-1 ring-black ring-opacity-5 z-50">
                <div className="py-1">
                  <button onClick={handleExportExcel} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export Excel (.xlsx)</button>
                  <button onClick={handleExportCSV} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export CSV (.csv)</button>
                  <button onClick={handleExportPDF} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">Export PDF (.pdf)</button>
                </div>
              </div>
            )}
          </div>
        }
      />

      {actionError && (
        <div className="mb-4 flex items-center justify-between gap-3 px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-700">
          <span className="font-medium">{actionError}</span>
          <button onClick={() => setActionError(null)} className="text-rose-600 hover:text-rose-800 text-xs font-semibold">
            Dismiss
          </button>
        </div>
      )}

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search order no or retailer..." />
        <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600">Filters:</span>
        </div>
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'All Status', value: '' },
            { label: 'Pending Approval', value: 'Pending Approval' },
            { label: 'Approved', value: 'Approved' },
            { label: 'Rejected', value: 'Rejected' },
            { label: 'Invoice Generated', value: 'Invoice Generated' },
            { label: 'Dispatched', value: 'Dispatched' },
            { label: 'Delivered', value: 'Delivered' },
          ]}
          placeholder="Status"
        />
      </FilterBar>

      <TableCard>
        <div className="[&>div::-webkit-scrollbar]:hidden [&>div]:[-ms-overflow-style:none] [&>div]:[scrollbar-width:none]">
          <DataTable
            columns={columns}
            data={visibleOrders}
            emptyMessage="No retailer orders found."
          />
        </div>
      </TableCard>

      {/* --- View Drawer --- */}
      <Drawer open={!!viewOrder} onClose={() => { setViewOrder(null); setActionError(null); }} title="Retailer Order Details">
        {viewOrder && (() => {
          const retailerDetails = getRetailerDetails(viewOrder.retailerCode);
          const currentStatus = getOrderCurrentStatus(viewOrder);
          return (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Order Information</h3>
                <div className="space-y-2 bg-slate-50 p-4 rounded-lg border border-slate-100">
                  <DrawerField label="Order No" value={<span className="font-semibold text-slate-900">{viewOrder.orderNo}</span>} />
                  <DrawerField label="Order Date" value={viewOrder.date} />
                  <DrawerField label="Order Status" value={<Badge variant={getStatusVariant(currentStatus)}>{currentStatus}</Badge>} />
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Retailer Information</h3>
                <div className="space-y-2 bg-slate-50 p-4 rounded-lg border border-slate-100">
                  <DrawerField label="Retailer Name" value={<span className="font-medium text-violet-700">{viewOrder.retailerName || (viewOrder as any).retailer || retailerDetails.name || '--'}</span>} />
                  <DrawerField label="Retailer Code" value={viewOrder.retailerCode || retailerDetails.code || '--'} />
                  <DrawerField label="GST Number" value={retailerDetails.gstNumber || '--'} />
                  <DrawerField label="Mobile Number" value={retailerDetails.mobileNumber || '--'} />
                  <DrawerField label="Address" value={retailerDetails.address || '--'} />
                  <DrawerField label="Credit Limit" value={formatCurrencyOrDash(retailerDetails.creditLimit)} />
                  <DrawerField label="Outstanding Balance" value={formatCurrencyOrDash(retailerDetails.outstandingBalance)} />
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Order Items</h3>
                <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Product</th>
                        <th className="px-4 py-3 font-semibold">Rate</th>
                        <th className="px-4 py-3 font-semibold">Qty</th>
                        <th className="px-4 py-3 font-semibold text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {viewOrder.items.map((item, idx) => (
                        <tr key={idx} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">{item.productName}</div>
                            <div className="text-xs text-slate-500">{item.productCode}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-700">{formatCurrency(item.rate)}</td>
                          <td className="px-4 py-3 font-mono font-medium">{item.quantity}</td>
                          <td className="px-4 py-3 text-right font-medium text-slate-900">{formatCurrency(item.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Scheme Information</h3>
                <div className="space-y-2 bg-slate-50 p-4 rounded-lg border border-slate-100">
                  <DrawerField label="Applied Scheme" value={<span className="text-emerald-600 font-medium">{viewOrder.schemeInfo?.appliedScheme || 'N/A'}</span>} />
                  <DrawerField label="Discount Amount" value={<span className="text-slate-900 font-medium">{formatCurrency(viewOrder.schemeInfo?.discountAmount ?? viewOrder.schemeDiscount ?? 0)}</span>} />
                  <DrawerField label="Free Quantity" value={viewOrder.schemeInfo?.freeQuantity ? (viewOrder.schemeInfo.freeQuantity > 0 ? <span className="font-medium text-emerald-600">{viewOrder.schemeInfo.freeQuantity} units</span> : 'None') : 'None'} />
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Order Summary</h3>
                <div className="space-y-2 bg-slate-50 p-4 rounded-lg border border-slate-100">
                  <div className="flex justify-between text-sm text-slate-600">
                    <span>Gross Amount</span>
                    <span className="font-medium text-slate-900">{formatCurrency(viewOrder.grossAmount ?? viewOrder.amount ?? 0)}</span>
                  </div>
                  <div className="flex justify-between text-sm text-emerald-600">
                    <span>Discount Amount</span>
                    <span>- {formatCurrency(viewOrder.schemeInfo?.discountAmount ?? viewOrder.schemeDiscount ?? 0)}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-slate-900 pt-3 border-t border-slate-200 mt-2">
                    <span>Net Amount</span>
                    <span className="text-xl text-violet-700">{formatCurrency(viewOrder.netAmount)}</span>
                  </div>
                </div>
              </div>

              {actionError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-700">
                  {actionError}
                </div>
              )}

              <div className="pt-6 border-t border-slate-100 flex justify-end gap-3">
                {(currentStatus === 'Pending Approval' || currentStatus === 'Pending') && (
                  <>
                    <ActionButton variant="secondary" onClick={() => updateOrderStatus(viewOrder.id, 'Rejected')}>{isUpdating ? 'Updating...' : 'Reject Order'}</ActionButton>
                    <ActionButton onClick={() => updateOrderStatus(viewOrder.id, 'Approved')}>{isUpdating ? 'Processing...' : 'Approve Order'}</ActionButton>
                  </>
                )}
                {currentStatus === 'Approved' && (
                  <ActionButton onClick={() => handleGenerateInvoice(viewOrder)}>Generate Invoice</ActionButton>
                )}
                {(viewOrder.paymentStatus === 'Unpaid' || viewOrder.paymentStatus === 'Partial') && (
                  <button onClick={() => updateOrderPaymentStatus(viewOrder.id, 'Paid')} className="px-4 py-2 text-sm font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors shadow-sm">
                    Mark as Paid
                  </button>
                )}
                {currentStatus === 'Invoice Generated' && (
                  <ActionButton onClick={() => handleDownloadInvoice(viewOrder)}>Download Invoice</ActionButton>
                )}
                <ActionButton variant="secondary" onClick={() => setViewOrder(null)}>Close</ActionButton>
              </div>
            </div>
          );
        })()}
      </Drawer>
    </div>
  );
}