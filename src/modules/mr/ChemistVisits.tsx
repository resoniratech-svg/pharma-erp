import { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, Download, Filter, MapPin, Trash2, IndianRupee, Upload, FileSpreadsheet } from 'lucide-react';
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
import { chemistVisitService } from '../../services/chemistVisitService';
import { chemistService } from '../../services/chemistService';
import type { ChemistRecord } from '../../services/chemistService';
import { distributorMasterService, type DistributorMasterRecord } from '../../services/distributorMasterService';
import { VisitExcelImportModal } from '../../components/visits/VisitExcelImportModal';
import { exportVisitsToExcel } from '../../utils/visitExcelUtils';

interface ChemistVisit {
  id: string;
  partyType: 'CHEMIST' | 'STOCKIST';
  visitCategory: 'Chemist' | 'Stockist';
  mrName?: string;
  chemistName: string;
  shopName: string;
  mobile?: string;
  location: string;
  visitDate: string;
  visitTime: string;
  stockCheck: 'Yes' | 'No' | 'Pending';
  pobAmount: number;
  medicine?: string;
  quantity?: string;
  nextFollowUp?: string;
  remarks?: string;
  status: 'Scheduled' | 'Completed' | 'Missed';
  latitude?: string;
  longitude?: string;
  distanceVerified?: string;
}

export default function ChemistVisits() {
  const [visits, setVisits] = useState<ChemistVisit[]>([]);
  const [chemists, setChemists] = useState<ChemistRecord[]>([]);
  const [stockists, setStockists] = useState<DistributorMasterRecord[]>([]);
  const [categoryTab, setCategoryTab] = useState<'ALL' | 'CHEMIST' | 'STOCKIST'>('ALL');
  const [visitCategory, setVisitCategory] = useState<'CHEMIST' | 'STOCKIST'>('CHEMIST');
  const [selectedPartyId, setSelectedPartyId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const [newChemistName, setNewChemistName] = useState('');
  const [newShopName, setNewShopName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newVisitDate, setNewVisitDate] = useState(new Date().toISOString().split('T')[0]);
  const [newVisitTime, setNewVisitTime] = useState('');
  const [newStockCheck, setNewStockCheck] = useState<'Yes' | 'No' | 'Pending'>('Pending');
  const [newPobAmount, setNewPobAmount] = useState<string>('');
  const [newMedicine, setNewMedicine] = useState('');
  const [newQuantity, setNewQuantity] = useState('');
  const [newNextFollowUp, setNewNextFollowUp] = useState('');
  const [newRemarks, setNewRemarks] = useState('');
  const [newStatus, setNewStatus] = useState<ChemistVisit['status']>('Scheduled');

  const mrId = Number(localStorage.getItem('mrId') || '0');

  const mapServiceVisit = (v: any): ChemistVisit => ({
    id: v.id,
    partyType: v.partyType === 'STOCKIST' ? 'STOCKIST' : 'CHEMIST',
    visitCategory: v.partyType === 'STOCKIST' ? 'Stockist' : 'Chemist',
    mrName: v.mrName || '',
    chemistName: v.chemistName,
    shopName: v.shopName || v.address || (v.partyType === 'STOCKIST' ? 'Stockist Firm' : 'Pharmacy'),
    mobile: v.mobile,
    location: v.address || 'N/A',
    visitDate: v.visitDate,
    visitTime: v.visitTime,
    stockCheck: (v.stockCheck || 'Pending') as ChemistVisit['stockCheck'],
    pobAmount: Number(v.orderValue) || 0,
    medicine: v.productsDiscussed,
    quantity: v.quantity || '',
    nextFollowUp: v.nextFollowUp || '',
    remarks: v.remarks,
    status: (v.status || 'Completed') as ChemistVisit['status'],
    latitude: v.latitude,
    longitude: v.longitude,
  });

  const loadData = useCallback(async () => {
    try {
      const activeRole = localStorage.getItem('activeRole')?.toLowerCase();
      let loadedVisits: any[] = [];

      if (activeRole === 'super-admin' || activeRole === 'super_admin' || activeRole === 'admin') {
        loadedVisits = await chemistVisitService.loadAllChemistVisits();
      } else if (mrId > 0) {
        loadedVisits = await chemistVisitService.loadChemistVisits(mrId);
      } else {
        loadedVisits = await chemistVisitService.loadAllChemistVisits();
      }

      setVisits(loadedVisits.map(mapServiceVisit));

      const [loadedChemists, loadedStockists] = await Promise.all([
        chemistService.getChemists().catch(() => []),
        distributorMasterService.load().catch(() => distributorMasterService.getAll()),
      ]);
      setChemists(loadedChemists || []);
      setStockists((loadedStockists || []).filter((s) => s.status !== 'Inactive'));
    } catch (error) {
      console.error('Failed to load chemist/stockist visits:', error);
    }
  }, [mrId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCategoryChange = (cat: 'CHEMIST' | 'STOCKIST') => {
    setVisitCategory(cat);
    setSelectedPartyId('');
    setNewChemistName('');
    setNewShopName('');
    setNewMobile('');
    setNewLocation('');
  };

  const handleSelectParty = (idStr: string) => {
    setSelectedPartyId(idStr);
    if (visitCategory === 'STOCKIST') {
      const stockist = stockists.find((s) => String(s.id) === idStr);
      if (stockist) {
        setNewChemistName(stockist.name);
        setNewShopName(stockist.name);
        setNewMobile(stockist.mobileNumber || '');
        setNewLocation(stockist.address || stockist.state || '');
      } else {
        setNewChemistName('');
        setNewShopName('');
        setNewMobile('');
        setNewLocation('');
      }
      return;
    }

    const chem = chemists.find((c) => String(c.id) === idStr);
    if (chem) {
      setNewChemistName(chem.name);
      setNewShopName(chem.name);
      setNewMobile(chem.mobile || '');
      setNewLocation(chem.address || '');
    } else {
      setNewChemistName('');
      setNewShopName('');
      setNewMobile('');
      setNewLocation('');
    }
  };

  const handleAddVisit = async () => {
    if (!validateCheckIn()) return;

    if (!selectedPartyId) {
      alert(`Please select a ${visitCategory === 'STOCKIST' ? 'Stockist' : 'Chemist'} from the list.`);
      return;
    }
    if (!newVisitDate) {
      alert('Visit Date is required.');
      return;
    }
    if (newPobAmount !== '' && Number(newPobAmount) < 0) {
      alert('POB Amount cannot be negative.');
      return;
    }

    const attendanceRecords = JSON.parse(localStorage.getItem('web_attendance_records') || '[]');
    const todayRecord = attendanceRecords.find((r: { date: string; latitude: number; longitude: number }) => r.date === newVisitDate) || attendanceRecords[0];
    const visitLat = todayRecord ? String(todayRecord.latitude) : '18.4469';
    const visitLng = todayRecord ? String(todayRecord.longitude) : '79.1331';

    const now = new Date();
    const finalVisitTime = newVisitTime || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });

    let finalChemistId: number | undefined;
    let finalStockistId: number | undefined;
    let stockistCode = '';
    let stockistName = '';

    if (visitCategory === 'CHEMIST') {
      if (selectedPartyId === 'NEW_CHEMIST') {
        if (!newChemistName.trim() || newChemistName.trim().length < 3) {
          alert('Chemist Name must be at least 3 characters long.');
          return;
        }
        if (!newShopName.trim() || newShopName.trim().length < 3) {
          alert('Shop / Pharmacy name must be at least 3 characters long.');
          return;
        }
        if (newMobile && newMobile.length !== 10) {
          alert('Mobile number must be exactly 10 digits.');
          return;
        }
        if (!newLocation.trim() || newLocation.trim().length < 3) {
          alert('Area / Location must be at least 3 characters long.');
          return;
        }

        try {
          const createdChem = await chemistService.addChemist({
            name: newChemistName,
            mobile: newMobile,
            email: '',
            address: newLocation,
            territory: 'Default Territory',
            gstNumber: '',
            drugLicenseNumber: '',
          });
          setChemists([createdChem, ...chemists]);
          finalChemistId = Number(createdChem.id);
        } catch (err: any) {
          alert('Failed to create chemist: ' + err.message);
          return;
        }
      } else {
        finalChemistId = Number(selectedPartyId);
      }
    } else {
      if (selectedPartyId === 'NEW_STOCKIST') {
        if (!newChemistName.trim() || newChemistName.trim().length < 3) {
          alert('Stockist Name must be at least 3 characters long.');
          return;
        }
        if (newMobile && newMobile.length !== 10) {
          alert('Mobile number must be exactly 10 digits.');
          return;
        }
        if (!newLocation.trim() || newLocation.trim().length < 3) {
          alert('Area / Location must be at least 3 characters long.');
          return;
        }
        stockistName = newChemistName.trim();
      } else {
        const picked = stockists.find((s) => String(s.id) === selectedPartyId);
        finalStockistId = Number(selectedPartyId);
        stockistCode = picked?.code || '';
        stockistName = picked?.name || newChemistName;
      }
    }

    try {
      await chemistVisitService.addChemistVisit(mrId, {
        partyType: visitCategory,
        chemistId: finalChemistId,
        chemistName: newChemistName,
        stockistId: finalStockistId,
        stockistCode,
        stockistName,
        mobile: newMobile,
        address: newLocation,
        visitDate: newVisitDate,
        visitTime: finalVisitTime,
        visitType: visitCategory === 'STOCKIST' ? 'Stockist Visit' : 'Routine Visit',
        stockCheck: newStockCheck,
        quantity: newQuantity,
        status: newStatus,
        remarks: newRemarks,
        productsDiscussed: newMedicine,
        orderValue: newPobAmount,
        latitude: visitLat,
        longitude: visitLng,
        nextFollowUp: newNextFollowUp,
      });

      await loadData();
      setIsDrawerOpen(false);
      alert(`✅ ${visitCategory === 'STOCKIST' ? 'Stockist' : 'Chemist'} Visit saved successfully to database!`);

      setSelectedPartyId('');
      setNewChemistName('');
      setNewShopName('');
      setNewMobile('');
      setNewLocation('');
      setNewVisitDate(new Date().toISOString().split('T')[0]);
      setNewVisitTime('');
      setNewStockCheck('Pending');
      setNewPobAmount('');
      setNewMedicine('');
      setNewQuantity('');
      setNewNextFollowUp('');
      setNewRemarks('');
      setNewStatus('Scheduled');
    } catch (err: any) {
      console.error(err);
      alert('Failed to save visit: ' + err.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to delete this record?')) {
      try {
        const success = await chemistVisitService.deleteChemistVisit(id);
        if (success) {
          setVisits(visits.filter((v) => v.id !== id));
          alert('Visit record deleted successfully.');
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
      const matchTab = categoryTab === 'ALL' ? true : item.partyType === categoryTab;
      const matchSearch =
        item.chemistName.toLowerCase().includes(search.toLowerCase()) ||
        item.shopName.toLowerCase().includes(search.toLowerCase()) ||
        item.location.toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter ? item.status === statusFilter : true;
      return matchTab && matchSearch && matchStatus;
    });
  }, [visits, categoryTab, search, statusFilter]);

  const handleExportCSV = () => {
    if (filteredData.length === 0) {
      alert('No data to export.');
      return;
    }
    const headers = [
      'Visit Category',
      'Chemist / Stockist Name',
      'Shop / Firm Name',
      'Mobile',
      'Location',
      'Visit Date',
      'Visit Time',
      'RCPA / Stock Check',
      'POB Amount',
      'Medicine / Product',
      'Quantity',
      'Next Follow-Up',
      'Remarks',
      'Status',
    ];
    const rows = filteredData.map((v) => [
      v.visitCategory,
      v.chemistName,
      v.shopName,
      v.mobile || '',
      v.location,
      v.visitDate,
      v.visitTime || '',
      v.stockCheck,
      v.pobAmount.toString(),
      v.medicine || '',
      v.quantity || '',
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
    link.download = `chemist_stockist_visits_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const columns: Column<ChemistVisit>[] = [
    {
      key: 'visitCategory',
      label: 'Category',
      render: (row) => (
        <Badge variant={row.partyType === 'STOCKIST' ? 'info' : 'neutral'}>
          {row.visitCategory}
        </Badge>
      ),
    },
    {
      key: 'chemistName',
      label: 'Chemist / Stockist Name',
      render: (row) => (
        <div>
          <span className="font-semibold text-slate-900">{row.chemistName}</span>
          <div className="text-xs text-slate-400">{row.shopName}</div>
        </div>
      ),
    },
    { key: 'location', label: 'Location' },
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
      key: 'stockCheck',
      label: 'RCPA / Stock Check',
      render: (row) => {
        const color =
          row.stockCheck === 'Yes'
            ? 'text-emerald-600'
            : row.stockCheck === 'No'
              ? 'text-rose-600'
              : 'text-amber-600';
        return <span className={`text-sm font-semibold ${color}`}>{row.stockCheck}</span>;
      },
    },
    {
      key: 'pobAmount',
      label: 'POB Amount',
      render: (row) => (
        <span className={`text-sm font-semibold ${row.pobAmount > 0 ? 'text-violet-700' : 'text-slate-400'}`}>
          {row.pobAmount > 0 ? `₹ ${row.pobAmount.toLocaleString('en-IN')}` : '—'}
        </span>
      ),
    },
    {
      key: 'medicine',
      label: 'Medicine / Product',
      render: (row) => (
        <span className="text-xs text-slate-500 max-w-[140px] truncate block" title={row.medicine}>
          {row.medicine || '—'}
        </span>
      ),
    },
    {
      key: 'nextFollowUp',
      label: 'Next Follow-Up',
      render: (row) => <span className="text-xs text-slate-500">{row.nextFollowUp || '—'}</span>,
    },
    {
      key: 'remarks',
      label: 'Remarks',
      render: (row) => (
        <span className="text-xs text-slate-500 max-w-[140px] truncate block" title={row.remarks}>
          {row.remarks || '—'}
        </span>
      ),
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

  const chemistCount = visits.filter((v) => v.partyType === 'CHEMIST').length;
  const stockistCount = visits.filter((v) => v.partyType === 'STOCKIST').length;

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Chemist & Stockist Visit Entry"
        subtitle="Log pharmacy (RCPA) and stockist visits, or import visits in bulk via Excel."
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
                  'chemist_stockist',
                  filteredData,
                  `chemist_stockist_visits_${new Date().toISOString().slice(0, 10)}.xlsx`,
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
                setVisitCategory(categoryTab === 'STOCKIST' ? 'STOCKIST' : 'CHEMIST');
                setSelectedPartyId('');
                setIsDrawerOpen(true);
              }}
              icon={<Plus className="w-4 h-4" />}
            >
              Log Visit
            </ActionButton>
          </div>
        }
      />

      {/* Category Switcher */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <button
          type="button"
          onClick={() => setCategoryTab('ALL')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            categoryTab === 'ALL' ? 'bg-[#163c78] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          All Visits ({visits.length})
        </button>
        <button
          type="button"
          onClick={() => setCategoryTab('CHEMIST')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            categoryTab === 'CHEMIST' ? 'bg-[#163c78] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Chemist Visits ({chemistCount})
        </button>
        <button
          type="button"
          onClick={() => setCategoryTab('STOCKIST')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            categoryTab === 'STOCKIST' ? 'bg-[#163c78] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Stockist Visits ({stockistCount})
        </button>
      </div>

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search chemist, stockist, shop or location..." />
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
        <DataTable columns={columns} data={filteredData} emptyMessage="No chemist or stockist visits found." />
      </TableCard>

      <Drawer
        open={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title={visitCategory === 'STOCKIST' ? 'Log Stockist Visit' : 'Log Chemist Visit & RCPA'}
      >
        <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Visit Category *</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleCategoryChange('CHEMIST')}
                className={`py-2 px-3 rounded-lg text-sm font-semibold border transition-colors ${
                  visitCategory === 'CHEMIST'
                    ? 'bg-[#163c78] text-white border-[#163c78]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Chemist Visit
              </button>
              <button
                type="button"
                onClick={() => handleCategoryChange('STOCKIST')}
                className={`py-2 px-3 rounded-lg text-sm font-semibold border transition-colors ${
                  visitCategory === 'STOCKIST'
                    ? 'bg-[#163c78] text-white border-[#163c78]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Stockist Visit
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              {visitCategory === 'STOCKIST' ? 'Select Stockist *' : 'Select Chemist *'}
            </label>
            <select
              value={selectedPartyId}
              onChange={(e) => handleSelectParty(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500"
            >
              <option value="">
                {visitCategory === 'STOCKIST' ? '-- Select Stockist --' : '-- Select Chemist --'}
              </option>
              {visitCategory === 'CHEMIST' ? (
                <>
                  <option value="NEW_CHEMIST">+ Create New Chemist...</option>
                  {chemists.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name} ({c.territory})
                    </option>
                  ))}
                </>
              ) : (
                <>
                  <option value="NEW_STOCKIST">+ Create New Stockist...</option>
                  {stockists.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                {visitCategory === 'STOCKIST' ? 'Stockist Name *' : 'Chemist Name *'}
              </label>
              <input
                type="text"
                value={newChemistName}
                readOnly={selectedPartyId !== 'NEW_CHEMIST' && selectedPartyId !== 'NEW_STOCKIST'}
                onChange={(e) => setNewChemistName(e.target.value)}
                className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none ${
                  selectedPartyId === 'NEW_CHEMIST' || selectedPartyId === 'NEW_STOCKIST'
                    ? 'bg-white focus:border-violet-500 text-slate-900'
                    : 'bg-slate-50 text-slate-500'
                }`}
                placeholder={visitCategory === 'STOCKIST' ? 'Stockist Name' : 'Chemist Name'}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                {visitCategory === 'STOCKIST' ? 'Firm / Hub Name *' : 'Shop / Pharmacy Name *'}
              </label>
              <input
                type="text"
                value={newShopName}
                readOnly={selectedPartyId !== 'NEW_CHEMIST' && selectedPartyId !== 'NEW_STOCKIST'}
                onChange={(e) => setNewShopName(e.target.value)}
                className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none ${
                  selectedPartyId === 'NEW_CHEMIST' || selectedPartyId === 'NEW_STOCKIST'
                    ? 'bg-white focus:border-violet-500 text-slate-900'
                    : 'bg-slate-50 text-slate-500'
                }`}
                placeholder={visitCategory === 'STOCKIST' ? 'Firm Name' : 'Shop Name'}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Mobile Number</label>
            <input
              type="tel"
              value={newMobile}
              readOnly={selectedPartyId !== 'NEW_CHEMIST' && selectedPartyId !== 'NEW_STOCKIST'}
              onChange={(e) => setNewMobile(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))}
              className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none ${
                selectedPartyId === 'NEW_CHEMIST' || selectedPartyId === 'NEW_STOCKIST'
                  ? 'bg-white focus:border-violet-500 text-slate-900'
                  : 'bg-slate-50 text-slate-500'
              }`}
              placeholder="e.g. 9876543210"
              maxLength={10}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Area / Location *</label>
            <input
              type="text"
              value={newLocation}
              readOnly={selectedPartyId !== 'NEW_CHEMIST' && selectedPartyId !== 'NEW_STOCKIST'}
              onChange={(e) => setNewLocation(e.target.value)}
              className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none ${
                selectedPartyId === 'NEW_CHEMIST' || selectedPartyId === 'NEW_STOCKIST'
                  ? 'bg-white focus:border-violet-500 text-slate-900'
                  : 'bg-slate-50 text-slate-500'
              }`}
              placeholder="e.g. Hyderabad, Banjara Hills"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Visit Date *</label>
              <input
                type="date"
                value={newVisitDate}
                onChange={(e) => setNewVisitDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Visit Time</label>
              <input
                type="time"
                value={newVisitTime}
                onChange={(e) => setNewVisitTime(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">RCPA / Stock Check</label>
            <select
              value={newStockCheck}
              onChange={(e) => setNewStockCheck(e.target.value as ChemistVisit['stockCheck'])}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500"
            >
              <option value="Pending">Pending</option>
              <option value="Yes">Yes — Completed</option>
              <option value="No">No — Not Done</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Medicine / Product</label>
              <input
                type="text"
                value={newMedicine}
                onChange={(e) => setNewMedicine(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
                placeholder="e.g. Calpol, Augmentin"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Quantity</label>
              <input
                type="text"
                value={newQuantity}
                onChange={(e) => setNewQuantity(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
                placeholder="e.g. 10 strips"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Order Value / POB Amount (₹)
            </label>
            <div className="relative">
              <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="number"
                min="0"
                max="9999999999"
                value={newPobAmount}
                onChange={(e) => setNewPobAmount(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))}
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
                placeholder="0"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Next Follow-Up Date</label>
            <input
              type="date"
              value={newNextFollowUp}
              onChange={(e) => setNewNextFollowUp(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Remarks</label>
            <textarea
              value={newRemarks}
              onChange={(e) => setNewRemarks(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500 min-h-[70px] resize-none"
              placeholder="Any additional remarks..."
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Status</label>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as ChemistVisit['status'])}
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
        type="chemist_stockist"
        includeMrColumn={false}
        onImport={async (rows) => {
          await chemistVisitService.bulkImportChemistVisits(rows);
          await loadData();
          alert(`✅ Imported ${rows.length} Chemist/Stockist visit(s) successfully!`);
        }}
      />
    </div>
  );
}
