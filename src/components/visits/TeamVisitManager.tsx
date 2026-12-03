import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Stethoscope,
  Store,
  Building2,
  Upload,
  Download,
  Search,
  Eye,
  FileSpreadsheet,
  RefreshCw,
} from 'lucide-react';
import { doctorVisitService, type DoctorVisit } from '../../services/doctorVisitService';
import { chemistVisitService, type ChemistVisit } from '../../services/chemistVisitService';
import { VisitExcelImportModal } from './VisitExcelImportModal';
import {
  downloadVisitTemplate,
  exportVisitsToExcel,
} from '../../utils/visitExcelUtils';
import { Modal } from '../ui/Modal';

export type TeamVisitTab = 'doctor' | 'chemist' | 'stockist';

interface TeamVisitManagerProps {
  title?: string;
  subtitle?: string;
  embedded?: boolean;
  roleLabel?: string;
}

export function TeamVisitManager({
  title = 'Team Visits & Field Entry',
  subtitle = 'View team Doctor, Chemist, and Stockist visits from the database and bulk-upload via Excel.',
  embedded = false,
  roleLabel = 'Team',
}: TeamVisitManagerProps) {
  const [activeTab, setActiveTab] = useState<TeamVisitTab>('doctor');
  const [doctorVisits, setDoctorVisits] = useState<DoctorVisit[]>([]);
  const [chemistAndStockistVisits, setChemistAndStockistVisits] = useState<ChemistVisit[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<any | null>(null);

  const loadAllVisits = useCallback(async () => {
    setLoading(true);
    try {
      const [docs, chems] = await Promise.all([
        doctorVisitService.loadAllDoctorVisits(),
        chemistVisitService.loadAllChemistVisits(),
      ]);
      setDoctorVisits(docs || []);
      setChemistAndStockistVisits(chems || []);
    } catch (err) {
      console.error('Failed to load team visits:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllVisits();
  }, [loadAllVisits]);

  const chemistVisits = useMemo(
    () => chemistAndStockistVisits.filter((v) => v.partyType !== 'STOCKIST'),
    [chemistAndStockistVisits]
  );

  const stockistVisits = useMemo(
    () => chemistAndStockistVisits.filter((v) => v.partyType === 'STOCKIST'),
    [chemistAndStockistVisits]
  );

  const currentList = useMemo(() => {
    const base =
      activeTab === 'doctor'
        ? doctorVisits
        : activeTab === 'chemist'
          ? chemistVisits
          : stockistVisits;

    return base.filter((row: any) => {
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        String(row.mrName || '').toLowerCase().includes(q) ||
        String(row.mrCode || '').toLowerCase().includes(q) ||
        String(row.doctorName || row.chemistName || '').toLowerCase().includes(q) ||
        String(row.clinic || row.address || '').toLowerCase().includes(q);
      const matchStatus = !statusFilter || row.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [activeTab, doctorVisits, chemistVisits, stockistVisits, search, statusFilter]);

  const importType = activeTab;

  const handleBulkImport = async (rows: any[]) => {
    if (activeTab === 'doctor') {
      await doctorVisitService.bulkImportDoctorVisits(rows);
    } else {
      const normalized = rows.map((r) => ({
        ...r,
        partyType: activeTab === 'stockist' && !r.visitCategory ? 'STOCKIST' : r.partyType,
      }));
      await chemistVisitService.bulkImportChemistVisits(normalized);
    }
    await loadAllVisits();
    alert(`Imported ${rows.length} ${activeTab} visit(s) successfully.`);
  };

  const handleExportExcel = () => {
    if (currentList.length === 0) {
      alert('No visits to export.');
      return;
    }
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `${roleLabel.toLowerCase()}_${activeTab}_visits_${dateStamp}.xlsx`;
    exportVisitsToExcel(importType, currentList, filename, true);
  };

  return (
    <div className="space-y-6">
      {!embedded && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
            <p className="text-sm text-slate-500 mt-1">{subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadAllVisits}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => downloadVisitTemplate(importType, true)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              Template
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#163c78] hover:bg-[#0c1f3d] rounded-lg inline-flex items-center gap-1.5 shadow-sm"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Excel
            </button>
          </div>
        </div>
      )}

      {embedded && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-slate-800">{title}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadVisitTemplate(importType, true)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              Template
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#163c78] hover:bg-[#0c1f3d] rounded-lg inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Excel
            </button>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Doctor Visits</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{doctorVisits.length}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Stethoscope className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Chemist Visits</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{chemistVisits.length}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Store className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Stockist Visits</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{stockistVisits.length}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('doctor')}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            activeTab === 'doctor'
              ? 'bg-[#163c78] text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Doctor Visits ({doctorVisits.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('chemist')}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            activeTab === 'chemist'
              ? 'bg-[#163c78] text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Chemist Visits ({chemistVisits.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('stockist')}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            activeTab === 'stockist'
              ? 'bg-[#163c78] text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Stockist Visits ({stockistVisits.length})
        </button>
      </div>

      {/* Search & Status Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by MR, doctor/chemist/stockist or location..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#163c78]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="">All Status</option>
          <option value="Completed">Completed</option>
          <option value="Scheduled">Scheduled</option>
          <option value="Missed">Missed</option>
        </select>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">MR</th>
                {activeTab === 'doctor' ? (
                  <>
                    <th className="px-4 py-3">Doctor Name</th>
                    <th className="px-4 py-3">Specialty</th>
                    <th className="px-4 py-3">Clinic / Hospital</th>
                    <th className="px-4 py-3">Visit Date & Time</th>
                    <th className="px-4 py-3">Products Discussed</th>
                    <th className="px-4 py-3">Samples</th>
                    <th className="px-4 py-3">Rx Potential</th>
                  </>
                ) : activeTab === 'stockist' ? (
                  <>
                    <th className="px-4 py-3">Stockist Name</th>
                    <th className="px-4 py-3">Stockist Type</th>
                    <th className="px-4 py-3">Firm / Location</th>
                    <th className="px-4 py-3">Visit Date & Time</th>
                    <th className="px-4 py-3">Products Discussed</th>
                    <th className="px-4 py-3">Samples / Kits</th>
                    <th className="px-4 py-3">Business Potential</th>
                  </>
                ) : (
                  <>
                    <th className="px-4 py-3">Chemist Name</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Visit Date & Time</th>
                    <th className="px-4 py-3">Stock Check</th>
                    <th className="px-4 py-3">POB Amount</th>
                    <th className="px-4 py-3">Medicine / Product</th>
                  </>
                )}
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                    Loading team visits from database...
                  </td>
                </tr>
              ) : currentList.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                    No {activeTab} visits found.
                  </td>
                </tr>
              ) : (
                currentList.map((row: any) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{row.mrName || 'MR'}</div>
                      {row.mrCode && <div className="text-xs text-slate-400">{row.mrCode}</div>}
                    </td>
                    {activeTab === 'doctor' ? (
                      <>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-slate-900">{row.doctorName}</span>
                          <span className="ml-2 text-xs font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">
                            Class {row.doctorClass || 'B'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{row.specialty}</td>
                        <td className="px-4 py-3 text-slate-600">{row.clinic}</td>
                        <td className="px-4 py-3">
                          <div className="text-slate-700">{row.visitDate}</div>
                          <div className="text-xs text-slate-400">{row.visitTime}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-[160px] truncate">
                          {row.productsDiscussed || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.samplesGiven || 0}</td>
                        <td className="px-4 py-3 font-medium text-slate-700">
                          {row.prescriptionPotential || 'Medium'}
                        </td>
                      </>
                    ) : activeTab === 'stockist' ? (
                      <>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-slate-900">{row.chemistName}</span>
                          <span className="ml-2 text-xs font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">
                            Class {row.stockistClass || 'B'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.stockistType || 'Wholesale Distributor'}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{row.address || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="text-slate-700">{row.visitDate}</div>
                          <div className="text-xs text-slate-400">{row.visitTime}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-[160px] truncate">
                          {row.productsDiscussed || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.samplesGiven || 0}</td>
                        <td className="px-4 py-3 font-medium text-slate-700">
                          {row.businessPotential || 'Medium'}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-3 font-semibold text-slate-900">{row.chemistName}</td>
                        <td className="px-4 py-3 text-slate-600">{row.address || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="text-slate-700">{row.visitDate}</div>
                          <div className="text-xs text-slate-400">{row.visitTime}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.stockCheck || 'Pending'}</td>
                        <td className="px-4 py-3 font-semibold text-violet-700">
                          {Number(row.orderValue) > 0
                            ? `₹ ${Number(row.orderValue).toLocaleString('en-IN')}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-[160px] truncate">
                          {row.productsDiscussed || '—'}
                        </td>
                      </>
                    )}
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                          row.status === 'Completed'
                            ? 'bg-emerald-50 text-emerald-700'
                            : row.status === 'Scheduled'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {row.status || 'Completed'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedRow(row)}
                        className="text-slate-500 hover:text-[#163c78] p-1"
                        title="View Visit Details"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Modal */}
      <Modal
        isOpen={!!selectedRow}
        onClose={() => setSelectedRow(null)}
        title="Visit Details"
      >
        {selectedRow && (
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <span className="text-xs text-slate-400 block">MR</span>
              <span className="font-semibold text-slate-900">
                {selectedRow.mrName || 'MR'} {selectedRow.mrCode ? `(${selectedRow.mrCode})` : ''}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">
                {activeTab === 'doctor' ? 'Doctor' : activeTab === 'stockist' ? 'Stockist' : 'Chemist'}
              </span>
              <span className="font-semibold text-slate-900">
                {selectedRow.doctorName || selectedRow.chemistName}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">Visit Date & Time</span>
              <span>{selectedRow.visitDate} {selectedRow.visitTime}</span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">Status</span>
              <span>{selectedRow.status}</span>
            </div>
            <div className="col-span-2">
              <span className="text-xs text-slate-400 block">Location / Clinic</span>
              <span>{selectedRow.clinic || selectedRow.address || '—'}</span>
            </div>
            <div className="col-span-2">
              <span className="text-xs text-slate-400 block">Products / Medicine Discussed</span>
              <span>{selectedRow.productsDiscussed || '—'}</span>
            </div>
            <div className="col-span-2">
              <span className="text-xs text-slate-400 block">Remarks</span>
              <span>{selectedRow.remarks || '—'}</span>
            </div>
          </div>
        )}
      </Modal>

      <VisitExcelImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        type={importType}
        includeMrColumn={true}
        onImport={handleBulkImport}
      />
    </div>
  );
}
