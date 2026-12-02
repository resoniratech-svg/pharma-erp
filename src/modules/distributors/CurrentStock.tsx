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
  SummaryCard
} from './components/shared';
import { type Column, type BadgeVariant } from './components/shared';

// Import existing production services
import { distributorStockService, type DistributorStockRecord } from '../../services/distributorStockService';
import { productService } from '../../services/productService';
import { batchService } from '../../services/batchService';

interface StockRow {
  id: string;
  productCode: string;
  productName: string;
  batchNumber: string;
  category: string;
  packType: string;
  availableQuantity: number;
  reservedQuantity: number;
  freeQuantity: number;
  damagedQuantity: number;
  quarantineQuantity: number;
  expiryDate: string;
  mrp: number;
  ptr: number;
  status: 'In Stock' | 'Low Stock' | 'Out of Stock' | 'Near Expiry';
  isAvailableForOrdering: boolean;
  rawRecord: DistributorStockRecord;
}

export default function CurrentStock() {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [expiryFilter, setExpiryFilter] = useState('');

  const [rawInventory, setRawInventory] = useState<DistributorStockRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      distributorStockService.loadDistributorStock(),
      productService.loadProducts().catch(() => []),
      batchService.loadBatches().catch(() => []),
    ])
      .then(([stockRows]) => {
        if (!cancelled) {
          setLoadError(null);
          setRawInventory(Array.isArray(stockRows) ? stockRows : []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load current stock from server.');
          setRawInventory([]);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleRetailAvailability = async (id: string) => {
    const existing = rawInventory.find((r) => r.id === id);
    if (!existing) return;
    const nextValue = !existing.isAvailableForOrdering;
    setRawInventory((prev) =>
      prev.map((record) =>
        record.id === id ? { ...record, isAvailableForOrdering: nextValue } : record
      )
    );
    try {
      const updated = await distributorStockService.toggleRetailAvailability(id, nextValue);
      setRawInventory((prev) =>
        prev.map((record) => (record.id === id ? updated : record))
      );
    } catch {
      setRawInventory((prev) =>
        prev.map((record) =>
          record.id === id ? { ...record, isAvailableForOrdering: existing.isAvailableForOrdering } : record
        )
      );
    }
  };

  const stockData = useMemo<StockRow[]>(() => {
    const products = productService.getProducts();
    const batches = batchService.getAll();

    return rawInventory.map(inv => {
      const product = products.find(p => p.code === inv.productCode || Number(p.id) === inv.productId);
      const batch = batches.find(b =>
        (inv.batchNo && inv.batchNo !== '—' && b.batchNo === inv.batchNo) ||
        (b.productCode && b.productCode === inv.productCode)
      );

      const resolvedBatchNumber = (inv.batchNo && inv.batchNo !== '—')
        ? inv.batchNo
        : (batch?.batchNo || '—');

      const packType = inv.packType || product?.packingType || 'Pack';

      const minStock = inv.reorderLevel || (product?.reorderLevel ? Number(product.reorderLevel) : 50);
      let status: StockRow['status'] = 'In Stock';

      const rawExpiryDate = inv.expiryDate || batch?.expDate || '';

      if (inv.availableQty <= 0) {
        status = 'Out of Stock';
      } else if (rawExpiryDate) {
        const today = new Date();
        const exp = new Date(rawExpiryDate);
        const daysToExpiry = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 3600 * 24));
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
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        return `${day}/${month}/${year}`;
      };

      const mrpVal = inv.mrp > 0 ? inv.mrp : (product?.mrp ? Number(product.mrp) : 0);
      const ptrVal = inv.ptr > 0 ? inv.ptr : (product?.ptr ? Number(product.ptr) : 0);

      return {
        id: inv.id,
        productCode: inv.productCode,
        productName: inv.productName || product?.name || 'Unknown Product',
        batchNumber: resolvedBatchNumber,
        category: inv.category || product?.category || 'General',
        packType,
        availableQuantity: Math.max(0, inv.availableQty || 0),
        reservedQuantity: 0,
        freeQuantity: 0,
        damagedQuantity: 0,
        quarantineQuantity: 0,
        expiryDate: formatExpDate(rawExpiryDate),
        mrp: mrpVal,
        ptr: ptrVal,
        status,
        isAvailableForOrdering: inv.isAvailableForOrdering,
        rawRecord: inv
      };
    });
  }, [rawInventory]);

  const filteredData = useMemo(() => {
    return stockData.filter(item => {
      const searchLower = search.toLowerCase();
      const matchSearch = 
        item.productCode.toLowerCase().includes(searchLower) ||
        item.productName.toLowerCase().includes(searchLower);

      const matchCategory = categoryFilter ? item.category === categoryFilter : true;
      const matchStatus = statusFilter ? item.status === statusFilter : true;
      const matchBatch = batchFilter ? item.batchNumber.toLowerCase().includes(batchFilter.toLowerCase()) : true;
      
      let matchExpiry = true;
      if (expiryFilter) {
        if (expiryFilter === 'Expired' && item.expiryDate !== 'N/A') {
          const parts = item.expiryDate.split('/');
          if (parts.length === 3) {
             const exp = new Date(Number(parts[2]), Number(parts[1])-1, Number(parts[0]));
             if (exp >= new Date()) matchExpiry = false;
          }
        } else if (expiryFilter === 'Near Expiry') {
             matchExpiry = item.status === 'Near Expiry';
        }
      }

      return matchSearch && matchCategory && matchStatus && matchBatch && matchExpiry;
    });
  }, [stockData, search, categoryFilter, statusFilter, batchFilter, expiryFilter]);

  const metrics = useMemo(() => {
    const totalProducts = new Set(stockData.map(d => d.productCode)).size;
    const totalQty = stockData.reduce((sum, item) => sum + item.availableQuantity, 0);
    const lowStock = stockData.filter(d => d.status === 'Low Stock' || d.status === 'Out of Stock').length;
    const nearExpiry = stockData.filter(d => d.status === 'Near Expiry').length;

    return { totalProducts, totalQty, lowStock, nearExpiry };
  }, [stockData]);

  const uniqueCategories = useMemo(() => Array.from(new Set(stockData.map(item => item.category))), [stockData]);

  const columns: Column<StockRow>[] = [
    { key: 'productCode', label: 'Product Code' },
    { 
      key: 'productName', 
      label: 'Product Name',
      render: (row: any) => (
        <div>
          <p className="font-medium text-slate-900">{row.productName}</p>
          <p className="text-xs text-slate-500">{row.packType}</p>
        </div>
      )
    },
    { key: 'batchNumber', label: 'Batch Number' },
    { key: 'category', label: 'Category' },
    { key: 'expiryDate', label: 'Expiry Date' },
    { 
      key: 'mrp', 
      label: 'Pricing',
      render: (row: any) => (
        <div>
          <p className="text-sm">MRP: ₹{row.mrp.toFixed(2)}</p>
          <p className="text-xs text-slate-500 font-medium text-slate-700">PTR: ₹{row.ptr.toFixed(2)}</p>
        </div>
      )
    },
    { 
      key: 'ptr', 
      label: 'Distributor Selling Price',
      render: (row: any) => <span className="font-semibold text-slate-900">₹{row.ptr.toFixed(2)}</span>
    },
    { 
      key: 'availableQuantity', 
      label: 'Available',
      render: (row: any) => <span className="font-semibold">{row.availableQuantity}</span>
    },
    { key: 'reservedQuantity', label: 'Reserved' },
    { key: 'damagedQuantity', label: 'Damaged Qty' },
    { key: 'quarantineQuantity', label: 'Quarantine Qty' },
    {
      key: 'status',
      label: 'Status',
      render: (row: any) => {
        let variant: BadgeVariant = 'neutral';
        switch (row.status) {
          case 'In Stock': variant = 'success'; break;
          case 'Low Stock': variant = 'warning'; break;
          case 'Out of Stock': variant = 'danger'; break;
          case 'Near Expiry': variant = 'warning'; break;
        }
        return <Badge variant={variant}>{row.status}</Badge>;
      }
    },
    {
      key: 'isAvailableForOrdering',
      label: 'Retail Availability',
      render: (row: any) => (
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleToggleRetailAvailability(row.id)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
              row.isAvailableForOrdering ? 'bg-violet-600' : 'bg-slate-200'
            }`}
            aria-label="Toggle retail availability"
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                row.isAvailableForOrdering ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
          <span className="text-xs font-semibold text-slate-600 min-w-[24px]">
            {row.isAvailableForOrdering ? 'Yes' : 'No'}
          </span>
        </div>
      )
    }
  ];

  return (
    <div className="animate-in fade-in duration-500 space-y-6">
      <PageHeader
        title="Distributor Inventory"
        subtitle="Manage your inventory levels and control product visibility in the Retailer Product Catalog."
      />

      {loadError && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-700">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Metrics Row */}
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
            options={uniqueCategories.map(c => ({ value: c, label: c }))}
            placeholder="All Categories"
          />
          <SelectFilter
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'In Stock', label: 'In Stock' },
              { value: 'Low Stock', label: 'Low Stock' },
              { value: 'Out of Stock', label: 'Out of Stock' },
              { value: 'Near Expiry', label: 'Near Expiry' }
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
          <div className="py-16 text-center text-sm text-slate-500">Loading current distributor stock from database...</div>
        ) : (
          <DataTable
            columns={columns}
            data={filteredData}
            emptyMessage="No stock in distributor inventory yet. Approved purchase orders and reorders will replenish your stock here."
          />
        )}
      </TableCard>
    </div>
  );
}
