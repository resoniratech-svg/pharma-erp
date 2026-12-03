import { useState, useEffect, useMemo } from 'react';
import { Eye, CheckCircle, XCircle, PauseCircle, Clock, CheckCircle2, IndianRupee, Download, Truck, X } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { applyInvoiceTemplate } from '../../documents/templates/InvoiceTemplate';
import { billingService, type GSTInvoice } from '../../services/billingService';
import { distributorDispatchService } from '../../services/distributorDispatchService';
import { warehouseService } from '../../services/warehouseService';
import authService from '../../services/authService';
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

  const [dispatchOrder, setDispatchOrder] = useState<OrderData | null>(null);
  const [warehouses, setWarehouses] = useState<any[]>(() => warehouseService.getAll().filter((w: any) => w.status === 'Active'));
  const [dispatchForm, setDispatchForm] = useState({
    dispatchId: '',
    dispatchDate: new Date().toISOString().split('T')[0],
    sourceWarehouse: 'Main Warehouse',
    warehouseId: undefined as number | undefined,
    transporter: 'Express Logistics',
    vehicleNumber: '',
    lrNumber: '',
    expectedDeliveryDate: '',
    remarks: '',
  });
  const [dispatchError, setDispatchError] = useState('');

  const reloadAll = async () => {
    const [, loadedOrders, loadedInvs, loadedWhs] = await Promise.all([
      inventoryService.loadInventory().catch(() => []),
      orderService.loadOrders(),
      billingService.loadInvoices().catch(() => billingService.getInvoices()),
      warehouseService.loadWarehouses?.().catch(() => warehouseService.getAll()) ?? Promise.resolve(warehouseService.getAll()),
    ]);
    const nonDraft = loadedOrders.filter((o: any) => o.status !== 'Draft' && o.isDistributorOrder !== false);
    nonDraft.sort((a: any, b: any) => parseOrderDate(b.date) - parseOrderDate(a.date));
    setOrders(nonDraft);
    if (Array.isArray(loadedInvs)) setBillingInvoices(loadedInvs);
    if (Array.isArray(loadedWhs)) setWarehouses(loadedWhs.filter((w: any) => w.status === 'Active'));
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

  const openCreateDispatchModal = (order: OrderData) => {
    if (order.paymentStatus !== 'Paid') {
      setActionError('Distributor must complete payment before dispatching this order.');
      return;
    }
    const ts = Date.now().toString().slice(-6);
    const defaultWh = warehouses[0];
    let expDate = '';
    if (order.expectedDeliveryDate && /^\d{2}-\d{2}-\d{4}$/.test(order.expectedDeliveryDate)) {
      const [d, m, y] = order.expectedDeliveryDate.split('-');
      expDate = `${y}-${m}-${d}`;
    } else if (order.expectedDeliveryDate && /^\d{4}-\d{2}-\d{2}$/.test(order.expectedDeliveryDate)) {
      expDate = order.expectedDeliveryDate;
    }
    setDispatchForm({
      dispatchId: `DSP-DIST-${ts}`,
      dispatchDate: new Date().toISOString().split('T')[0],
      sourceWarehouse: defaultWh?.name || 'Central Warehouse',
      warehouseId: defaultWh?.id ? Number(defaultWh.id) : undefined,
      transporter: 'Express Logistics',
      vehicleNumber: '',
      lrNumber: `LR-${ts}`,
      expectedDeliveryDate: expDate || new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0],
      remarks: `Dispatch for ${order.orderNo}`,
    });
    setDispatchError('');
    setDispatchOrder(order);
  };

  const handleConfirmDistributorDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchOrder || isUpdating) return;
    if (!dispatchForm.transporter.trim()) {
      setDispatchError('Transporter name is required.');
      return;
    }
    if (!dispatchForm.lrNumber.trim()) {
      setDispatchError('LR Number is required.');
      return;
    }
    setDispatchError('');
    setIsUpdating(true);
    try {
      const user = authService.getCurrentUser() || { fullName: 'Super Admin' };
      const fin = getFinancialSummary(dispatchOrder.items);
      const products = (dispatchOrder.items || []).map((it) => ({
        productCode: it.productCode,
        productName: it.productName,
        batchNo: 'BATCH-WH',
        availableQty: it.quantity,
        dispatchQty: it.quantity,
        orderedQty: it.quantity,
        rate: it.ptr,
      }));
      const totalQty = products.reduce((s, p) => s + Number(p.dispatchQty || 0), 0);

      await distributorDispatchService.processDispatch(
        {
          dispatchId: dispatchForm.dispatchId,
          date: dispatchForm.dispatchDate,
          dispatchType: 'Distributor Order',
          orderId: dispatchOrder.orderNo,
          client: dispatchOrder.distributorName,
          distributorId: dispatchOrder.stockistId || dispatchOrder.distributorCode,
          distributorCode: dispatchOrder.distributorCode,
          distributorName: dispatchOrder.distributorName,
          sourceWarehouse: dispatchForm.sourceWarehouse,
          warehouseId: dispatchForm.warehouseId,
          products,
          transporter: dispatchForm.transporter.trim(),
          lrNumber: dispatchForm.lrNumber.trim(),
          vehicleNumber: dispatchForm.vehicleNumber.trim() || '-',
          driverName: '',
          driverMobile: '',
          remarks: dispatchForm.remarks.trim(),
          totalItems: products.length,
          totalQuantity: totalQty,
          transportCharges: 0,
          totalValue: Math.round(fin.grandTotal * 100) / 100,
          deliveryAddress: dispatchOrder.deliveryLocation,
          status: 'Dispatched',
          orderData: dispatchOrder,
          expectedDeliveryDate: dispatchForm.expectedDeliveryDate,
        },
        user
      );

      await reloadAll();
      setDispatchOrder(null);
      setViewOrder(null);
    } catch (err) {
      setDispatchError(err instanceof Error ? err.message : 'Failed to dispatch order.');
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
            {row.status === 'Approved' && row.paymentStatus === 'Paid' && (
              <button
                type="button"
                onClick={() => openCreateDispatchModal(row)}
                className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#163c78] hover:bg-[#0c1f3d] rounded-md transition-colors shadow-sm"
                title="Create Dispatch & Generate Invoice"
              >
                <Truck className="w-3.5 h-3.5" />
                Create Dispatch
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
                      ? 'Create dispatch to ship this order and automatically generate the Paid invoice.'
                      : 'The distributor will complete payment via Pay Now before dispatch.'}
                  </p>
                </div>
                {viewOrder.paymentStatus === 'Paid' && (
                  <ActionButton
                    disabled={isUpdating}
                    onClick={() => openCreateDispatchModal(viewOrder)}
                    icon={<Truck className="w-4 h-4" />}
                  >
                    Create Dispatch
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
                  <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-3">
                    Once approved, the order status changes to <strong>Approved</strong> and the distributor can complete payment via <strong>Pay Now</strong> before dispatch.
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

      {/* --- Create Dispatch Modal --- */}
      {dispatchOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#163c78]/10 text-[#163c78] flex items-center justify-center">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Create Distributor Dispatch</h3>
                  <p className="text-xs text-slate-500">Order {dispatchOrder.orderNo} · {dispatchOrder.distributorName}</p>
                </div>
              </div>
              <button type="button" onClick={() => setDispatchOrder(null)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            {dispatchError && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {dispatchError}
              </div>
            )}

            <form onSubmit={handleConfirmDistributorDispatch} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Dispatch No</label>
                  <input value={dispatchForm.dispatchId} disabled className="w-full border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-xs text-slate-600" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Dispatch Date *</label>
                  <input
                    type="date"
                    required
                    value={dispatchForm.dispatchDate}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, dispatchDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Source Warehouse</label>
                {warehouses.length > 0 ? (
                  <select
                    value={dispatchForm.sourceWarehouse}
                    onChange={(e) => {
                      const wh = warehouses.find((w) => w.name === e.target.value);
                      setDispatchForm({
                        ...dispatchForm,
                        sourceWarehouse: e.target.value,
                        warehouseId: wh?.id ? Number(wh.id) : undefined,
                      });
                    }}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white"
                  >
                    {warehouses.map((wh) => (
                      <option key={wh.id} value={wh.name}>{wh.name}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={dispatchForm.sourceWarehouse}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, sourceWarehouse: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Transporter *</label>
                  <input
                    required
                    value={dispatchForm.transporter}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, transporter: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">LR Number *</label>
                  <input
                    required
                    value={dispatchForm.lrNumber}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, lrNumber: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle Number</label>
                  <input
                    placeholder="e.g. KA-01-AB-1234"
                    value={dispatchForm.vehicleNumber}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, vehicleNumber: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Delivery</label>
                  <input
                    type="date"
                    value={dispatchForm.expectedDeliveryDate}
                    onChange={(e) => setDispatchForm({ ...dispatchForm, expectedDeliveryDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
                <input
                  value={dispatchForm.remarks}
                  onChange={(e) => setDispatchForm({ ...dispatchForm, remarks: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <ActionButton type="button" variant="secondary" onClick={() => setDispatchOrder(null)} disabled={isUpdating}>
                  Cancel
                </ActionButton>
                <ActionButton type="submit" disabled={isUpdating} icon={<Truck className="w-4 h-4" />}>
                  {isUpdating ? 'Dispatching...' : 'Confirm & Dispatch'}
                </ActionButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}