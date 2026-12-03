import { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, Download, Filter, MapPin, Trash2, Upload, FileSpreadsheet } from 'lucide-react';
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
} from './components/shared';
import { type Column } from './components/shared';
import { validateCheckIn } from '../../utils/attendanceValidation';
import { chemistVisitService, type ChemistVisit } from '../../services/chemistVisitService';
import { distributorMasterService, type DistributorMasterRecord } from '../../services/distributorMasterService';
import { VisitExcelImportModal } from '../../components/visits/VisitExcelImportModal';
import { ProductMultiSelect } from '../../components/visits/ProductMultiSelect';
import { exportVisitsToExcel } from '../../utils/visitExcelUtils';

export default function StockistVisits() {
  const [visits, setVisits] = useState<ChemistVisit[]>([]);
  const [stockists, setStockists] = useState<DistributorMasterRecord[]>([]);
  const [selectedStockistId, setSelectedStockistId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Doctor Visit Entry mirrored fields adapted for Stockists
  const [stockistName, setStockistName] = useState('');
  const [stockistType, setStockistType] = useState('Wholesale Distributor');
  const [firmLocation, setFirmLocation] = useState('');
  const [mobile, setMobile] = useState('');
  const [visitDate, setVisitDate] = useState(new Date().toISOString().split('T')[0]);
  const [visitTime, setVisitTime] = useState('');
  const [visitType, setVisitType] = useState<ChemistVisit['visitType']>('Routine Visit');
  const [stockistClass, setStockistClass] = useState<'A' | 'B' | 'C'>('B');
  const [productsDiscussed, setProductsDiscussed] = useState('');
  const [samplesGiven, setSamplesGiven] = useState('0');
  const [quantitySummary, setQuantitySummary] = useState('');
  const [businessPotential, setBusinessPotential] = useState<'High' | 'Medium' | 'Low'>('Medium');
  const [nextFollowUp, setNextFollowUp] = useState('');
  const [remarks, setRemarks] = useState('');
  const [status, setStatus] = useState<ChemistVisit['status']>('Scheduled');

  const mrId = Number(localStorage.getItem('mrId') || '0');

  const loadData = useCallback(async () => {
    try {
      const activeRole = localStorage.getItem('activeRole')?.toLowerCase();
      let loadedVisits: ChemistVisit[] = [];

      if (activeRole === 'super-admin' || activeRole === 'super_admin' || activeRole === 'admin') {
        loadedVisits = await chemistVisitService.loadAllChemistVisits('STOCKIST');
      } else if (mrId > 0) {
        loadedVisits = await chemistVisitService.loadChemistVisits(mrId, 'STOCKIST');
      } else {
        loadedVisits = await chemistVisitService.loadAllChemistVisits('STOCKIST');
      }

      setVisits(loadedVisits.filter((v) => v.partyType === 'STOCKIST'));

      const loadedStockists = await distributorMasterService
        .load()
        .catch(() => distributorMasterService.getAll());
      setStockists((loadedStockists || []).filter((s) => s.status !== 'Inactive'));
    } catch (error) {
      console.error('Failed to load stockist visits:', error);
    }
  }, [mrId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectStockist = (idStr: string) => {
    setSelectedStockistId(idStr);
    if (idStr === 'NEW_STOCKIST') {
      setStockistName('');
      setFirmLocation('');
      setMobile('');
      return;
    }
    const found = stockists.find((s) => String(s.id) === idStr);
    if (found) {
      setStockistName(found.name);
      setFirmLocation(found.address || found.state || '');
      setMobile(found.mobileNumber || '');
    } else {
      setStockistName('');
      setFirmLocation('');
      setMobile('');
    }
  };

  const resetForm = () => {
    setSelectedStockistId('');
    setStockistName('');
    setStockistType('Wholesale Distributor');
    setFirmLocation('');
    setMobile('');
    setVisitDate(new Date().toISOString().split('T')[0]);
    setVisitTime('');
    setVisitType('Routine Visit');
    setStockistClass('B');
    setProductsDiscussed('');
    setSamplesGiven('0');
    setQuantitySummary('');
    setBusinessPotential('Medium');
    setNextFollowUp('');
    setRemarks('');
    setStatus('Scheduled');
  };

  const handleAddVisit = async () => {
    if (!validateCheckIn()) return;

    if (!selectedStockistId) {
      alert('Please select a Stockist from the list.');
      return;
    }
    if (!stockistName.trim() || stockistName.trim().length < 3) {
      alert('Stockist Name must be at least 3 characters long.');
      return;
    }
    if (!firmLocation.trim() || firmLocation.trim().length < 3) {
      alert('Firm / Hub / Location must be at least 3 characters long.');
      return;
    }
    if (!mobile.trim() || mobile.trim().length !== 10) {
      alert('Mobile Number is mandatory and must be exactly 10 digits.');
      return;
    }
    if (!visitDate) {
      alert('Visit Date is required.');
      return;
    }

    const attendanceRecords = JSON.parse(localStorage.getItem('web_attendance_records') || '[]');
    const todayRecord =
      attendanceRecords.find((r: { date: string; latitude: number; longitude: number }) => r.date === visitDate) ||
      attendanceRecords[0];
    const visitLat = todayRecord ? String(todayRecord.latitude) : '18.4469';
    const visitLng = todayRecord ? String(todayRecord.longitude) : '79.1331';

    const now = new Date();
    const finalVisitTime =
      visitTime || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });

    const matchedStockist =
      selectedStockistId !== 'NEW_STOCKIST'
        ? stockists.find((s) => String(s.id) === selectedStockistId)
        : undefined;

    try {
      await chemistVisitService.addChemistVisit(mrId, {
        partyType: 'STOCKIST',
        stockistId: matchedStockist ? Number(matchedStockist.id) : undefined,
        stockistCode: matchedStockist?.code || '',
        stockistName: (matchedStockist?.name || stockistName).trim(),
        chemistName: (matchedStockist?.name || stockistName).trim(),
        mobile: mobile.trim(),
        address: firmLocation.trim(),
        visitDate,
        visitTime: finalVisitTime,
        visitType,
        stockistType: stockistType.trim() || 'Wholesale Distributor',
        stockistClass,
        productsDiscussed: productsDiscussed.trim(),
        samplesGiven: String(Math.max(0, Number(samplesGiven) || 0)),
        quantity: quantitySummary,
        businessPotential,
        nextFollowUp,
        remarks: remarks.trim(),
        status,
        latitude: visitLat,
        longitude: visitLng,
      });

      await loadData();
      setIsDrawerOpen(false);
      resetForm();
      alert('✅ Stockist Visit saved successfully to database!');
    } catch (err: any) {
      console.error(err);
      alert('Failed to save stockist visit: ' + err.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to delete this stockist visit?')) {
      try {
        const success = await chemistVisitService.deleteChemistVisit(id);
        if (success) {
          setVisits(visits.filter((v) => v.id !== id));
          alert('Stockist visit deleted successfully.');
        } else {
          alert('Failed to delete visit record.');
        }
      } catch (err: any) {
        alert('Failed to delete visit: ' + err.message);
      }
    }
  };

  const filteredData = useMemo(() => {
    return visits.filter((item) => {
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        item.chemistName.toLowerCase().includes(q) ||
        (item.stockistType || '').toLowerCase().includes(q) ||
        (item.address || '').toLowerCase().includes(q) ||
        (item.productsDiscussed || '').toLowerCase().includes(q);
      const matchStatus = statusFilter ? item.status === statusFilter : true;
      return matchSearch && matchStatus;
    });
  }, [visits, search, statusFilter]);

  const handleExportCSV = () => {
    if (filteredData.length === 0) {
      alert('No data to export.');
      return;
    }
    const headers = [
      'Stockist Name',
      'Stockist Type',
      'Firm / Hub / Location',
      'Mobile',
      'Visit Date',
      'Visit Time',
      'Visit Type',
      'Stockist Grade',
      'Products Discussed',
      'Samples / Kits Given',
      'Business Potential',
      'Next Follow-Up',
      'Remarks',
      'Status',
    ];
    const rows = filteredData.map((v) => [
      v.chemistName,
      v.stockistType || 'Wholesale Distributor',
      v.address || v.territory || '',
      v.mobile || '',
      v.visitDate,
      v.visitTime || '',
      v.visitType,
      `Class ${v.stockistClass || 'B'}`,
      v.productsDiscussed || '',
      v.samplesGiven || '0',
      v.businessPotential || 'Medium',
      v.nextFollowUp || '',
      v.remarks || '',
      v.status,
    ]);
    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stockist_visits_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const columns: Column<ChemistVisit>[] = [
    {
      key: 'chemistName',
      label: 'Stockist Name',
      render: (row) => (
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-900">{row.chemistName}</span>
          <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">
            Class {row.stockistClass || 'B'}
          </span>
        </div>
      ),
    },
    {
      key: 'stockistType',
      label: 'Stockist Type',
      render: (row) => (
        <span className="text-sm text-slate-700">{row.stockistType || 'Wholesale Distributor'}</span>
      ),
    },
    {
      key: 'address',
      label: 'Firm / Location',
      render: (row) => <span className="text-sm text-slate-700">{row.address || 'N/A'}</span>,
    },
    {
      key: 'visitDate',
      label: 'Visit Date & Time',
      render: (row) => (
        <div className="text-sm">
          <div className="text-slate-700">{row.visitDate}</div>
          {row.visitTime && <div className="text-xs text-slate-400">{row.visitTime}</div>}
        </div>
      ),
    },
    {
      key: 'visitType',
      label: 'Visit Type',
      render: (row) => <span className="text-sm text-slate-700">{row.visitType}</span>,
    },
    {
      key: 'productsDiscussed',
      label: 'Products Discussed',
      render: (row) => (
        <span className="text-xs text-slate-500 max-w-[150px] truncate block" title={row.productsDiscussed}>
          {row.productsDiscussed || '—'}
        </span>
      ),
    },
    {
      key: 'samplesGiven',
      label: 'Samples / Kits',
      render: (row) => <span className="text-sm text-slate-700">{row.samplesGiven || '0'}</span>,
    },
    {
      key: 'businessPotential',
      label: 'Business Potential',
      render: (row) => {
        const pot = row.businessPotential || 'Medium';
        const color =
          pot === 'High'
            ? 'text-emerald-600'
            : pot === 'Low'
              ? 'text-slate-500'
              : 'text-amber-600';
        return <span className={`text-sm font-semibold ${color}`}>{pot}</span>;
      },
    },
    {
      key: 'nextFollowUp',
      label: 'Next Follow-Up',
      render: (row) => <span className="text-xs text-slate-500">{row.nextFollowUp || '—'}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        const variant =
          row.status === 'Completed' ? 'success' : row.status === 'Scheduled' ? 'info' : 'danger';
        return <Badge variant={variant}>{row.status}</Badge>;
      },
    },
    {
      key: 'action',
      label: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-2">
          <button
            title="Map Location"
            className="text-[#163c78] hover:text-violet-700 hover:bg-[#163c78]/10 p-1.5 rounded-lg transition-colors"
          >
            <MapPin className="w-4 h-4" />
          </button>
          <button
            title="Delete record"
            onClick={() => handleDelete(row.id)}
            className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 p-1.5 rounded-lg transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Stockist Visit Entry"
        subtitle="Manage and track scheduled calls and visits to stockists and wholesale distributors."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton variant="secondary" icon={<Upload className="w-4 h-4" />} onClick={() => setIsImportOpen(true)}>
              Upload Excel
            </ActionButton>
            <ActionButton
              variant="secondary"
              icon={<FileSpreadsheet className="w-4 h-4" />}
              onClick={() => {
                if (filteredData.length === 0) {
                  alert('No data to export.');
                  return;
                }
                exportVisitsToExcel(
                  'stockist',
                  filteredData,
                  `stockist_visits_${new Date().toISOString().slice(0, 10)}.xlsx`,
                  false
                );
              }}
            >
              Export Excel
            </ActionButton>
            <ActionButton variant="secondary" icon={<Download className="w-4 h-4" />} onClick={handleExportCSV}>
              Export CSV
            </ActionButton>
            <ActionButton
              onClick={() => {
                resetForm();
                setIsDrawerOpen(true);
              }}
              icon={<Plus className="w-4 h-4" />}
            >
              Log Visit
            </ActionButton>
          </div>
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search stockist, firm or location..." />
        <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600">Filters:</span>
        </div>
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'Completed', value: 'Completed' },
            { label: 'Scheduled', value: 'Scheduled' },
            { label: 'Missed', value: 'Missed' },
          ]}
          placeholder="All Status"
        />
      </FilterBar>

      <TableCard>
        <DataTable columns={columns} data={filteredData} emptyMessage="No stockist visits found." />
      </TableCard>

      <Drawer
        open={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title="Log Stockist Visit"
      >
        <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Select Stockist *</label>
            <select
              value={selectedStockistId}
              onChange={(e) => handleSelectStockist(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500"
            >
              <option value="">-- Select Stockist --</option>
              <option value="NEW_STOCKIST">+ Create New Stockist...</option>
              {stockists.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Stockist Name *</label>
              <input
                type="text"
                value={stockistName}
                readOnly={selectedStockistId !== 'NEW_STOCKIST' && selectedStockistId !== ''}
                onChange={(e) => setStockistName(e.target.value)}
                className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none ${
                  selectedStockistId === 'NEW_STOCKIST' || selectedStockistId === ''
                    ? 'bg-white focus:border-violet-500 text-slate-900'
                    : 'bg-slate-50 text-slate-500'
                }`}
                placeholder="e.g. Metro Pharma"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Stockist Type</label>
              <select
                value={stockistType}
                onChange={(e) => setStockistType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500"
              >
                <option value="Wholesale Distributor">Wholesale Distributor</option>
                <option value="Super Stockist">Super Stockist</option>
                <option value="Sub-Stockist">Sub-Stockist</option>
                <option value="C&F Agent">C&F Agent</option>
                <option value="Hospital Supplier">Hospital Supplier</option>
                <option value="Retail Chain">Retail Chain</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Firm / Hub / Location *</label>
              <input
                type="text"
                value={firmLocation}
                onChange={(e) => setFirmLocation(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
                placeholder="e.g. Hyderabad Wholesale Hub"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Mobile Number *</label>
              <input
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
                placeholder="Enter 10-digit Mobile Number"
                maxLength={10}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Visit Date *</label>
              <input
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Visit Time</label>
              <input
                type="time"
                value={visitTime}
                onChange={(e) => setVisitTime(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Visit Type</label>
              <select
                value={visitType}
                onChange={(e) => setVisitType(e.target.value as ChemistVisit['visitType'])}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500"
              >
                <option value="Routine Visit">Routine Visit</option>
                <option value="Follow Up">Follow Up</option>
                <option value="New Stockist">New Stockist</option>
                <option value="Stock & Order Review">Stock & Order Review</option>
                <option value="Payment Collection">Payment Collection</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Stockist Grade</label>
              <select
                value={stockistClass}
                onChange={(e) => setStockistClass(e.target.value as 'A' | 'B' | 'C')}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500"
              >
                <option value="A">Class A</option>
                <option value="B">Class B</option>
                <option value="C">Class C</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Products Discussed</label>
            <ProductMultiSelect
              value={productsDiscussed}
              onChange={setProductsDiscussed}
              withQuantity
              onTotalQuantityChange={(total) => setSamplesGiven(String(total))}
              onQuantitySummaryChange={setQuantitySummary}
              placeholder="Select one or more products..."
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Samples / Kits Given</label>
              <input
                type="number"
                min="0"
                value={samplesGiven}
                onChange={(e) => setSamplesGiven(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Business Potential</label>
              <select
                value={businessPotential}
                onChange={(e) => setBusinessPotential(e.target.value as 'High' | 'Medium' | 'Low')}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500"
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Next Follow-Up</label>
            <input
              type="date"
              value={nextFollowUp}
              onChange={(e) => setNextFollowUp(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Remarks / Meeting Notes</label>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500 min-h-[70px] resize-none"
              placeholder="Stock position, dispatch feedback, or order notes..."
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ChemistVisit['status'])}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500"
            >
              <option value="Scheduled">Scheduled</option>
              <option value="Completed">Completed</option>
              <option value="Missed">Missed</option>
            </select>
          </div>

          <div className="pt-4 flex gap-3">
            <ActionButton onClick={handleAddVisit} className="flex-1 justify-center">
              Save Visit
            </ActionButton>
            <ActionButton variant="secondary" onClick={() => setIsDrawerOpen(false)} className="flex-1 justify-center">
              Cancel
            </ActionButton>
          </div>
        </form>
      </Drawer>

      <VisitExcelImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        type="stockist"
        includeMrColumn={false}
        onImport={async (rows) => {
          await chemistVisitService.bulkImportChemistVisits(rows.map((r) => ({ ...r, partyType: 'STOCKIST' })));
          await loadData();
          alert(`✅ Imported ${rows.length} Stockist visit(s) successfully!`);
        }}
      />
    </div>
  );
}
