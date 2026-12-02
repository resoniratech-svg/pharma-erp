import { useState, useMemo, useEffect } from 'react';
import { Package, AlertCircle, Clock, CheckCircle2 } from 'lucide-react';
import {
  PageHeader,
  FilterBar,
  SearchInput,
  SelectFilter,
  TableCard,
  DataTable,
  Badge,
  SummaryCard,
  type Column,
  type BadgeVariant,
} from './components/shared';
import { retailerStockService, type RetailerStockRecord } from '../../services/retailerStockService';
import { productService, type Product } from '../../services/productService';
import { batchService, type BatchRecord } from '../../services/batchService';

interface RetailerStockRow {
  id: string;
  productCode: string;
  productName: string;
  batchNumber: string;
  category: string;
  packType: string;
  linkedDistributor: string;
  availableQuantity: number;
  expiryDate: string;
  mrp: number;
  ptr: number;
  status: 'In Stock' | 'Low Stock' | 'Out of Stock' | 'Near Expiry';
}

export default function RetailerCurrentStock() {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [batchFilter, setBatchFilter] = useState('');

  const [rawStock, setRawStock] = useState<RetailerStockRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<BatchRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [referenceNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      retailerStockService.loadRetailerStock(),
      productService.loadProducts().catch(() => [] as Product[]),
      batchService.loadBatches().catch(() => [] as BatchRecord[]),
    ])
      .then(([stockRows, prodList, batchList]) => {
        if (cancelled) return;
        setLoadError(null);
        setRawStock(Array.isArray(stockRows) ? stockRows : []);
        setProducts(Array.isArray(prodList) ? prodList : []);
        setBatches(Array.isArray(batchList) ? batchList : []);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load retailer current stock.');
        setRawStock([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const stockData = useMemo<RetailerStockRow[]>(() => {
    return rawStock.map((inv) => {
      const product = products.find((p) => p.code === inv.productCode || Number(p.id) === inv.productId);
      const batch = batches.find(
        (b) =>
          (inv.batchNo && inv.batchNo !== '—' && b.batchNo === inv.batchNo) ||
          (b.productCode && b.productCode === inv.productCode)
      );

      const resolvedBatch = inv.batchNo && inv.batchNo !== '—' ? inv.batchNo : (batch?.batchNo || '—');
      const minStock = inv.reorderLevel || (product?.reorderLevel ? Number(product.reorderLevel) : 50);
      const rawExpiry = inv.expiryDate || batch?.expDate || '';

      let status: RetailerStockRow['status'] = 'In Stock';
      if (inv.availableQty <= 0) {
        status = 'Out of Stock';
      } else if (rawExpiry) {
        const exp = new Date(rawExpiry);
        const daysToExpiry = Math.ceil((exp.getTime() - referenceNow) / (1000 * 3600 * 24));
        if (!isNaN(daysToExpiry) && daysToExpiry <= 90 && daysToExpiry > 0) {
          status = 'Near Expiry';
        } else if (inv.availableQty <= minStock) {
          status = 'Low Stock';
        }
      } else if (inv.availableQty <= minStock) {
        status = 'Low Stock';
      }

      const formatExpDate = (dateStr: string) => {
        if (!dateStr || dateStr === 'N/A') return '—';
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return dateStr;
        return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      };

      const mrpVal = inv.mrp > 0 ? inv.mrp : (product?.mrp ? Number(product.mrp) : 0);
      const ptrVal = inv.ptr > 0 ? inv.ptr : (product?.ptr ? Number(product.ptr) : 0);

      return {
        id: inv.id,
        productCode: inv.productCode,
        productName: inv.productName || product?.name || 'Unknown Product',
        batchNumber: resolvedBatch,
        category: inv.category || product?.category || 'General',
        packType: inv.packType || product?.packingType || 'Pack',
        linkedDistributor: inv.linkedDistributorName || 'Linked Distributor',
        availableQuantity: Math.max(0, inv.availableQty || 0),
        expiryDate: formatExpDate(rawExpiry),
        mrp: mrpVal,
        ptr: ptrVal,
        status,
      };
    });
  }, [rawStock, products, batches, referenceNow]);

  const filteredData = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockData.filter((item) => {
      const matchSearch =
        !q ||
        item.productCode.toLowerCase().includes(q) ||
        item.productName.toLowerCase().includes(q);
      const matchCategory = !categoryFilter || item.category === categoryFilter;
      const matchStatus = !statusFilter || item.status === statusFilter;
      const matchBatch = !batchFilter || item.batchNumber.toLowerCase().includes(batchFilter.toLowerCase());
      return matchSearch && matchCategory && matchStatus && matchBatch;
    });
  }, [stockData, search, categoryFilter, statusFilter, batchFilter]);

  const metrics = useMemo(() => {
    const totalProducts = new Set(stockData.map((d) => d.productCode)).size;
    const totalQty = stockData.reduce((sum, item) => sum + item.availableQuantity, 0);
    const lowStock = stockData.filter((d) => d.status === 'Low Stock' || d.status === 'Out of Stock').length;
    const nearExpiry = stockData.filter((d) => d.status === 'Near Expiry').length;
    return { totalProducts, totalQty, lowStock, nearExpiry };
  }, [stockData]);

  const uniqueCategories = useMemo(
    () => Array.from(new Set(stockData.map((item) => item.category))),
    [stockData]
  );

  const columns: Column<RetailerStockRow>[] = [
    { key: 'productCode', label: 'Product Code' },
    {
      key: 'productName',
      label: 'Product Name',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.productName}</p>
          <p className="text-xs text-slate-500">{row.packType}</p>
        </div>
      ),
    },
    { key: 'batchNumber', label: 'Batch Number' },
    { key: 'category', label: 'Category' },
    { key: 'linkedDistributor', label: 'Supplied By' },
    { key: 'expiryDate', label: 'Expiry Date' },
    {
      key: 'mrp',
      label: 'Pricing',
      render: (row) => (
        <div>
          <p className="text-sm">MRP: ₹{row.mrp.toFixed(2)}</p>
          <p className="text-xs text-slate-500 font-medium">PTR: ₹{row.ptr.toFixed(2)}</p>
        </div>
      ),
    },
    {
      key: 'availableQuantity',
      label: 'Available Qty',
      render: (row) => <span className="font-semibold text-slate-900">{row.availableQuantity.toLocaleString('en-IN')}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        let variant: BadgeVariant = 'neutral';
        if (row.status === 'In Stock') variant = 'success';
        else if (row.status === 'Low Stock' || row.status === 'Near Expiry') variant = 'warning';
        else if (row.status === 'Out of Stock') variant = 'danger';
        return <Badge variant={variant}>{row.status}</Badge>;
      },
    },
  ];

  return (
    <div className="animate-in fade-in duration-500 space-y-6">
      <PageHeader
        title="Current Stock"
        subtitle="Real-time retailer stock replenished when your linked distributor approves orders and reorders."
      />

      {loadError && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-700">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6">
        <SummaryCard
          title="Total Products"
          value={metrics.totalProducts.toLocaleString()}
          icon={<Package className="w-6 h-6" />}
          colorClass="text-blue-600"
          bgClass="bg-blue-50"
        />
        <SummaryCard
          title="Total Available Qty"
          value={metrics.totalQty.toLocaleString()}
          icon={<CheckCircle2 className="w-6 h-6" />}
          colorClass="text-emerald-600"
          bgClass="bg-emerald-50"
        />
        <SummaryCard
          title="Low/Out of Stock"
          value={metrics.lowStock.toLocaleString()}
          subtitle="Needs Replenishment"
          icon={<AlertCircle className="w-6 h-6" />}
          colorClass="text-rose-600"
          bgClass="bg-rose-50"
        />
        <SummaryCard
          title="Near Expiry Batches"
          value={metrics.nearExpiry.toLocaleString()}
          subtitle="Action Required"
          icon={<Clock className="w-6 h-6" />}
          colorClass="text-amber-600"
          bgClass="bg-amber-50"
        />
      </div>

      <TableCard>
        <FilterBar>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search by Product Name or Code..."
          />
          <SelectFilter
            value={categoryFilter}
            onChange={setCategoryFilter}
            options={uniqueCategories.map((c) => ({ value: c, label: c }))}
            placeholder="All Categories"
          />
          <SelectFilter
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'In Stock', label: 'In Stock' },
              { value: 'Low Stock', label: 'Low Stock' },
              { value: 'Out of Stock', label: 'Out of Stock' },
              { value: 'Near Expiry', label: 'Near Expiry' },
            ]}
            placeholder="All Statuses"
          />
          <SearchInput
            value={batchFilter}
            onChange={setBatchFilter}
            placeholder="Filter by Batch..."
          />
        </FilterBar>

        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading your current stock from database...</div>
        ) : (
          <DataTable
            columns={columns}
            data={filteredData}
            emptyMessage="No stock in retailer inventory yet. Orders accepted by your linked distributor will appear here."
          />
        )}
      </TableCard>
    </div>
  );
}
