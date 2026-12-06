import { useState, useEffect } from 'react';
import { Store, TrendingUp, Users } from 'lucide-react';
import {
  PageHeader,
  FilterBar,
  SearchInput,
  TableCard,
  DataTable,
  Badge,
  ExportButton,
  SummaryCard
} from './components/shared';
import { type Column } from './components/shared';
import { distributorMasterService } from '../../services/distributorMasterService';
import { billingService } from '../../services/billingService';

interface Franchise {
  id: string;
  name: string;
  location: string;
  revenue: string;
  growth: string;
  status: 'Active' | 'Warning' | 'Inactive';
}

export default function FranchiseMonitoring() {
  const [search, setSearch] = useState('');
  const [franchises, setFranchises] = useState<Franchise[]>([]);
  const [totalRevenueNum, setTotalRevenueNum] = useState(0);

  useEffect(() => {
    Promise.allSettled([
      distributorMasterService.fetchFromApi(),
      billingService.loadInvoices(),
    ]).then(([distRes, invRes]) => {
      const distributors = distRes.status === 'fulfilled' && Array.isArray(distRes.value) ? distRes.value : [];
      const invoices = invRes.status === 'fulfilled' && Array.isArray(invRes.value) ? invRes.value : [];

      const revenueByName = new Map<string, number>();
      let grandRev = 0;
      invoices.forEach((inv: any) => {
        const key = String(inv.customerName || '').trim().toLowerCase();
        const amt = Number(inv.grandTotal || 0);
        grandRev += amt;
        if (key) revenueByName.set(key, (revenueByName.get(key) || 0) + amt);
      });
      setTotalRevenueNum(grandRev);

      const mapped: Franchise[] = distributors.map((d: any) => {
        const name = d.name || 'Distributor';
        const rev = revenueByName.get(name.trim().toLowerCase()) || 0;
        const formattedRev = rev >= 100000
          ? `₹ ${(rev / 100000).toFixed(2)} L`
          : `₹ ${Math.round(rev).toLocaleString('en-IN')}`;
        const isActive = d.isActive !== false && d.status !== 'Inactive';
        return {
          id: String(d.id),
          name,
          location: [d.city, d.state, d.address].filter(Boolean).slice(0, 2).join(', ') || '-',
          revenue: formattedRev,
          growth: '0%',
          status: isActive ? 'Active' : 'Inactive',
        };
      });
      setFranchises(mapped);
    });
  }, []);

  const columns: Column<Franchise>[] = [
    { key: 'name', label: 'Franchise Name', render: (row) => <span className="font-semibold text-slate-900">{row.name}</span> },
    { key: 'location', label: 'Location' },
    { key: 'revenue', label: 'YTD Revenue', render: (row) => <span className="font-bold text-slate-700">{row.revenue}</span> },
    { key: 'growth', label: 'YoY Growth', render: (row) => <span className={row.growth.startsWith('+') ? 'text-emerald-600 font-medium' : 'text-slate-500 font-medium'}>{row.growth}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        const variant = row.status === 'Active' ? 'success' : row.status === 'Warning' ? 'warning' : 'neutral';
        return <Badge variant={variant}>{row.status}</Badge>;
      },
    }
  ];

  const filteredData = franchises.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()));
  const activeCount = franchises.filter(f => f.status === 'Active').length;
  const formattedTotalRev = totalRevenueNum >= 10000000
    ? `₹ ${(totalRevenueNum / 10000000).toFixed(2)} Cr`
    : totalRevenueNum >= 100000
      ? `₹ ${(totalRevenueNum / 100000).toFixed(2)} L`
      : `₹ ${Math.round(totalRevenueNum).toLocaleString('en-IN')}`;

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Franchise Monitoring"
        subtitle="Evaluate franchise performance and partnership growth metrics."
        breadcrumb={[{ label: 'Super Admin' }, { label: 'Franchise Monitoring' }]}
        actions={<ExportButton />}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        <SummaryCard title="Active Franchises" value={String(activeCount)} icon={<Store className="w-6 h-6" />} colorClass="text-[#163c78]" bgClass="bg-violet-100" />
        <SummaryCard title="Total Franchise Revenue" value={formattedTotalRev} icon={<TrendingUp className="w-6 h-6" />} colorClass="text-emerald-600" bgClass="bg-emerald-100" />
        <SummaryCard title="Total Partners" value={String(franchises.length)} icon={<Users className="w-6 h-6" />} colorClass="text-blue-600" bgClass="bg-blue-100" />
      </div>

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search franchise..." />
      </FilterBar>

      <TableCard>
        <DataTable columns={columns} data={filteredData} />
      </TableCard>
    </div>
  );
}
