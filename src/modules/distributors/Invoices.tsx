import { useState, useEffect, useMemo, useCallback } from 'react';
import { Download, ReceiptText, Plus, Pencil, Printer } from 'lucide-react';
import { jsPDF } from 'jspdf';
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
import { ROLE_SUPER_ADMIN } from '../../constants/roles';
import { applyInvoiceTemplate } from '../../documents/templates/InvoiceTemplate';
import { billingService } from '../../services/billingService';
import { orderService } from '../../services/orderService';
import { dispatchService } from '../../services/dispatchService';
import { distributorMasterService } from '../../services/distributorMasterService';
import authService from '../../services/authService';
import { calculateOrderPricing, resolveGstInclusiveOrderTotal } from '../../utils/orderPricing';

interface Column<T> {
  key: string;
  label: string;
  render?: (row: T) => React.ReactNode;
}

type InvoiceStatus = 'Paid' | 'Unpaid' | 'Partially Paid' | 'Overdue';

interface InvoiceItem {
  id: string;
  productName: string;
  productCode: string;
  batchNumber?: string;
  quantity: number;
  unitPrice: number;
  gstPct: number;
  lineAmount: number;
}

interface Invoice {
  id: string;
  invoiceNo: string;
  orderNo: string;
  dispatchNo?: string;
  stockistId?: string;
  distributorName?: string;
  retailer: string;
  retailerCode: string;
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
  createdBy: 'ADMIN' | 'DISTRIBUTOR';
  transportMode?: string;
  transportCompany?: string;
  vehicleNo?: string;
  lrNumber?: string;
  packages?: number;
  fromDbApi?: boolean;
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

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount || 0);

export default function InvoiceDownload() {
  const activeRole = localStorage.getItem('activeRole') || ROLE_SUPER_ADMIN;
  const currentUser = useMemo(() => authService.getCurrentUser(), []);
  const isAdminOrOps =
    ADMIN_ROLE_SET.has(activeRole) || ADMIN_ROLE_SET.has(String(currentUser?.role || ''));

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [updatedStatus, setUpdatedStatus] = useState<InvoiceStatus>('Unpaid');

  const [newInvoice, setNewInvoice] = useState({
    invoiceNo: '',
    orderNo: '',
    retailer: '',
    retailerCode: '',
    billingAddress: '',
    dueDate: '',
  });
  const [formItems, setFormItems] = useState<InvoiceItem[]>([
    { id: '1', productName: '', productCode: '', quantity: 1, unitPrice: 0, gstPct: 12, lineAmount: 0 },
  ]);

  const loggedInDistributor = useMemo(() => {
    const masters = distributorMasterService.getAll();
    const uCode = (currentUser?.linkedDistributorCode || currentUser?.employeeCode || '').trim().toLowerCase();
    const uEmail = (currentUser?.email || '').trim().toLowerCase();
    const uName = (currentUser?.fullName || '').trim().toLowerCase();

    const matched = masters.find(
      (d) =>
        (uCode && d.code?.toLowerCase() === uCode) ||
        (uEmail && d.emailAddress?.toLowerCase() === uEmail) ||
        (uName && d.name?.toLowerCase() === uName)
    );

    const isAmitDemo = uEmail === 'distributor@pharmaerp.com' || uName.includes('amit');
    return {
      code: matched?.code || currentUser?.linkedDistributorCode || (isAmitDemo ? 'DIST-001' : ''),
      name: matched?.name || currentUser?.fullName || (isAmitDemo ? 'Amit Kumar' : ''),
      address: matched?.address || currentUser?.address || '',
      gstin: matched?.gstin || '',
    };
  }, [currentUser]);

  const fetchDistributorInvoices = useCallback(async () => {
    try {
      const [dbInvoices, allOrders, dispatches] = await Promise.all([
        billingService.loadInvoices().catch(() => billingService.getInvoices()),
        orderService.loadOrders().catch(() => []),
        dispatchService.getAll().catch(() => []),
        distributorMasterService.load().catch(() => []),
      ]);

      const distMasters = distributorMasterService.getAll();
      const distOrders = (allOrders || []).filter((o: any) => o.isDistributorOrder !== false);
      const orderByNo = new Map<string, any>();
      distOrders.forEach((o: any) => {
        if (o.orderNo) orderByNo.set(String(o.orderNo), o);
      });

      const dispatchByOrderNo = new Map<string, any>();
      (dispatches || []).forEach((d: any) => {
        if (d.orderId || d.orderNo) {
          dispatchByOrderNo.set(String(d.orderId || d.orderNo), d);
        }
      });

      const combined: Invoice[] = [];
      const seenInvoiceNos = new Set<string>();
      const seenOrderNos = new Set<string>();
      const legacyMockNos = new Set(['INV-26-9912', 'INV-26-9900', 'INV-26-9890']);

      // Priority 1: Live Database Distributor Invoices
      (dbInvoices || []).forEach((inv: any) => {
        const invNo = inv.invoiceNo || inv.invoiceNumber;
        if (!invNo || seenInvoiceNos.has(invNo)) return;
        if (legacyMockNos.has(invNo)) return;

        const linkedOrder = inv.orderNo ? orderByNo.get(String(inv.orderNo)) : undefined;
        const isDistType =
          String(inv.invoiceType || '').toUpperCase() === 'DISTRIBUTOR' ||
          Boolean(inv.stockistId && !inv.retailerId) ||
          Boolean(linkedOrder);
        if (!isDistType) return;

        const distMaster = distMasters.find(
          (d) =>
            (inv.distributorCode && d.code?.toLowerCase() === String(inv.distributorCode).toLowerCase()) ||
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
        const isOverdue = !isPaid && inv.dueDate && new Date(inv.dueDate) < new Date();
        const paidAmount = isPaid ? grandTotal : isPartial ? Number(linkedOrder?.paidAmount || 0) : 0;

        seenInvoiceNos.add(invNo);
        if (inv.orderNo) seenOrderNos.add(String(inv.orderNo));

        combined.push({
          id: String(inv.id),
          invoiceNo: invNo,
          orderNo: inv.orderNo || '-',
          dispatchNo: inv.dispatchNo || linkedDispatch?.dispatchNo || linkedDispatch?.dispatchId || '-',
          stockistId: inv.stockistId ? String(inv.stockistId) : linkedOrder?.stockistId ? String(linkedOrder.stockistId) : undefined,
          distributorName: 'MJ Healthcare Pvt. Ltd.',
          retailer: inv.distributorName || inv.customerName || linkedOrder?.distributorName || distMaster?.name || 'Distributor',
          retailerCode: inv.distributorCode || linkedOrder?.distributorCode || distMaster?.code || '',
          billingAddress: linkedOrder?.deliveryLocation || distMaster?.address || '',
          gstNumber: distMaster?.gstin || '',
          date: inv.date || new Date().toISOString().split('T')[0],
          dueDate: inv.dueDate || inv.date || new Date().toISOString().split('T')[0],
          amount: grandTotal,
          subtotal: subTotal,
          gstAmount: gstTotal > 0 ? gstTotal : Math.round((grandTotal - subTotal) * 100) / 100,
          paidAmount,
          outstandingAmount: Math.max(0, grandTotal - paidAmount),
          status: isPaid ? 'Paid' : isPartial ? 'Partially Paid' : isOverdue ? 'Overdue' : 'Unpaid',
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
          createdBy: 'ADMIN',
          transportMode: inv.transportMode || linkedDispatch?.transportMode || 'Road',
          transportCompany: inv.transportCompany || linkedDispatch?.transporter || '',
          vehicleNo: inv.vehicleNo || linkedDispatch?.vehicleNumber || '',
          lrNumber: inv.lrNumber || linkedDispatch?.lrNumber || '',
          fromDbApi: Boolean(inv.fromDbApi),
        });
      });

      // Priority 2: Real Distributor Purchase Orders that are Paid Approved / Invoice Generated / Dispatched / Fulfilled
      distOrders.forEach((order: any) => {
        const ordNo = order.orderNo;
        if (!ordNo || seenOrderNos.has(ordNo)) return;

        const statusUpper = String(order.status || '').trim().toUpperCase();
        const isPaid = String(order.paymentStatus || '').toUpperCase() === 'PAID';
        const isInvoicedOrDispatched =
          statusUpper.includes('INVOICE') ||
          statusUpper === 'DISPATCHED' ||
          statusUpper === 'DELIVERED' ||
          statusUpper === 'FULFILLED' ||
          (statusUpper === 'APPROVED' && isPaid);
        if (!isInvoicedOrDispatched) return;

        seenOrderNos.add(ordNo);
        const seq = String(ordNo).replace(/[^0-9]/g, '').slice(-6) || String(order.id).padStart(4, '0');
        const invNo = `DIST-INV-${new Date().getFullYear()}-${seq}`;
        if (seenInvoiceNos.has(invNo)) return;
        seenInvoiceNos.add(invNo);

        const pricing = calculateOrderPricing(order.items || []);
        const grandTotal = resolveGstInclusiveOrderTotal(order.items || [], order.totalAmount);
        const subTotal = pricing.grossAmount > 0 ? pricing.afterDiscount : Math.round((grandTotal / 1.12) * 100) / 100;
        const gstAmt = pricing.grossAmount > 0 ? pricing.gstAmount : Math.round((grandTotal - subTotal) * 100) / 100;
        const paidAmt = isPaid ? grandTotal : Number(order.paidAmount || 0);
        const isPartial = !isPaid && paidAmt > 0;

        const distMaster = distMasters.find(
          (d) =>
            (order.distributorCode && d.code?.toLowerCase() === String(order.distributorCode).toLowerCase()) ||
            (order.distributorName && d.name?.toLowerCase() === String(order.distributorName).toLowerCase())
        );
        const linkedDispatch = dispatchByOrderNo.get(ordNo);

        const invDate = order.date || new Date().toISOString().split('T')[0];
        const dueDateObj = new Date(invDate);
        const validDue = !isNaN(dueDateObj.getTime())
          ? new Date(dueDateObj.getTime() + 15 * 86400000).toISOString().split('T')[0]
          : invDate;

        combined.push({
          id: String(order.id),
          invoiceNo: invNo,
          orderNo: ordNo,
          dispatchNo: linkedDispatch?.dispatchNo || linkedDispatch?.dispatchId || `DSP-DIST-${seq}`,
          stockistId: order.stockistId ? String(order.stockistId) : undefined,
          distributorName: 'MJ Healthcare Pvt. Ltd.',
          retailer: order.distributorName || distMaster?.name || 'Distributor',
          retailerCode: order.distributorCode || distMaster?.code || '',
          billingAddress: order.deliveryLocation || distMaster?.address || '',
          gstNumber: distMaster?.gstin || '',
          date: invDate,
          dueDate: validDue,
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
          createdBy: 'ADMIN',
          transportMode: linkedDispatch?.transportMode || 'Road',
          transportCompany: linkedDispatch?.transporter || '',
          vehicleNo: linkedDispatch?.vehicleNumber || '',
          lrNumber: linkedDispatch?.lrNumber || '',
        });
      });

      combined.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setInvoices(combined);
    } catch (e) {
      console.error('Failed to load distributor invoices:', e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDistributorInvoices();
    window.addEventListener('invoicesUpdated', fetchDistributorInvoices);
    window.addEventListener('retailerOrdersUpdated', fetchDistributorInvoices);
    window.addEventListener('storage', fetchDistributorInvoices);
    return () => {
      window.removeEventListener('invoicesUpdated', fetchDistributorInvoices);
      window.removeEventListener('retailerOrdersUpdated', fetchDistributorInvoices);
      window.removeEventListener('storage', fetchDistributorInvoices);
    };
  }, [fetchDistributorInvoices]);

  const filteredData = useMemo(() => {
    const myCode = loggedInDistributor.code.toLowerCase();
    const myName = loggedInDistributor.name.toLowerCase();

    return invoices.filter((item) => {
      if (!isAdminOrOps) {
        const invCode = String(item.retailerCode || '').toLowerCase();
        const invName = String(item.retailer || '').toLowerCase();
        const matchesMe =
          (myCode && invCode === myCode) ||
          (myName && invName === myName) ||
          Boolean(item.fromDbApi);
        if (!matchesMe) return false;
      }

      const searchStr = search.toLowerCase();
      const matchSearch =
        item.invoiceNo.toLowerCase().includes(searchStr) ||
        item.orderNo.toLowerCase().includes(searchStr) ||
        item.retailer.toLowerCase().includes(searchStr);
      const matchStatus = statusFilter ? item.status === statusFilter : true;
      return matchSearch && matchStatus;
    });
  }, [invoices, search, statusFilter, isAdminOrOps, loggedInDistributor]);

  const handleItemChange = (index: number, fields: Partial<InvoiceItem>) => {
    const updated = [...formItems];
    const current = { ...updated[index], ...fields };
    current.lineAmount = Number((current.quantity * current.unitPrice).toFixed(2));
    updated[index] = current;
    setFormItems(updated);
  };

  const handleCreateInvoiceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subtotal = formItems.reduce((sum, item) => sum + item.lineAmount, 0);
    const gstAmount = Number((subtotal * 0.12).toFixed(2));
    const grandTotal = Number((subtotal + gstAmount).toFixed(2));

    const finalInvoiceNo = newInvoice.invoiceNo.startsWith('DIST-INV-') || newInvoice.invoiceNo.startsWith('INV-')
      ? newInvoice.invoiceNo
      : `DIST-INV-${newInvoice.invoiceNo}`;
    const finalOrderNo = newInvoice.orderNo.startsWith('ORD-') ? newInvoice.orderNo : `ORD-${newInvoice.orderNo}`;
    const finalDistCode = newInvoice.retailerCode || 'DIST-001';
    const todayStr = new Date().toISOString().split('T')[0];

    billingService.saveInvoice({
      id: Date.now().toString(),
      invoiceNo: finalInvoiceNo,
      invoiceType: 'DISTRIBUTOR',
      orderNo: finalOrderNo,
      customerId: finalDistCode,
      customerName: newInvoice.retailer,
      distributorName: newInvoice.retailer,
      distributorCode: finalDistCode,
      date: todayStr,
      dueDate: newInvoice.dueDate || todayStr,
      items: formItems.map((it) => ({
        id: it.id,
        productId: it.productCode || it.productName,
        productCode: it.productCode || 'PRD',
        productName: it.productName,
        batchNo: '-',
        qty: it.quantity,
        freeQty: 0,
        ptr: it.unitPrice,
        mrp: Math.round(it.unitPrice * 1.2 * 100) / 100,
        discountPercent: 0,
        gstPercent: it.gstPct || 12,
        total: Number((it.lineAmount * 1.12).toFixed(2)),
        stock: 9999,
      })),
      subTotal: subtotal,
      cgstTotal: gstAmount / 2,
      sgstTotal: gstAmount / 2,
      igstTotal: 0,
      grandTotal,
      paymentMode: 'Credit',
      status: 'Unpaid',
    });

    window.dispatchEvent(new Event('invoicesUpdated'));
    setShowCreateModal(false);
    setNewInvoice({ invoiceNo: '', orderNo: '', retailer: '', retailerCode: '', billingAddress: '', dueDate: '' });
    setFormItems([{ id: '1', productName: '', productCode: '', quantity: 1, unitPrice: 0, gstPct: 12, lineAmount: 0 }]);
  };

  const handleOpenEditModal = (invoice: Invoice) => {
    setEditingInvoice(invoice);
    setUpdatedStatus(invoice.status);
  };

  const handleEditInvoiceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInvoice) return;

    const mappedApiStatus =
      updatedStatus === 'Paid' ? 'PAID' : updatedStatus === 'Partially Paid' ? 'PARTIALLY_PAID' : 'PENDING';
    billingService.updateInvoice(editingInvoice.id, { status: mappedApiStatus });
    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === editingInvoice.id
          ? {
              ...inv,
              status: updatedStatus,
              paidAmount: updatedStatus === 'Paid' ? inv.amount : inv.paidAmount,
              outstandingAmount: updatedStatus === 'Paid' ? 0 : inv.amount,
            }
          : inv
      )
    );
    setEditingInvoice(null);
  };

  const generatePDF = (invoice: Invoice | null, isDownload: boolean = true) => {
    if (!invoice) return;
    const doc = new jsPDF();
    applyInvoiceTemplate(doc, invoice, 'ROLE_DISTRIBUTOR');
    if (isDownload) {
      doc.save(`${invoice.invoiceNo}.pdf`);
    } else {
      doc.autoPrint();
      window.open(doc.output('bloburl'), '_blank');
    }
  };

  const adminColumns: Column<Invoice>[] = [
    { key: 'invoiceNo', label: 'INVOICE NO', render: (row) => <span className="font-semibold text-slate-900">{row.invoiceNo}</span> },
    { key: 'orderNo', label: 'ORDER NO', render: (row) => <span className="text-slate-600 font-medium">{row.orderNo}</span> },
    { key: 'retailer', label: 'DISTRIBUTOR', render: (row) => <span className="font-semibold text-slate-700">{row.retailer}</span> },
    { key: 'date', label: 'INVOICE DATE', render: (row) => <span className="text-slate-600">{row.date}</span> },
    { key: 'dueDate', label: 'DUE DATE', render: (row) => <span className={row.status === 'Overdue' ? 'text-rose-600 font-semibold' : 'text-slate-600'}>{row.dueDate}</span> },
    { key: 'amount', label: 'INVOICE AMOUNT', render: (row) => <span className="font-bold text-slate-800">{formatCurrency(row.amount)}</span> },
    {
      key: 'status',
      label: 'PAYMENT STATUS',
      render: (row) => (
        <Badge variant={row.status === 'Paid' ? 'success' : row.status === 'Partially Paid' ? 'info' : row.status === 'Unpaid' ? 'warning' : 'danger'}>
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      label: 'ACTIONS',
      render: (row) => (
        <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => setViewInvoice(row)} className="text-slate-500 hover:text-slate-800" title="View details">
            <ReceiptText className="w-4 h-4" />
          </button>

          {isAdminOrOps && (
            <button onClick={() => handleOpenEditModal(row)} className="text-blue-500 hover:text-blue-700" title="Modify Status">
              <Pencil className="w-4 h-4" />
            </button>
          )}

          <button onClick={() => generatePDF(row, true)} className="text-slate-500 hover:text-[#163c78]" title="Download PDF">
            <Download className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="p-1 text-slate-700">
      <PageHeader
        title="Invoice Download"
        subtitle="View and download GST tax invoices for distributor purchase orders."
        actions={
          isAdminOrOps && (
            <ActionButton variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setShowCreateModal(true)}>
              Create Invoice
            </ActionButton>
          )
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search invoice, order no or distributor..." />
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'All Status', value: '' },
            { label: 'Paid', value: 'Paid' },
            { label: 'Unpaid', value: 'Unpaid' },
            { label: 'Partially Paid', value: 'Partially Paid' },
            { label: 'Overdue', value: 'Overdue' },
          ]}
          placeholder="Filters"
        />
      </FilterBar>

      <TableCard>
        {isLoading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading distributor invoices...</div>
        ) : (
          <DataTable columns={adminColumns} data={filteredData} emptyMessage="No distributor invoices found." />
        )}
      </TableCard>

      {/* --- Create Invoice Modal (Admin only) --- */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 border shadow-xl flex flex-col max-h-[85vh] text-xs">
            <h3 className="text-sm font-bold text-slate-900 mb-4">Compile Distributor Tax Invoice</h3>
            <form onSubmit={handleCreateInvoiceSubmit} className="space-y-4 overflow-y-auto pr-1">
              <div>
                <label className="block font-medium mb-1">Invoice Number</label>
                <input required placeholder="DIST-INV-2026-0001" value={newInvoice.invoiceNo} onChange={(e) => setNewInvoice({ ...newInvoice, invoiceNo: e.target.value })} className="w-full border rounded p-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Order Ref ID</label>
                <input required placeholder="ORD-XXXXX" value={newInvoice.orderNo} onChange={(e) => setNewInvoice({ ...newInvoice, orderNo: e.target.value })} className="w-full border rounded p-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Distributor Name</label>
                <input required placeholder="e.g. Amit Kumar" value={newInvoice.retailer} onChange={(e) => setNewInvoice({ ...newInvoice, retailer: e.target.value })} className="w-full border rounded p-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Distributor Code</label>
                <input placeholder="e.g. DIST-001" value={newInvoice.retailerCode} onChange={(e) => setNewInvoice({ ...newInvoice, retailerCode: e.target.value })} className="w-full border rounded p-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Maturity Due Date</label>
                <input type="date" value={newInvoice.dueDate} onChange={(e) => setNewInvoice({ ...newInvoice, dueDate: e.target.value })} className="w-full border rounded p-2" />
              </div>

              <div className="border-t pt-3">
                <div className="flex justify-between mb-2">
                  <span className="font-bold">Item Lines Matrix</span>
                  <button type="button" onClick={() => setFormItems([...formItems, { id: Date.now().toString(), productName: '', productCode: '', quantity: 1, unitPrice: 0, gstPct: 12, lineAmount: 0 }])} className="text-[#163c78] font-bold">+ Line</button>
                </div>
                {formItems.map((item, index) => (
                  <div key={item.id} className="flex gap-2 mb-2 items-center">
                    <input required placeholder="Product Description" value={item.productName} onChange={(e) => handleItemChange(index, { productName: e.target.value })} className="flex-1 border rounded p-1" />
                    <input required type="number" placeholder="Qty" value={item.quantity} onChange={(e) => handleItemChange(index, { quantity: Number(e.target.value) })} className="w-14 border rounded p-1" />
                    <input required type="number" placeholder="PTR" value={item.unitPrice} onChange={(e) => handleItemChange(index, { unitPrice: Number(e.target.value) })} className="w-16 border rounded p-1" />
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setShowCreateModal(false)} className="px-3 py-1.5 border rounded">Cancel</button>
                <button type="submit" className="px-4 py-1.5 bg-[#163c78] text-white rounded font-medium">Issue Document</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- Edit Payment Status Modal (Admin only) --- */}
      {editingInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 border shadow-xl text-xs">
            <h3 className="text-sm font-bold text-slate-900 mb-2">Update Invoice Status</h3>
            <p className="text-slate-500 mb-4">Modifying status for: <strong className="text-slate-800">{editingInvoice.invoiceNo}</strong></p>

            <form onSubmit={handleEditInvoiceSubmit} className="space-y-4">
              <div>
                <label className="block font-medium mb-1">Payment Status</label>
                <select
                  value={updatedStatus}
                  onChange={(e) => setUpdatedStatus(e.target.value as InvoiceStatus)}
                  className="w-full border rounded p-2 bg-white text-slate-700 font-medium"
                >
                  <option value="Paid">Paid</option>
                  <option value="Unpaid">Unpaid</option>
                  <option value="Partially Paid">Partially Paid</option>
                  <option value="Overdue">Overdue</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setEditingInvoice(null)} className="px-3 py-1.5 border rounded">Cancel</button>
                <button type="submit" className="px-4 py-1.5 bg-blue-600 text-white rounded font-medium">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- View Drawer --- */}
      <Drawer open={!!viewInvoice} onClose={() => setViewInvoice(null)} title="Invoice Details">
        {viewInvoice && (
          <div className="space-y-5 text-xs pb-16">
            <div className="bg-slate-50 p-4 border rounded-xl grid grid-cols-2 gap-3">
              <DrawerField label="Invoice No" value={<span className="font-semibold text-slate-900">{viewInvoice.invoiceNo}</span>} />
              <DrawerField label="Order No" value={viewInvoice.orderNo} />
              <DrawerField label="Distributor" value={`${viewInvoice.retailer}${viewInvoice.retailerCode ? ` (${viewInvoice.retailerCode})` : ''}`} />
              <DrawerField label="Status" value={<Badge variant={viewInvoice.status === 'Paid' ? 'success' : 'warning'}>{viewInvoice.status}</Badge>} />
              <DrawerField label="Invoice Date" value={viewInvoice.date} />
              <DrawerField label="Due Date" value={viewInvoice.dueDate} />
            </div>

            {viewInvoice.items.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2">PTR</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewInvoice.items.map((it) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2 font-medium text-slate-900">{it.productName}</td>
                        <td className="px-3 py-2">{it.quantity}</td>
                        <td className="px-3 py-2">{formatCurrency(it.unitPrice)}</td>
                        <td className="px-3 py-2 text-right font-medium">{formatCurrency(it.lineAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="bg-slate-50 p-4 border rounded-xl space-y-1.5">
              <div className="flex justify-between"><span>Taxable Amount:</span><span>{formatCurrency(viewInvoice.subtotal)}</span></div>
              <div className="flex justify-between"><span>GST (12%):</span><span>{formatCurrency(viewInvoice.gstAmount)}</span></div>
              <div className="flex justify-between font-bold border-t pt-2 text-slate-900 text-sm"><span>Grand Total:</span><span>{formatCurrency(viewInvoice.amount)}</span></div>
              <div className="flex justify-between text-emerald-700 font-medium"><span>Paid Amount:</span><span>{formatCurrency(viewInvoice.paidAmount)}</span></div>
              <div className="flex justify-between text-rose-700 font-medium"><span>Outstanding:</span><span>{formatCurrency(viewInvoice.outstandingAmount)}</span></div>
            </div>

            <div className="flex gap-3 pt-2">
              <ActionButton className="flex-1" icon={<Download className="w-4 h-4" />} onClick={() => generatePDF(viewInvoice, true)}>
                Download PDF
              </ActionButton>
              <ActionButton variant="secondary" className="flex-1" icon={<Printer className="w-4 h-4" />} onClick={() => generatePDF(viewInvoice, false)}>
                Print Invoice
              </ActionButton>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
