import { useState, useMemo, useEffect, useRef } from 'react';
import {
  RefreshCw, Eye, X, Download, ChevronDown, CheckCircle2, AlertCircle, Package, Clock
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PageHeader, FilterBar, SearchInput, SelectFilter, ActionButton, TableCard, DataTable, Badge, Drawer, DrawerField, type Column, type BadgeVariant
} from './components/shared';
import { productService, type Product } from '../../services/productService';
import { inventoryService, type InventoryRecord } from '../../services/inventoryService';
import { distributorStockService, type DistributorStockRecord } from '../../services/distributorStockService';
import { orderService } from '../../services/orderService';
import { schemeService, type SchemeMaster } from '../../services/schemeService';
import authService from '../../services/authService';
import { distributorMasterService, type DistributorMasterRecord } from '../../services/distributorMasterService';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface ReorderOrderItem {
  productId?: number | string;
  productCode?: string;
  productName?: string;
  quantity?: number | string;
}

interface OrderRecordLike {
  orderNo?: string;
  date?: string;
  createdAt?: string;
  status?: string;
  distributorCode?: string;
  distributorName?: string;
  items?: ReorderOrderItem[];
}

interface SchemeLike extends Partial<SchemeMaster> {
  applicableTo?: string;
  applicableSelection?: string;
  validFrom?: string;
  validTo?: string;
  validTill?: string;
}

interface ReorderProductRow {
  id: string;
  productCode: string;
  productName: string;
  company: string;
  category: string;
  packType: string;
  mrp: number;
  ptr: number;
  myStockQty: number;
  overallQty: number;
  reorderLevel: number;
  schemeLabel: string;
  lastOrderNo: string;
  lastOrderDate: string;
  lastOrderedQty: number;
  inProcessOrderNo: string;
  inProcessQty: number;
  stockStatus: 'Low Stock' | 'Out Of Stock';
}

const stockVariant: Record<ReorderProductRow['stockStatus'], BadgeVariant> = {
  'Low Stock': 'warning',
  'Out Of Stock': 'danger',
};

const IN_PROCESS_STATUSES = new Set(['Pending', 'On Hold', 'Partially Paid', 'Processing']);

const getYYYYMMDD = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getDDMMYYYY = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${d}-${m}-${y}`;
};

const formatDateForDisplay = (dateStr: string) => {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dateStr;
};

const getDefaultExpectedDate = () => {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return getYYYYMMDD(d);
};

export default function DistributorReorders() {
  const [products, setProducts] = useState<Product[]>([]);
  const [distributorStocks, setDistributorStocks] = useState<DistributorStockRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecordLike[]>([]);
  const [schemes, setSchemes] = useState<SchemeLike[]>([]);
  const [masterDistributors, setMasterDistributors] = useState<DistributorMasterRecord[]>([]);
  const [profileAddress, setProfileAddress] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  const [selectedRow, setSelectedRow] = useState<ReorderProductRow | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [reorderModalOpen, setReorderModalOpen] = useState(false);
  const [reorderTarget, setReorderTarget] = useState<ReorderProductRow | null>(null);
  const [reorderQty, setReorderQty] = useState<string>('');
  const [expectedDate, setExpectedDate] = useState<string>(getDefaultExpectedDate);
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadData = async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const [prods, distStock, inv, ords, schms, masters] = await Promise.all([
        productService.loadProducts(),
        distributorStockService.loadDistributorStock().catch(() => [] as DistributorStockRecord[]),
        inventoryService.loadInventory(),
        orderService.loadOrders(),
        schemeService.getAll().catch(() => [] as SchemeMaster[]),
        distributorMasterService.load().catch(() => distributorMasterService.getAll()),
      ]);
      setProducts(Array.isArray(prods) ? prods : []);
      setDistributorStocks(Array.isArray(distStock) ? distStock : []);
      setInventory(Array.isArray(inv) ? inv : []);
      setOrders(Array.isArray(ords) ? (ords as OrderRecordLike[]) : []);
      setSchemes(Array.isArray(schms) ? (schms as SchemeLike[]) : []);
      setMasterDistributors(Array.isArray(masters) ? masters : []);
    } catch {
      setProducts([]);
      setDistributorStocks([]);
      setInventory([]);
      setOrders([]);
      setSchemes([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      productService.loadProducts(),
      distributorStockService.loadDistributorStock().catch(() => [] as DistributorStockRecord[]),
      inventoryService.loadInventory(),
      orderService.loadOrders(),
      schemeService.getAll().catch(() => [] as SchemeMaster[]),
      distributorMasterService.load().catch(() => distributorMasterService.getAll()),
    ])
      .then(([prods, distStock, inv, ords, schms, masters]) => {
        if (cancelled) return;
        setProducts(Array.isArray(prods) ? prods : []);
        setDistributorStocks(Array.isArray(distStock) ? distStock : []);
        setInventory(Array.isArray(inv) ? inv : []);
        setOrders(Array.isArray(ords) ? (ords as OrderRecordLike[]) : []);
        setSchemes(Array.isArray(schms) ? (schms as SchemeLike[]) : []);
        setMasterDistributors(Array.isArray(masters) ? masters : []);
      })
      .catch(() => {
        if (cancelled) return;
        setProducts([]);
        setDistributorStocks([]);
        setInventory([]);
        setOrders([]);
        setSchemes([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    authService.refreshCurrentUser().then((fresh) => {
      if (!cancelled && fresh?.address) {
        setProfileAddress(String(fresh.address).trim());
      }
    }).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const resolveLoggedInDistributor = () => {
    const currentUser = authService.getCurrentUser();
    const userCode = currentUser?.code ? String(currentUser.code).trim() : '';
    const userName = currentUser?.name ? String(currentUser.name).trim() : '';
    const userEmail = currentUser?.email ? String(currentUser.email).trim().toLowerCase() : '';

    const matchedMaster = masterDistributors.find((d) => {
      if (userCode && d.distributorCode && d.distributorCode.toLowerCase() === userCode.toLowerCase()) return true;
      if (userEmail && d.email && d.email.toLowerCase() === userEmail) return true;
      if (userName && (d.distributorName?.toLowerCase() === userName.toLowerCase() || d.contactPerson?.toLowerCase() === userName.toLowerCase())) return true;
      return false;
    });

    const distributorCode = matchedMaster?.distributorCode || userCode || 'DIST-001';
    const distributorName = matchedMaster?.distributorName || userName || 'Distributor Partner';
    const resolvedAddress = (
      profileAddress ||
      (currentUser?.address ? String(currentUser.address).trim() : '') ||
      (matchedMaster?.address ? String(matchedMaster.address).trim() : '') ||
      (matchedMaster?.city && matchedMaster?.state ? `${matchedMaster.city}, ${matchedMaster.state}` : matchedMaster?.city || '')
    );

    return { distributorCode, distributorName, resolvedAddress };
  };

  const rows: ReorderProductRow[] = useMemo(() => {
    const myStockByCode = new Map<string, DistributorStockRecord>();
    for (const st of distributorStocks) {
      const code = (st.productCode || '').trim().toUpperCase();
      if (code) myStockByCode.set(code, st);
    }

    const companyQtyByCode = new Map<string, number>();
    for (const inv of inventory) {
      const code = (inv.productCode || '').trim().toUpperCase();
      if (!code) continue;
      companyQtyByCode.set(code, (companyQtyByCode.get(code) || 0) + (Number(inv.availableQty) || 0));
    }

    const lastOrderByCode = new Map<string, { orderNo: string; date: string; qty: number }>();
    const inProcessByCode = new Map<string, { orderNo: string; qty: number }>();

    for (const ord of orders) {
      const items = Array.isArray(ord.items) ? ord.items : [];
      const ordStatus = ord.status || '';
      for (const item of items) {
        const code = (item.productCode || '').trim().toUpperCase();
        if (!code) continue;
        if (!lastOrderByCode.has(code)) {
          lastOrderByCode.set(code, {
            orderNo: ord.orderNo || '—',
            date: ord.date || '—',
            qty: Number(item.quantity) || 0,
          });
        }
        if (IN_PROCESS_STATUSES.has(ordStatus) && !inProcessByCode.has(code)) {
          inProcessByCode.set(code, {
            orderNo: ord.orderNo || 'Pending',
            qty: Number(item.quantity) || 0,
          });
        }
      }
    }

    const result: ReorderProductRow[] = [];

    for (const p of products) {
      if (p.status !== 'Active') continue;
      const codeKey = (p.code || '').trim().toUpperCase();
      const myRecord = myStockByCode.get(codeKey);
      const myStockQty = Math.max(0, Number(myRecord?.availableQty || 0));
      const reorderLevel = Number(myRecord?.reorderLevel || p.reorderLevel || p.minimumStock || 50);

      // Reorder screen focuses strictly on distributor's Low Stock and Out Of Stock products
      if (myStockQty > reorderLevel) {
        continue;
      }

      const stockStatus: ReorderProductRow['stockStatus'] =
        myStockQty <= 0 ? 'Out Of Stock' : 'Low Stock';
      const overallQty = Math.max(0, companyQtyByCode.get(codeKey) || 0);

      const activeScheme = schemes.find((s) => {
        if (s.status && s.status !== 'Active') return false;
        if (s.productId !== undefined && Number(s.productId) === Number(p.id)) return true;
        if (s.applicableTo === 'All Products') return true;
        if (s.applicableTo === 'Product' && typeof s.applicableSelection === 'string' && s.applicableSelection.includes(p.code)) return true;
        if (s.applicableTo === 'Category' && typeof s.applicableSelection === 'string' && s.applicableSelection.includes(p.category)) return true;
        return false;
      });

      let schemeLabel = p.scheme || 'No Scheme';
      if (activeScheme) {
        if (activeScheme.buyQty && activeScheme.freeQty) {
          schemeLabel = `${activeScheme.buyQty}+${activeScheme.freeQty} Free`;
        } else if (activeScheme.name) {
          schemeLabel = activeScheme.name;
        }
      }

      const lastInfo = lastOrderByCode.get(codeKey);
      const inProcessInfo = inProcessByCode.get(codeKey);

      result.push({
        id: String(p.id),
        productCode: p.code || 'N/A',
        productName: p.name || 'Unnamed Product',
        company: p.manufacturer || 'General Pharma',
        category: p.category || 'General',
        packType: p.packingType ? `${p.packingType} (${p.unitsPerPack || 1}s)` : 'Pack',
        mrp: Number(p.mrp) || 0,
        ptr: Number(p.ptr) || 0,
        myStockQty,
        overallQty,
        reorderLevel,
        schemeLabel,
        lastOrderNo: lastInfo ? lastInfo.orderNo : '—',
        lastOrderDate: lastInfo ? lastInfo.date : '—',
        lastOrderedQty: lastInfo ? lastInfo.qty : 0,
        inProcessOrderNo: inProcessInfo ? inProcessInfo.orderNo : '',
        inProcessQty: inProcessInfo ? inProcessInfo.qty : 0,
        stockStatus,
      });
    }

    return result;
  }, [products, distributorStocks, inventory, orders, schemes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const matchSearch =
        !q ||
        r.productName.toLowerCase().includes(q) ||
        r.productCode.toLowerCase().includes(q) ||
        r.company.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q);
      const matchStatus =
        !statusFilter ||
        (statusFilter === 'In Process'
          ? Boolean(r.inProcessOrderNo)
          : r.stockStatus === statusFilter);
      return matchSearch && matchStatus;
    });
  }, [rows, search, statusFilter]);

  const handleOpenReorder = (row: ReorderProductRow) => {
    const { resolvedAddress } = resolveLoggedInDistributor();
    setReorderTarget(row);
    setReorderQty('');
    setExpectedDate(getDefaultExpectedDate());
    setDeliveryAddress(resolvedAddress);
    setRemarks(`Reorder for ${row.productName} (${row.productCode})`);
    setFormError(null);
    setReorderModalOpen(true);

    if (!resolvedAddress) {
      authService.refreshCurrentUser().then((fresh) => {
        if (fresh?.address) {
          const refreshedAddress = String(fresh.address).trim();
          setProfileAddress(refreshedAddress);
          setDeliveryAddress((prev) => prev || refreshedAddress);
        }
      }).catch(() => {});
    }
  };

  const handleCloseReorder = () => {
    if (submitting) return;
    setReorderModalOpen(false);
    setReorderTarget(null);
    setFormError(null);
  };

  const parsedReorderQty = Number(reorderQty);
  const validQty = Number.isInteger(parsedReorderQty) && parsedReorderQty > 0;
  const lineSubtotal = reorderTarget && validQty ? reorderTarget.ptr * parsedReorderQty : 0;
  const gstAmount = lineSubtotal * 0.12;
  const estimatedGrandTotal = lineSubtotal + gstAmount;

  const handleSubmitReorder = async () => {
    if (!reorderTarget) return;

    if (!reorderQty.trim() || !Number.isInteger(parsedReorderQty) || parsedReorderQty <= 0) {
      setFormError('Please enter a valid positive whole number for Reorder Quantity.');
      return;
    }
    if (reorderTarget.overallQty <= 0) {
      setFormError(`${reorderTarget.productName} has 0 available company stock (Overall Quantity: 0 Units).`);
      return;
    }
    if (parsedReorderQty > reorderTarget.overallQty) {
      setFormError(`Reorder Quantity (${parsedReorderQty}) exceeds available company Overall Quantity (${reorderTarget.overallQty} Units).`);
      return;
    }
    if (!expectedDate) {
      setFormError('Please select an Expected Delivery Date.');
      return;
    }
    const trimmedAddress = deliveryAddress.trim();
    if (!trimmedAddress) {
      setFormError('Please enter a Delivery Address.');
      return;
    }

    setFormError(null);
    setSubmitting(true);

    try {
      const { distributorCode, distributorName } = resolveLoggedInDistributor();
      const timestamp = String(Date.now());
      const orderNo = `ORD-${new Date().getFullYear()}-${timestamp.slice(-6)}`;

      const newOrderPayload = {
        id: timestamp,
        orderNo,
        distributorName,
        distributorCode,
        date: getDDMMYYYY(new Date()),
        expectedDeliveryDate: formatDateForDisplay(expectedDate),
        status: 'Pending',
        deliveryLocation: trimmedAddress,
        warehouse: '',
        remarks: remarks.trim() || `Reorder: ${reorderTarget.productName}`,
        items: [
          {
            productId: Number(reorderTarget.id),
            productCode: reorderTarget.productCode,
            productName: reorderTarget.productName,
            packType: reorderTarget.packType,
            ptr: reorderTarget.ptr,
            scheme: reorderTarget.schemeLabel,
            quantity: parsedReorderQty,
            amount: reorderTarget.ptr * parsedReorderQty,
          },
        ],
      };

      const saved = await orderService.createOrder(newOrderPayload);
      const createdOrderNo = saved?.orderNo || orderNo;

      setReorderModalOpen(false);
      setReorderTarget(null);
      setSuccessMsg(
        `Reorder ${createdOrderNo} submitted for ${parsedReorderQty} Units of ${reorderTarget.productName}. Status: In Process (waiting for Super Admin acceptance).`
      );
      setTimeout(() => setSuccessMsg(null), 7000);
      await loadData(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to submit reorder. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = (format: 'csv' | 'excel' | 'pdf') => {
    setExportOpen(false);
    const exportRows = filtered.map((r) => ({
      'Product Code': r.productCode,
      'Product Name': r.productName,
      'Pack Type': r.packType,
      'PTR Rate (Rs.)': r.ptr,
      'My Current Stock (Units)': r.myStockQty,
      'Overall Quantity (Units)': r.overallQty,
      'Stock Status': r.stockStatus,
      'Reorder Status': r.inProcessOrderNo ? `In Process (${r.inProcessOrderNo} - ${r.inProcessQty} Units)` : 'Needs Reorder',
    }));

    if (format === 'csv') {
      const ws = XLSX.utils.json_to_sheet(exportRows);
      const csv = XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Distributor_Reorders.csv';
      a.click();
      URL.revokeObjectURL(url);
    } else if (format === 'excel') {
      const ws = XLSX.utils.json_to_sheet(exportRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Reorders');
      XLSX.writeFile(wb, 'Distributor_Reorders.xlsx');
    } else {
      const doc = new jsPDF();
      doc.setFontSize(14);
      doc.text('Distributor Low & Out of Stock Reorders', 14, 18);
      autoTable(doc, {
        startY: 26,
        head: [['Code', 'Product Name', 'My Stock', 'Overall Qty', 'Stock Status', 'Reorder Status']],
        body: filtered.map((r) => [
          r.productCode,
          r.productName,
          `${r.myStockQty} Units`,
          `${r.overallQty} Units`,
          r.stockStatus,
          r.inProcessOrderNo ? `In Process (${r.inProcessOrderNo})` : 'Needs Reorder',
        ]),
        styles: { fontSize: 8 },
        headStyles: { fillColor: [22, 60, 120] },
      });
      doc.save('Distributor_Reorders.pdf');
    }
  };

  const columns: Column<ReorderProductRow>[] = [
    {
      key: 'productName',
      label: 'Product Name',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-800">{r.productName}</p>
          <p className="text-xs text-slate-500">{r.company} · {r.category}</p>
        </div>
      ),
    },
    {
      key: 'productCode',
      label: 'Code',
      render: (r) => <span className="font-mono text-xs text-slate-600">{r.productCode}</span>,
    },
    {
      key: 'ptr',
      label: 'PTR Rate',
      render: (r) => <span className="font-semibold text-slate-800">₹{r.ptr.toLocaleString('en-IN')}</span>,
    },
    {
      key: 'myStockQty',
      label: 'My Stock',
      render: (r) => (
        <div>
          <span className={`font-semibold ${r.myStockQty <= 0 ? 'text-rose-600' : 'text-amber-600'}`}>
            {r.myStockQty.toLocaleString('en-IN')} Units
          </span>
          <p className="text-[11px] text-slate-400">Min: {r.reorderLevel}</p>
        </div>
      ),
    },
    {
      key: 'overallQty',
      label: 'Overall Quantity',
      render: (r) => (
        <span className={`font-semibold ${r.overallQty <= 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
          {r.overallQty.toLocaleString('en-IN')} Units
        </span>
      ),
    },
    {
      key: 'stockStatus',
      label: 'Stock / Process',
      render: (r) => (
        <div className="flex flex-col gap-1 items-start">
          <Badge variant={stockVariant[r.stockStatus]}>{r.stockStatus}</Badge>
          {r.inProcessOrderNo && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
              <Clock className="w-3 h-3" />
              In Process ({r.inProcessOrderNo} · {r.inProcessQty}u)
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => handleOpenReorder(r)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#163c78] hover:bg-[#112d59] text-white shadow-sm transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reorder
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedRow(r);
              setDrawerOpen(true);
            }}
            className="p-1.5 rounded-lg text-slate-500 hover:text-violet-700 hover:bg-[#163c78]/10 transition-colors cursor-pointer"
            title="View Product Details"
          >
            <Eye className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="max-w-7xl mx-auto">
      <PageHeader
        title="Reorder Functionality"
        subtitle="Low stock and out-of-stock products requiring replenishment. Reorders remain In Process until Super Admin approves."
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="relative" ref={exportRef}>
              <ActionButton
                variant="secondary"
                icon={<Download className="w-4 h-4" />}
                onClick={() => setExportOpen((o) => !o)}
              >
                Export <ChevronDown className="w-3.5 h-3.5 ml-0.5" />
              </ActionButton>
              {exportOpen && (
                <div className="absolute right-0 mt-2 w-44 bg-white rounded-xl border border-slate-200 shadow-lg z-30 py-1.5">
                  <button
                    type="button"
                    onClick={() => handleExport('csv')}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('excel')}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    Export Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('pdf')}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    Export PDF
                  </button>
                </div>
              )}
            </div>
          </div>
        }
      />

      {successMsg && (
        <div className="mb-4 flex items-center justify-between gap-3 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span className="font-medium">{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-600 hover:text-emerald-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <FilterBar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search product name, code, brand or category..."
        />
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          placeholder="All Low & Out of Stock"
          options={[
            { label: 'Low Stock', value: 'Low Stock' },
            { label: 'Out Of Stock', value: 'Out Of Stock' },
            { label: 'In Process Reorders', value: 'In Process' },
          ]}
        />
      </FilterBar>

      <TableCard>
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading your current stock and company availability...</div>
        ) : (
          <DataTable
            columns={columns}
            data={filtered}
            emptyMessage="All active products are sufficiently stocked above their reorder threshold."
          />
        )}
      </TableCard>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={selectedRow ? `${selectedRow.productName} Details` : 'Product Details'}
      >
        {selectedRow && (
          <div>
            <DrawerField label="Product Code" value={<span className="font-mono">{selectedRow.productCode}</span>} />
            <DrawerField label="Product Name" value={selectedRow.productName} />
            <DrawerField label="Manufacturer / Category" value={`${selectedRow.company} · ${selectedRow.category}`} />
            <DrawerField label="Pack Type" value={selectedRow.packType} />
            <DrawerField label="MRP / PTR Rate" value={`₹${selectedRow.mrp.toLocaleString('en-IN')} / ₹${selectedRow.ptr.toLocaleString('en-IN')}`} />
            <DrawerField label="My Current Stock" value={`${selectedRow.myStockQty.toLocaleString('en-IN')} Units (Min: ${selectedRow.reorderLevel})`} />
            <DrawerField label="Overall Quantity (Company)" value={`${selectedRow.overallQty.toLocaleString('en-IN')} Units`} />
            <DrawerField label="Active Scheme" value={selectedRow.schemeLabel} />
            <DrawerField
              label="Reorder Process Status"
              value={
                selectedRow.inProcessOrderNo
                  ? `In Process — ${selectedRow.inProcessOrderNo} (${selectedRow.inProcessQty} Units awaiting Super Admin acceptance)`
                  : 'No active pending reorder'
              }
            />
            <DrawerField
              label="Last Order Info"
              value={
                selectedRow.lastOrderedQty > 0
                  ? `${selectedRow.lastOrderedQty} Units (${selectedRow.lastOrderNo} on ${selectedRow.lastOrderDate})`
                  : 'No previous orders'
              }
            />
            <DrawerField
              label="Stock Status"
              value={<Badge variant={stockVariant[selectedRow.stockStatus]}>{selectedRow.stockStatus}</Badge>}
            />
            <div className="pt-4">
              <ActionButton
                variant="primary"
                icon={<RefreshCw className="w-4 h-4" />}
                onClick={() => {
                  setDrawerOpen(false);
                  handleOpenReorder(selectedRow);
                }}
              >
                Reorder This Product
              </ActionButton>
            </div>
          </div>
        )}
      </Drawer>

      <AnimatePresence>
        {reorderModalOpen && reorderTarget && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50"
              onClick={handleCloseReorder}
            />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
              >
                <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#163c78]/10 text-[#163c78] flex items-center justify-center">
                      <Package className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Reorder Product</h2>
                      <p className="text-xs text-slate-500">{reorderTarget.productName} ({reorderTarget.productCode})</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseReorder}
                    className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="px-6 py-5 space-y-4">
                  {formError && (
                    <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <span>{formError}</span>
                    </div>
                  )}

                  {reorderTarget.inProcessOrderNo && (
                    <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
                      <Clock className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <span>
                        Reorder <strong>{reorderTarget.inProcessOrderNo}</strong> ({reorderTarget.inProcessQty} Units) is currently <strong>In Process</strong> waiting for Super Admin approval.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Overall Quantity</p>
                      <p
                        className={`text-base font-bold mt-0.5 ${
                          reorderTarget.overallQty <= 0
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {reorderTarget.overallQty.toLocaleString('en-IN')} Units
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">My Stock</p>
                      <p className={`text-sm font-bold mt-0.5 ${reorderTarget.myStockQty <= 0 ? 'text-rose-600' : 'text-amber-600'}`}>
                        {reorderTarget.myStockQty.toLocaleString('en-IN')} Units
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">PTR Rate</p>
                      <p className="text-sm font-bold text-slate-800 mt-0.5">₹{reorderTarget.ptr.toLocaleString('en-IN')}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Scheme</p>
                      <p className="text-sm font-semibold text-[#163c78] mt-0.5 truncate" title={reorderTarget.schemeLabel}>
                        {reorderTarget.schemeLabel}
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Reorder Quantity *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={reorderTarget.overallQty > 0 ? reorderTarget.overallQty : undefined}
                      step={1}
                      value={reorderQty}
                      onChange={(e) => setReorderQty(e.target.value)}
                      placeholder="Enter quantity to reorder (e.g. 50)"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#163c78]/25 focus:border-[#163c78]"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Maximum available from company inventory: {reorderTarget.overallQty.toLocaleString('en-IN')} Units
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Expected Delivery Date *
                      </label>
                      <input
                        type="date"
                        value={expectedDate}
                        min={getYYYYMMDD(new Date())}
                        onChange={(e) => setExpectedDate(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#163c78]/25 focus:border-[#163c78]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Delivery Address *
                      </label>
                      <input
                        type="text"
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        placeholder="Enter delivery address"
                        className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#163c78]/25 focus:border-[#163c78]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Remarks
                    </label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Optional reorder remarks"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#163c78]/25 focus:border-[#163c78]"
                    />
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-sm">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal ({validQty ? parsedReorderQty : 0} × ₹{reorderTarget.ptr.toLocaleString('en-IN')})</span>
                      <span>₹{lineSubtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>GST (12%)</span>
                      <span>₹{gstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                      <span>Estimated Total</span>
                      <span>₹{estimatedGrandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 px-6 py-4 bg-slate-50 border-t border-slate-100">
                  <ActionButton variant="secondary" onClick={handleCloseReorder} disabled={submitting}>
                    Cancel
                  </ActionButton>
                  <ActionButton
                    variant="primary"
                    icon={<RefreshCw className="w-4 h-4" />}
                    onClick={handleSubmitReorder}
                    disabled={submitting || reorderTarget.overallQty <= 0}
                  >
                    {submitting ? 'Submitting...' : 'Submit Reorder'}
                  </ActionButton>
                </div>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
