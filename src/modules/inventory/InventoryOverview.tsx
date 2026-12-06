import { useState, useEffect } from 'react';
import { Download, Filter, Package, AlertTriangle, ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import {
  PageHeader,
  FilterBar,
  SearchInput,
  SelectFilter,
  ActionButton,
  TableCard,
  DataTable,
  Badge,
  SummaryCard,
} from './components/shared';
import { type Column } from './components/shared';
import { inventoryService } from '../../services/inventoryService';
import { productService } from '../../services/productService';
import { inwardStockService } from '../../services/inwardStockService';
import { outwardStockService } from '../../services/outwardStockService';

interface StockItem {
  id: string;
  productName: string;
  category: string;
  qty: number;
  value: string;
  status: 'In Stock' | 'Low Stock' | 'Out of Stock';
}

export default function InventoryOverview() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [summary, setSummary] = useState({
    totalValue: 0,
    lowStockCount: 0,
    inwardQtyMonth: 0,
    outwardQtyMonth: 0,
  });

  useEffect(() => {
    Promise.allSettled([
      inventoryService.loadInventory(),
      productService.loadProducts(),
      inwardStockService.getAll(),
      outwardStockService.getAll(),
    ]).then(([invRes, prodRes, inwRes, outRes]) => {
      const invList = invRes.status === 'fulfilled' && Array.isArray(invRes.value) ? invRes.value : [];
      const products = prodRes.status === 'fulfilled' && Array.isArray(prodRes.value) ? prodRes.value : [];
      const inwards = inwRes.status === 'fulfilled' && Array.isArray(inwRes.value) ? inwRes.value : [];
      const outwards = outRes.status === 'fulfilled' && Array.isArray(outRes.value) ? outRes.value : [];

      const byProduct = new Map<string, { qty: number; value: number; category: string; threshold: number }>();
      products.forEach((p: any) => {
        byProduct.set(p.name, {
          qty: 0,
          value: 0,
          category: p.category || p.categoryName || 'General',
          threshold: Number(p.reorderLevel || p.minStock || 20),
        });
      });

      let totalValue = 0;
      invList.forEach((rec: any) => {
        const pName = rec.productName || 'Unknown Product';
        const qty = Number(rec.availableQty || 0);
        const val = qty * Number(rec.ptr || 0);
        totalValue += val;
        const entry = byProduct.get(pName) || { qty: 0, value: 0, category: 'General', threshold: 20 };
        entry.qty += qty;
        entry.value += val;
        byProduct.set(pName, entry);
      });

      const items: StockItem[] = Array.from(byProduct.entries()).map(([productName, info], idx) => {
        let status: StockItem['status'] = 'In Stock';
        if (info.qty <= 0) status = 'Out of Stock';
        else if (info.qty < info.threshold) status = 'Low Stock';
        return {
          id: String(idx + 1),
          productName,
          category: info.category,
          qty: info.qty,
          value: `₹ ${Math.round(info.value).toLocaleString('en-IN')}`,
          status,
        };
      });

      const now = new Date();
      const sameMonth = (dt?: string) => {
        if (!dt) return false;
        const d = new Date(dt);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      };

      const inwardQtyMonth = inwards
        .filter((i: any) => sameMonth(i.date || i.createdAt))
        .reduce((s: number, i: any) => s + Number(i.totalQuantity || 0), 0);
      const outwardQtyMonth = outwards
        .filter((o: any) => sameMonth(o.date || o.createdAt))
        .reduce((s: number, o: any) => s + Number(o.totalQuantity || 0), 0);

      setStockItems(items);
      setSummary({
        totalValue,
        lowStockCount: items.filter((i) => i.status === 'Low Stock' || i.status === 'Out of Stock').length,
        inwardQtyMonth,
        outwardQtyMonth,
      });
    });
  }, []);

  const columns: Column<StockItem>[] = [
    { key: 'productName', label: 'Product', render: (row) => <span className="font-semibold text-slate-900">{row.productName}</span> },
    { key: 'category', label: 'Category' },
    { key: 'qty', label: 'Total Qty', render: (row) => <span className="font-mono text-slate-700">{row.qty}</span> },
    { key: 'value', label: 'Est. Value', render: (row) => <span className="font-bold text-slate-800">{row.value}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        const variant = row.status === 'In Stock' ? 'success' : row.status === 'Low Stock' ? 'warning' : 'danger';
        return <Badge variant={variant}>{row.status}</Badge>;
      },
    },
  ];

  const filteredData = stockItems.filter((item) => {
    const matchSearch = item.productName.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter ? item.status === statusFilter : true;
    return matchSearch && matchStatus;
  });

  const formattedTotalVal = summary.totalValue >= 10000000
    ? `₹ ${(summary.totalValue / 10000000).toFixed(2)} Cr`
    : summary.totalValue >= 100000
      ? `₹ ${(summary.totalValue / 100000).toFixed(2)} L`
      : `₹ ${Math.round(summary.totalValue).toLocaleString('en-IN')}`;

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Inventory Overview"
        subtitle="Global stock valuation and real-time inventory levels."
        actions={
          <ActionButton variant="secondary" icon={<Download className="w-4 h-4" />}>Export Report</ActionButton>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <SummaryCard
          title="Total Stock Value"
          value={formattedTotalVal}
          subtitle="Across all warehouses"
          icon={<Package className="w-6 h-6" />}
          colorClass="text-[#163c78]"
          bgClass="bg-[#163c78]/10"
        />
        <SummaryCard
          title="Items Low in Stock"
          value={String(summary.lowStockCount)}
          subtitle="Requires reordering"
          icon={<AlertTriangle className="w-6 h-6" />}
          colorClass="text-amber-600"
          bgClass="bg-amber-50"
        />
        <SummaryCard
          title="Stock Inward (This Month)"
          value={summary.inwardQtyMonth.toLocaleString('en-IN')}
          subtitle="Units received"
          icon={<ArrowDownToLine className="w-6 h-6" />}
          colorClass="text-emerald-600"
          bgClass="bg-emerald-50"
        />
        <SummaryCard
          title="Stock Outward (This Month)"
          value={summary.outwardQtyMonth.toLocaleString('en-IN')}
          subtitle="Units dispatched"
          icon={<ArrowUpFromLine className="w-6 h-6" />}
          colorClass="text-blue-600"
          bgClass="bg-blue-50"
        />
      </div>

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search products..." />
        <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600">Filters:</span>
        </div>
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'In Stock', value: 'In Stock' },
            { label: 'Low Stock', value: 'Low Stock' },
            { label: 'Out of Stock', value: 'Out of Stock' },
          ]}
          placeholder="All Status"
        />
      </FilterBar>

      <TableCard>
        <DataTable
          columns={columns}
          data={filteredData}
          emptyMessage="No stock items found."
        />
      </TableCard>
    </div>
  );
}
