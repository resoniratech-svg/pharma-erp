import { useState, useEffect, useMemo } from 'react';
import { Eye, CheckCircle, XCircle, PauseCircle, Clock, CheckCircle2, IndianRupee, FileText, Download } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { applyInvoiceTemplate } from '../../documents/templates/InvoiceTemplate';
import { billingService, type GSTInvoice } from '../../services/billingService';
import { calculateOrderPricing } from '../../utils/orderPricing';
import {
  PageHeader,
  FilterBar,
  SearchInput,
  SelectFilter,
  SummaryCard,
  TableCard,
  DataTable,
  Badge,
  ActionButton,
  Drawer,
  DrawerField,
  type Column
} from './components/shared';
import { inventoryService } from '../../services/inventoryService';
import { distributorOrderApprovalService } from '../../services/distributorOrderApprovalService';
import { orderService } from '../../services/orderService';
import { apiRequest } from '../../services/apiClient';

// --- Types ---
type OrderStatus = 'Draft' | 'Pending' | 'Approved' | 'Rejected' | 'Processing' | 'Partially Fulfilled' | 'Dispatched' | 'Invoice Generated' | 'Fulfilled' | 'Cancelled' | 'On Hold' | 'Partially Paid';

interface OrderItem {
  id?: string;
  productCode: string;
  productName: string;
  packType: string;
  ptr: number;
  scheme: string;
  quantity: number;
  amount: number;
}

interface OrderData {
  id: string;
  orderNo: string;
  stockistId?: number;
  distributorName: string;
  distributorCode: string;
  date: string;
  expectedDeliveryDate: string;
  status: OrderStatus;
  paymentStatus?: 'Unpaid' | 'Partially Paid' | 'Paid';
  paidAmount?: number;
  items: OrderItem[];
  deliveryLocation: string;
  warehouse: string;
  remarks: string;
  amountPaid?: number;
}

interface OutstandingRecord {
  id: string;
  distributorName: string;
  distributorCode: string;
  contactPerson: string;
  mobile: string;
  gstin: string;
  creditLimit: number;
  usedCredit: number;
  availableCredit: number;
  totalOutstanding: number;
  overdueAmount: number;
  maxAging: number;
  status: string;
}

const formatCurrency = (amount: number) => `₹ ${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const getDDMMYYYY = (date: Date) => {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}-${m}-${y}`;
};

const parseOrderDate = (dStr: string) => {
  if (!dStr) return 0;
  if (dStr.match(/^\d{2}-\d{2}-\d{4}$/)) {
    const [day, month, year] = dStr.split('-');
    return new Date(`${year}-${month}-${day}`).getTime();
  }
  return new Date(dStr).getTime();
};

export default function DistributorOrders() {
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [billingInvoices, setBillingInvoices] = useState<GSTInvoice[]>(() => billingService.getInvoices());
  const [outstandingRecords, setOutstandingRecords] = useState<OutstandingRecord[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const reloadAll = async () => {
    const [, loadedOrders, loadedInvs] = await Promise.all([
      inventoryService.loadInventory().catch(() => []),
      orderService.loadOrders(),
      billingService.loadInvoices().catch(() => billingService.getInvoices()),
    ]);
    const nonDraft = loadedOrders.filter((o: any) => o.status !== 'Draft' && o.isDistributorOrder !== false);
    nonDraft.sort((a: any, b: any) => parseOrderDate(b.date) - parseOrderDate(a.date));
    setOrders(nonDraft);
    if (Array.isArray(loadedInvs)) setBillingInvoices(loadedInvs);
  };

  useEffect(() => {
    reloadAll();
    
    const savedOutstanding = localStorage.getItem("pharma_erp_outstanding_records");
    if (savedOutstanding) {
      setOutstandingRecords(JSON.parse(savedOutstanding));
    }

    const onSync = () => { reloadAll(); };
    window.addEventListener('retailerOrdersUpdated', onSync);
    window.addEventListener('invoicesUpdated', onSync);
    return () => {
      window.removeEventListener('retailerOrdersUpdated', onSync);
      window.removeEventListener('invoicesUpdated', onSync);
    };
  }, []);

  const [search, setSearch] = useState('');
  const [distributorFilter, setDistributorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [dateRange, setDateRange] = useState('');
  
  const [viewOrder, setViewOrder] = useState<OrderData | null>(null);
  const [approvalRemarks, setApprovalRemarks] = useState('');
  const [remarksError, setRemarksError] = useState('');
  const [paymentType, setPaymentType] = useState('UPI');
  const [amountPaid, setAmountPaid] = useState<number | ''>('');

  const distributorOptions = useMemo(() => {
    const unique = Array.from(new Set(orders.map(o => o.distributorName)));
    return unique.map(name => ({ label: name, value: name }));
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter(order => {
      const searchLower = search.toLowerCase();
      const matchSearch = order.orderNo.toLowerCase().includes(searchLower) || order.distributorName.toLowerCase().includes(searchLower);
      const matchDistributor = distributorFilter ? order.distributorName === distributorFilter : true;
      const matchStatus = statusFilter ? order.status === statusFilter : true;
      
      const distInfo = distributorOrderApprovalService.getDistributorInfo(order.distributorCode);
      const matchPayment = paymentFilter ? (distInfo?.paymentType === paymentFilter) : true;
      
      const matchDate = dateRange ? order.date === getDDMMYYYY(new Date(dateRange)) : true;
      
      return matchSearch && matchDistributor && matchStatus && matchPayment && matchDate;
    });
  }, [orders, search, distributorFilter, statusFilter, paymentFilter, dateRange]);

  const getStatusVariant = (status: string) => {
    switch (status) {
      case 'Approved':
      case 'Processing':
      case 'Partially Fulfilled':
      case 'Dispatched':
      case 'Invoice Generated':
      case 'Fulfilled':
        return 'success';
      case 'Pending': 
        return 'warning';
      case 'On Hold': 
        return 'info';
      case 'Rejected':
      case 'Cancelled':
        return 'danger';
      default: 
        return 'neutral';
    }
  };

  const getOrderGrandTotal = (row: OrderData) => {
    return calculateOrderPricing(row.items).netAmount;
  };

  const findInvoiceForOrder = (row: OrderData) =>
    billingInvoices.find(
      inv =>
        inv.orderNo === row.orderNo ||
        (inv.invoiceType === 'DISTRIBUTOR' && String(inv.id) === String(row.id))
    );

  const handleGenerateAndDispatchInvoice = async (order: OrderData) => {
    if (isUpdating) return;
    if (order.paymentStatus !== 'Paid') {
      setActionError('Distributor must complete payment before generating invoice / dispatching.');
      return;
    }
    setActionError(null);
    setIsUpdating(true);
    try {
      const numericId = String(order.id).replace(/\D/g, '');
      if (numericId) {
        await apiRequest(`/retailer-orders/${numericId}`, {
          method: 'PUT',
          bodyData: { status: 'INVOICE GENERATED' },
        });
      }

      const fin = getFinancialSummary(order.items);
      const seq = String(order.orderNo || order.id).replace(/[^0-9]/g, '').slice(-6) || String(order.id);
      const existingInv = findInvoiceForOrder(order);
      const invoiceNo = existingInv?.invoiceNo || `DIST-INV-${new Date().getFullYear()}-${seq}`;
      const todayStr = new Date().toISOString().split('T')[0];
      const dueDateStr = new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0];
      const distInfo = distributorOrderApprovalService.getDistributorInfo(order.distributorCode || '', order.distributorName);

      billingService.saveInvoice({
        id: String(order.id),
        invoiceNo,
        invoiceType: 'DISTRIBUTOR',
        orderNo: order.orderNo,
        dispatchNo: `DSP-DIST-${seq}`,
        customerId: String(order.stockistId || order.distributorCode || ''),
        stockistId: order.stockistId ? String(order.stockistId) : undefined,
        customerName: order.distributorName || distInfo?.name || 'Distributor',
        distributorName: order.distributorName || distInfo?.name || 'Distributor',
        distributorCode: order.distributorCode || distInfo?.code || '',
        date: todayStr,
        dueDate: dueDateStr,
        items: (order.items || []).map((it, idx) => ({
          id: `${order.id}-item-${idx}`,
          productId: it.productCode,
          productCode: it.productCode,
          productName: it.productName,
          batchNo: 'BATCH-WH',
          qty: it.quantity,
          freeQty: 0,
          ptr: it.ptr,
          mrp: Math.round(it.ptr * 1.2 * 100) / 100,
          discountPercent: it.scheme === '5% Off' ? 5 : 0,
          gstPercent: 12,
          total: Math.round(it.amount * 1.12 * 100) / 100,
          stock: 9999,
        })),
        subTotal: Math.round((fin.subtotal - fin.schemeDiscount) * 100) / 100,
        cgstTotal: Math.round((fin.gstAmount / 2) * 100) / 100,
        sgstTotal: Math.round((fin.gstAmount / 2) * 100) / 100,
        igstTotal: 0,
        grandTotal: Math.round(fin.grandTotal * 100) / 100,
        paymentMode: 'UPI',
        status: 'Paid',
      });

      window.dispatchEvent(new Event('invoicesUpdated'));
      window.dispatchEvent(new Event('retailerOrdersUpdated'));
      await reloadAll();
      setViewOrder(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to generate distributor invoice.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDownloadDistributorInvoice = (row: OrderData) => {
    const matchedInv = findInvoiceForOrder(row);
    const fin = getFinancialSummary(row.items);
    const seq = String(row.orderNo || row.id).replace(/[^0-9]/g, '').slice(-6) || String(row.id);
    const invoiceNo = matchedInv?.invoiceNo || `DIST-INV-${new Date().getFullYear()}-${seq}`;
    const doc = new jsPDF();
    applyInvoiceTemplate(
      doc,
      {
        invoiceNo,
        orderNo: row.orderNo,
        dispatchNo: matchedInv?.dispatchNo || `DSP-DIST-${seq}`,
        date: matchedInv?.date || row.date,
        dueDate: matchedInv?.dueDate || row.expectedDeliveryDate || row.date,
        distributorName: 'MJ Healthcare Pvt. Ltd.',
        retailer: row.distributorName,
        retailerCode: row.distributorCode,
        billingAddress: row.deliveryLocation || '',
        subtotal: matchedInv?.subTotal ?? Math.round((fin.subtotal - fin.schemeDiscount) * 100) / 100,
        gstAmount: matchedInv
          ? (matchedInv.cgstTotal || 0) + (matchedInv.sgstTotal || 0) + (matchedInv.igstTotal || 0)
          : Math.round(fin.gstAmount * 100) / 100,
        amount: matchedInv?.grandTotal ?? Math.round(fin.grandTotal * 100) / 100,
        status: row.paymentStatus === 'Paid' || matchedInv?.status?.toUpperCase() === 'PAID' ? 'Paid' : 'Unpaid',
        items: (matchedInv?.items && matchedInv.items.length > 0 ? matchedInv.items : row.items).map((it: any) => ({
          productName: it.productName,
          productCode: it.productCode,
          batchNumber: it.batchNo || '-',
          quantity: it.qty ?? it.quantity ?? 1,
          unitPrice: it.ptr ?? it.unitPrice ?? 0,
          gstPct: it.gstPercent ?? 12,
          lineAmount: it.total ?? it.amount ?? 0,
        })),
      },
      'ROLE_DISTRIBUTOR'
    );
    doc.save(`${invoiceNo}.pdf`);
  };

  const columns: Column<OrderData>[] = [
    { key: 'orderNo', label: 'Order No', render: (row) => <span className="font-semibold text-slate-900">{row.orderNo}</span> },
    { key: 'date', label: 'Order Date' },
    { key: 'distributorName', label: 'Distributor Name', render: (row) => <span className="font-medium text-slate-800">{row.distributorName}</span> },
    { key: 'orderValue', label: 'Order Value (Inc. GST)', render: (row) => <span className="font-semibold text-emerald-600">{formatCurrency(getOrderGrandTotal(row))}</span> },
    {
      key: 'paymentStatus',
      label: 'Payment',
      render: (row) => {
        const pay = row.paymentStatus || 'Unpaid';
        return (
          <Badge variant={pay === 'Paid' ? 'success' : pay === 'Partially Paid' ? 'info' : 'warning'}>
            {pay}
          </Badge>
        );
      }
    },
    { key: 'status', label: 'Order Status', render: (row) => <Badge variant={getStatusVariant(row.status) as any}>{row.status}</Badge> },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => {
        const hasInv = Boolean(findInvoiceForOrder(row)) || ['Invoice Generated', 'Dispatched', 'Fulfilled'].includes(row.status);
        return (
          <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
            <button onClick={() => setViewOrder(row)} className="text-slate-400 hover:text-[#163c78] transition-colors p-1" title="View">
              <Eye className="w-4 h-4" />
            </button>
            {row.status === 'Approved' && row.paymentStatus === 'Paid' && !hasInv && (
              <button
                type="button"
                onClick={() => handleGenerateAndDispatchInvoice(row)}
                className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#163c78] hover:bg-[#0c1f3d] rounded-md transition-colors shadow-sm"
                title="Generate Invoice"
              >
                <FileText className="w-3.5 h-3.5" />
                Generate Invoice
              </button>
            )}
            {hasInv && (
              <button
                type="button"
                onClick={() => handleDownloadDistributorInvoice(row)}
                className="text-slate-500 hover:text-[#163c78] transition-colors p-1"
                title="Download Invoice PDF"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
          </div>
        );
      }
    }
  ];

  const productColumns: Column<OrderItem>[] = [
    { key: 'productName', label: 'Product' },
    { key: 'productCode', label: 'Code' },
    { key: 'quantity', label: 'Quantity' },
    { key: 'ptr', label: 'PTR', render: (row) => formatCurrency(row.ptr) },
    { key: 'scheme', label: 'Scheme' },
    { key: 'amount', label: 'Amount', render: (row) => formatCurrency(row.amount) },
  ];

  const summary = useMemo(() => {
    const today = getDDMMYYYY(new Date());
    const pendingOrders = orders.filter(o => o.status === 'Pending');
    
    return {
      pendingCount: pendingOrders.length,
      approvedCount: orders.filter(o => ['Approved', 'Processing', 'Partially Fulfilled', 'Dispatched', 'Invoice Generated', 'Fulfilled', 'Partially Paid'].includes(o.status)).length,
      rejectedCount: orders.filter(o => ['Rejected', 'Cancelled'].includes(o.status)).length,
      pendingValue: pendingOrders.reduce((sum, o) => sum + getOrderGrandTotal(o), 0)
    };
  }, [orders]);

  const currentDistributor = viewOrder ? distributorOrderApprovalService.getDistributorInfo(viewOrder.distributorCode || '', viewOrder.distributorName) : null;
  const currentOutstandingAmount = viewOrder ? distributorOrderApprovalService.getDistributorOutstanding(viewOrder.distributorCode) : 0;
  const currentValidation = viewOrder ? distributorOrderApprovalService.validateOrderForApproval(viewOrder) : null;

  const getFinancialSummary = (items: OrderItem[]) => {
    const grossAmount = items.reduce((sum, i) => sum + i.amount, 0);
    const schemeDiscount = items.reduce((sum, i) => i.scheme === '5% Off' ? sum + (i.amount * 0.05) : sum, 0);
    const afterDiscount = grossAmount - schemeDiscount;
    const gstAmount = afterDiscount * 0.12; 
    const grandTotal = afterDiscount + gstAmount;
    return { subtotal: grossAmount, schemeDiscount, gstAmount, grandTotal };
  };

  const getInventoryStatus = (items: OrderItem[]) => {
    if (!items || items.length === 0) return { status: 'Out of Stock', available: 0, reserved: 0 };
    
    let allAvailable = true;
    let anyAvailable = false;
    let totalAvailable = 0;
    let totalRequested = 0;

    items.forEach(item => {
      const records = inventoryService.getByProduct(item.productCode);
      const stock = records.reduce((sum, r) => sum + (r.availableQty || 0), 0);
      
      totalAvailable += stock;
      totalRequested += item.quantity;
      
      if (stock >= item.quantity) {
        anyAvailable = true;
      } else if (stock > 0) {
        anyAvailable = true;
        allAvailable = false;
      } else {
        allAvailable = false;
      }
    });

    return {
      status: allAvailable ? 'Available' : anyAvailable ? 'Partial' : 'Out of Stock',
      available: totalAvailable,
      reserved: totalRequested
    };
  };

  const handleUpdateStatus = async (newStatus: OrderStatus) => {
    if (!viewOrder || isUpdating) return;
    setActionError(null);
    setRemarksError('');

    const numericId = String(viewOrder.id).replace(/\D/g, '');
    let finalStatus = newStatus;

    if (numericId) {
      let backendStatus = 'PENDING';

      if (newStatus === 'Approved') {
        finalStatus = 'Approved';
        backendStatus = 'APPROVED';
      }
      else if (newStatus === 'Rejected') backendStatus = 'REJECTED';
      else if (newStatus === 'On Hold') backendStatus = 'ON_HOLD';

      setIsUpdating(true);
      try {
        await apiRequest(`/retailer-orders/${numericId}`, {
          method: 'PUT',
          bodyData: { status: backendStatus, remarks: approvalRemarks || undefined }
        });
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to update order status.');
        setIsUpdating(false);
        return;
      }
    }

    try {
      const savedOrders = localStorage.getItem("pharma_erp_orders");
      if (savedOrders) {
        let allOrders = JSON.parse(savedOrders) as OrderData[];
        allOrders = allOrders.map(o => o.id === viewOrder.id ? {
          ...o,
          status: finalStatus,
          remarks: approvalRemarks,
          paymentType: (finalStatus === 'Approved' || finalStatus === 'Partially Paid') ? paymentType : undefined,
          amountPaid: (finalStatus === 'Approved' || finalStatus === 'Partially Paid') ? ((o.amountPaid || 0) + (Number(amountPaid) || 0)) : undefined
        } : o);

        localStorage.setItem("pharma_erp_orders", JSON.stringify(allOrders));
      }

      if (finalStatus === 'Approved' || finalStatus === 'Partially Paid') {
        distributorOrderApprovalService.updateOutstanding(viewOrder);
        const updatedOut = localStorage.getItem("pharma_erp_outstanding_records");
        if (updatedOut) {
          setOutstandingRecords(JSON.parse(updatedOut));
        }
      }

      const [, refreshedOrders] = await Promise.all([
        inventoryService.loadInventory().catch(() => []),
        orderService.loadOrders(),
      ]);
      const nonDraft = refreshedOrders.filter((o: any) => o.status !== 'Draft' && o.isDistributorOrder !== false);
      nonDraft.sort((a: any, b: any) => parseOrderDate(b.date) - parseOrderDate(a.date));
      setOrders(nonDraft);

      setViewOrder(null);
      setApprovalRemarks('');
      setRemarksError('');
      setPaymentType('UPI');
      setAmountPaid('');
    } finally {
      setIsUpdating(false);
    }
  };

  const currentFinancials = viewOrder ? getFinancialSummary(viewOrder.items) : null;
  const currentInventory = viewOrder ? getInventoryStatus(viewOrder.items) : null;

  useEffect(() => {
    if (viewOrder) {
      setAmountPaid(0);
    }
  }, [viewOrder]);

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Distributor Orders"
        subtitle="Review, validate and approve distributor purchase orders."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
        <SummaryCard title="Pending Orders" value={summary.pendingCount.toString()} icon={<Clock className="w-5 h-5 text-amber-600" />} colorClass="text-amber-600" bgClass="bg-amber-50" />
        <SummaryCard title="Approved" value={summary.approvedCount.toString()} icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />} colorClass="text-emerald-600" bgClass="bg-emerald-50" />
        <SummaryCard title="Rejected" value={summary.rejectedCount.toString()} icon={<XCircle className="w-5 h-5 text-rose-600" />} colorClass="text-rose-600" bgClass="bg-rose-50" />
        <SummaryCard title="Pending Order Value" value={formatCurrency(summary.pendingValue)} icon={<IndianRupee className="w-5 h-5 text-[#163c78]" />} colorClass="text-[#163c78]" bgClass="bg-[#163c78]/10" />
      </div>

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search Order No or Distributor..." />
        <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
        <SelectFilter
          value={distributorFilter}
          onChange={setDistributorFilter}
          options={distributorOptions}
          placeholder="Distributor"
        />
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'Pending', value: 'Pending' },
            { label: 'Approved', value: 'Approved' },
            { label: 'Rejected', value: 'Rejected' },
            { label: 'On Hold', value: 'On Hold' }
          ]}
          placeholder="Order Status"
        />
        <SelectFilter
          value={paymentFilter}
          onChange={setPaymentFilter}
          options={[
            { label: 'Credit', value: 'Credit' },
            { label: 'Advance', value: 'Advance' }
          ]}
          placeholder="Payment Type"
        />
        <input 
          type="date" 
          className="border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-violet-500"
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value)}
        />
      </FilterBar>

      <TableCard>
        <div className="[&>div::-webkit-scrollbar]:hidden [&>div]:[-ms-overflow-style:none] [&>div]:[scrollbar-width:none]">
          <DataTable
            columns={columns}
            data={filteredOrders}
            emptyMessage="No distributor orders found."
          />
        </div>
      </TableCard>

      <Drawer
        open={viewOrder !== null}
        onClose={() => { setViewOrder(null); setApprovalRemarks(''); setRemarksError(''); setActionError(null); }}
        title="Distributor Order Details"
      >
        {viewOrder && currentDistributor && currentFinancials && currentInventory && (
          <div className="space-y-6 pb-20">
            {/* Distributor Information */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Distributor Information</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <DrawerField label="Distributor Name" value={currentDistributor.name} />
                <DrawerField label="Distributor Code" value={currentDistributor.code} />
                <DrawerField label="GST Number" value={currentDistributor.gstin} />
                <DrawerField label="Drug License Number" value={currentDistributor.drugLicense} />
                <DrawerField label="Payment Type" value={currentDistributor.paymentType || "Credit"} />
                <DrawerField label="Outstanding Amount" value={<span className="text-amber-600 font-medium">{formatCurrency(currentOutstandingAmount)}</span>} />
                <DrawerField label="Credit Limit" value={formatCurrency(currentDistributor.creditLimit)} />
                <DrawerField label="Used Credit" value={formatCurrency(currentOutstandingAmount)} />
                <DrawerField label="Available Credit" value={<span className="font-medium text-emerald-600">{formatCurrency(Math.max(0, currentDistributor.creditLimit - currentOutstandingAmount))}</span>} />
                <DrawerField label="Credit Status" value={<Badge variant={currentOutstandingAmount > currentDistributor.creditLimit ? 'danger' : 'success'}>{currentOutstandingAmount > currentDistributor.creditLimit ? 'Exceeded' : 'Within Limit'}</Badge>} />
                <DrawerField label="Distributor Status" value={<Badge variant={currentDistributor.status === 'Active' ? 'success' : 'danger'}>{currentDistributor.status}</Badge>} />
              </div>
            </div>

            {/* Order Information */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Order Information</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <DrawerField label="Order Number" value={<span className="font-semibold">{viewOrder.orderNo}</span>} />
                <DrawerField label="Order Date" value={viewOrder.date} />
                <DrawerField label="Requested Delivery Date" value={viewOrder.expectedDeliveryDate || "Standard"} />
                <DrawerField label="Order Status" value={<Badge variant={getStatusVariant(viewOrder.status) as any}>{viewOrder.status}</Badge>} />
                <DrawerField label="Payment Status" value={<Badge variant={viewOrder.paymentStatus === 'Paid' ? 'success' : viewOrder.paymentStatus === 'Partially Paid' ? 'info' : 'warning'}>{viewOrder.paymentStatus || 'Unpaid'}</Badge>} />
              </div>
            </div>

            {/* Ordered Products Table */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Ordered Products</h3>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <DataTable
                  columns={productColumns}
                  data={viewOrder.items}
                />
              </div>
            </div>

            {/* Financial Summary */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Financial Summary</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Subtotal</span>
                    <span className="font-medium text-slate-900">{formatCurrency(currentFinancials.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Scheme Discount</span>
                    <span className="font-medium text-emerald-600">-{formatCurrency(currentFinancials.schemeDiscount)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">GST (12%)</span>
                    <span className="font-medium text-slate-900">{formatCurrency(currentFinancials.gstAmount)}</span>
                  </div>
                  <div className="pt-2 mt-2 border-t border-slate-200 flex justify-between">
                    <span className="font-bold text-slate-900">Grand Total</span>
                    <span className="font-bold text-violet-700">{formatCurrency(currentFinancials.grandTotal)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Inventory Validation */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Inventory Validation</h3>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <DrawerField label="Stock Availability" value={<Badge variant={currentInventory.status === 'Available' ? 'success' : currentInventory.status === 'Partial' ? 'warning' : 'danger'}>{currentInventory.status}</Badge>} />
                <DrawerField label="Available Quantity" value={<span className="font-medium">{currentInventory.available}</span>} />
                <DrawerField label="Requested Quantity" value={<span className="font-medium text-amber-600">{currentInventory.reserved}</span>} />
              </div>
            </div>

            {/* Post-Approval Invoice / Dispatch Section */}
            {viewOrder.status === 'Approved' && (
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {viewOrder.paymentStatus === 'Paid'
                      ? 'Distributor Payment Completed'
                      : 'Awaiting Distributor Payment'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {viewOrder.paymentStatus === 'Paid'
                      ? 'You can now generate the tax invoice for this order.'
                      : 'The distributor will complete payment via Pay Now before invoice generation / dispatch.'}
                  </p>
                </div>
                {viewOrder.paymentStatus === 'Paid' && !findInvoiceForOrder(viewOrder) && (
                  <ActionButton
                    disabled={isUpdating}
                    onClick={() => handleGenerateAndDispatchInvoice(viewOrder)}
                    icon={<FileText className="w-4 h-4" />}
                  >
                    Generate Invoice
                  </ActionButton>
                )}
              </div>
            )}

            {(Boolean(findInvoiceForOrder(viewOrder)) || ['Invoice Generated', 'Dispatched', 'Fulfilled'].includes(viewOrder.status)) && (
              <div className="flex justify-end">
                <ActionButton
                  onClick={() => handleDownloadDistributorInvoice(viewOrder)}
                  icon={<Download className="w-4 h-4" />}
                >
                  Download Invoice PDF
                </ActionButton>
              </div>
            )}

            {/* Approval Section */}
            {['Pending', 'On Hold', 'Partially Paid'].includes(viewOrder.status) && (
              <div>
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Approval Section</h3>
                <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-4">
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Payment Type</label>
                      <select
                        value={paymentType}
                        onChange={(e) => setPaymentType(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#163c78]/20 focus:border-[#163c78]"
                      >
                        <option value="UPI">UPI</option>
                        <option value="Hand Cash">Hand Cash</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Cheque">Cheque</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Amount Paid (₹)</label>
                      <input
                        type="number"
                        value={amountPaid}
                        onChange={(e) => setAmountPaid(e.target.value ? Number(e.target.value) : '')}
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#163c78]/20 focus:border-[#163c78]"
                        placeholder="Enter amount paid"
                      />
                    </div>
                  </div>

                  <div className="flex justify-between p-3 bg-white border border-slate-200 rounded-lg">
                    <span className="text-sm font-medium text-slate-600">Remaining Outstanding</span>
                    <span className="text-sm font-bold text-rose-600">
                      {formatCurrency(currentFinancials.grandTotal - (viewOrder.amountPaid || 0) - (Number(amountPaid) || 0))}
                    </span>
                  </div>

                  {actionError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-700">
                      {actionError}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-3 pt-2">
                    <ActionButton variant="primary" disabled={isUpdating} onClick={() => handleUpdateStatus('Approved')} icon={<CheckCircle className="w-4 h-4" />}>
                      {isUpdating ? 'Processing...' : 'Approve'}
                    </ActionButton>
                    <ActionButton variant="secondary" disabled={isUpdating} onClick={() => handleUpdateStatus('On Hold')} icon={<PauseCircle className="w-4 h-4" />}>
                      Hold
                    </ActionButton>
                    <ActionButton variant="secondary" disabled={isUpdating} className="text-rose-600 border-rose-200 hover:bg-rose-50" onClick={() => handleUpdateStatus('Rejected')} icon={<XCircle className="w-4 h-4" />}>
                      Reject
                    </ActionButton>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}