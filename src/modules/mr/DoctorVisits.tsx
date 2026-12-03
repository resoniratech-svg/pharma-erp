import { useState, useEffect, useCallback } from 'react';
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
import { doctorVisitService } from '../../services/doctorVisitService';
import type { DoctorVisit } from '../../services/doctorVisitService';
import { doctorService } from '../../services/doctorService';
import { attendanceService } from '../../services/attendanceService';
import type { DoctorRecord } from '../../services/doctorService';
import { VisitExcelImportModal } from '../../components/visits/VisitExcelImportModal';
import { ProductMultiSelect } from '../../components/visits/ProductMultiSelect';
import { exportVisitsToExcel } from '../../utils/visitExcelUtils';

export default function DoctorVisits() {
  const [visits, setVisits] = useState<DoctorVisit[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Form fields
  const [newDocName, setNewDocName] = useState('');
  const [newSpecialty, setNewSpecialty] = useState('');
  const [newClinic, setNewClinic] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newVisitDate, setNewVisitDate] = useState(new Date().toISOString().split('T')[0]);
  const [newVisitTime, setNewVisitTime] = useState('');
  const [newVisitType, setNewVisitType] = useState<DoctorVisit['visitType']>('Routine Visit');
  const [newDoctorClass, setNewDoctorClass] = useState<DoctorVisit['doctorClass']>('B');
  const [newProductsDiscussed, setNewProductsDiscussed] = useState('');
  const [newSamplesGiven, setNewSamplesGiven] = useState('');
  const [newPrescriptionPotential, setNewPrescriptionPotential] = useState<DoctorVisit['prescriptionPotential']>('Medium');
  const [newNextFollowUp, setNewNextFollowUp] = useState('');
  const [newRemarks, setNewRemarks] = useState('');
  const [newStatus, setNewStatus] = useState<DoctorVisit['status']>('Scheduled');

  const mrId = Number(localStorage.getItem('mrId') || '0');

  const loadData = useCallback(async () => {
    try {
      const activeRole = localStorage.getItem('activeRole')?.toLowerCase();
      let loadedVisits: any[] = [];

      if (activeRole === 'super-admin' || activeRole === 'super_admin' || activeRole === 'admin') {
        loadedVisits = await doctorVisitService.loadAllDoctorVisits();
      } else if (mrId > 0) {
        loadedVisits = await doctorVisitService.loadDoctorVisits(mrId);
      } else {
        loadedVisits = await doctorVisitService.loadAllDoctorVisits();
      }

      setVisits(loadedVisits);
      const loadedDocs = await doctorService.getDoctors();
      setDoctors(loadedDocs);
    } catch (error) {
      console.error('Failed to load doctor visits or doctors:', error);
    }
  }, [mrId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle selecting doctor from master list
  const handleSelectDoctor = (docIdStr: string) => {
    setSelectedDocId(docIdStr);
    const doc = doctors.find(d => String(d.id) === docIdStr);
    if (doc) {
      setNewDocName(doc.name);
      setNewSpecialty(doc.specialization || '');
      setNewClinic(doc.hospital || doc.address || '');
      setNewMobile(doc.mobile || '');
    } else {
      setNewDocName('');
      setNewSpecialty('');
      setNewClinic('');
      setNewMobile('');
    }
  };

  const handleAddVisit = async () => {
    // Strict attendance check
    if (!validateCheckIn()) {
      return;
    }

    if (!selectedDocId) {
      alert('Please select a Doctor from the master list.');
      return;
    }

    if (!newVisitDate) { 
      alert('Visit Date is required.'); 
      return; 
    }

    const todayDate = new Date().toISOString().split('T')[0];
    if (newVisitDate !== todayDate) {
      alert(`Visits can only be logged for today (${todayDate}). Back-dated or future visits are not allowed.`);
      return;
    }

    if (newVisitTime) {
      const now = new Date();
      const currentTimeString = now.toTimeString().slice(0, 5); // Gets "HH:MM"
      if (newStatus === 'Completed' && newVisitTime > currentTimeString) {
        alert('You cannot log a completed visit with a time in the future!');
        return;
      }
    }

    // Instantly grab coordinates from the daily Check-In attendance record (Removes the slow geolocation lag)
    const attendanceRecords = attendanceService.getAll();
    const todayRecord = attendanceRecords.find((r: any) => r.date === newVisitDate) || attendanceRecords[0];
    const visitLat = todayRecord ? String(todayRecord.latitude) : '17.4107';
    const visitLng = todayRecord ? String(todayRecord.longitude) : '78.4614';

    // Auto-default visit time to current system time if left empty
    const now = new Date();
    const currentTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    const finalVisitTime = newVisitTime || currentTime;

    let finalDocId = selectedDocId;

    if (selectedDocId === 'NEW_DOCTOR') {
      if (!newDocName.trim() || newDocName.trim().length < 3) {
        alert('Doctor Name must be at least 3 characters long.');
        return;
      }
      if (!newClinic.trim() || newClinic.trim().length < 3) {
        alert('Clinic / Hospital name must be at least 3 characters long.');
        return;
      }
      if (newMobile && newMobile.length !== 10) {
        alert('Mobile number must be exactly 10 digits.');
        return;
      }

      try {
        const createdDoc = await doctorService.addDoctor({
          name: newDocName,
          specialization: newSpecialty || 'General',
          hospital: newClinic,
          mobile: newMobile,
          email: '',
          address: newClinic,
          territory: 'Default Territory'
        });
        
        const updatedDocs = [createdDoc, ...doctors];
        setDoctors(updatedDocs);
        finalDocId = String(createdDoc.id);
      } catch (error: any) {
        alert('Failed to create doctor: ' + error.message);
        return;
      }
    }

    try {
      const mapped = await doctorVisitService.addDoctorVisit(mrId, {
        doctorId: Number(finalDocId),
        visitDate: newVisitDate,
        visitTime: finalVisitTime,
        remarks: newRemarks,
        productsDiscussed: newProductsDiscussed,
        samplesGiven: newSamplesGiven,
        latitude: visitLat,
        longitude: visitLng,
        visitType: newVisitType,
        doctorClass: newDoctorClass,
        prescriptionPotential: newPrescriptionPotential,
        nextFollowUp: newNextFollowUp,
        status: newStatus
      });

      setVisits([mapped, ...visits]);
      setIsDrawerOpen(false);
      alert('✅ Doctor Visit saved successfully to database!');

      // Reset forms
      setSelectedDocId('');
      setNewDocName(''); setNewSpecialty(''); setNewClinic('');
      setNewMobile(''); setNewVisitDate(new Date().toISOString().split('T')[0]); setNewVisitTime('');
      setNewVisitType('Routine Visit'); setNewDoctorClass('B');
      setNewProductsDiscussed(''); setNewSamplesGiven('');
      setNewPrescriptionPotential('Medium'); setNewNextFollowUp('');
      setNewRemarks(''); setNewStatus('Scheduled');
    } catch (error: any) {
      console.error(error);
      alert('Failed to save doctor visit: ' + error.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to delete this visit record?')) {
      try {
        const success = await doctorVisitService.deleteDoctorVisit(id);
        if (success) {
          setVisits(visits.filter((v) => v.id !== id));
          alert('Visit record deleted successfully.');
        } else {
          alert('Failed to delete visit record.');
        }
      } catch (error: any) {
        alert('Failed to delete visit: ' + error.message);
      }
    }
  };

  // Export to CSV
  const handleExport = () => {
    if (visits.length === 0) {
      alert('No data to export.');
      return;
    }

    const headers = [
      'Doctor Name', 'Specialty', 'Clinic / Hospital', 'Mobile',
      'Visit Date', 'Visit Time', 'Visit Type', 'Doctor Class',
      'Products Discussed', 'Samples Given', 'Rx Potential',
      'Next Follow-Up', 'Remarks', 'Status',
    ];

    const rows = visits.map((v) => [
      v.doctorName, v.specialty, v.clinic, v.mobile || '',
      v.visitDate, v.visitTime || '', v.visitType, `Class ${v.doctorClass}`,
      v.productsDiscussed, v.samplesGiven, v.prescriptionPotential,
      v.nextFollowUp || '', v.remarks || '', v.status,
    ]);

    const csvContent =
      [headers, ...rows]
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `doctor_visits_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const columns: Column<DoctorVisit>[] = [
    {
      key: 'doctorName',
      label: 'Doctor Name',
      render: (row) => (
        <div>
          <span className="font-semibold text-slate-900">{row.doctorName}</span>
          <span className="ml-2 text-xs font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">
            Class {row.doctorClass}
          </span>
        </div>
      ),
    },
    {
      key: 'specialty',
      label: 'Specialty',
      render: (row) => <span className="text-slate-600">{row.specialty}</span>,
    },
    { key: 'clinic', label: 'Clinic / Hospital' },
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
      render: (row) => <span className="text-xs text-slate-600">{row.visitType}</span>,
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
      label: 'Samples Given',
      render: (row) => (
        <span className="text-xs text-slate-500 max-w-[120px] truncate block" title={row.samplesGiven}>
          {row.samplesGiven || '—'}
        </span>
      ),
    },
    {
      key: 'prescriptionPotential',
      label: 'Rx Potential',
      render: (row) => {
        const color = row.prescriptionPotential === 'High' ? 'text-emerald-600'
          : row.prescriptionPotential === 'Medium' ? 'text-amber-600' : 'text-rose-500';
        return <span className={`text-sm font-semibold ${color}`}>{row.prescriptionPotential}</span>;
      },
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
        <span className="text-xs text-slate-500 max-w-[150px] truncate block" title={row.remarks}>
          {row.remarks || '—'}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        const variant = row.status === 'Completed' ? 'success'
          : row.status === 'Scheduled' ? 'info' : 'danger';
        return <Badge variant={variant}>{row.status}</Badge>;
      },
    },
    {
      key: 'action',
      label: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-2">
          <button title="Map Check-In Location" className="text-[#163c78] hover:text-violet-700 hover:bg-[#163c78]/10 p-1.5 rounded-lg transition-colors">
            <MapPin className="w-4 h-4" />
          </button>
          <button title="Delete record" onClick={() => handleDelete(row.id)} className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 p-1.5 rounded-lg transition-colors">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  const filteredData = visits.filter((item) => {
    const matchSearch =
      item.doctorName.toLowerCase().includes(search.toLowerCase()) ||
      item.clinic.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter ? item.status === statusFilter : true;
    return matchSearch && matchStatus;
  });

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="Doctor Visit Entry"
        subtitle="Manage and track scheduled calls and visits to healthcare professionals."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton variant="secondary" icon={<Upload className="w-4 h-4" />} onClick={() => setIsImportOpen(true)}>
              Upload Excel
            </ActionButton>
            <ActionButton
              variant="secondary"
              icon={<FileSpreadsheet className="w-4 h-4" />}
              onClick={() => {
                if (visits.length === 0) { alert('No data to export.'); return; }
                exportVisitsToExcel('doctor', visits, `doctor_visits_${new Date().toISOString().slice(0, 10)}.xlsx`, false);
              }}
            >
              Export Excel
            </ActionButton>
            <ActionButton variant="secondary" icon={<Download className="w-4 h-4" />} onClick={handleExport}>
              Export CSV
            </ActionButton>
            <ActionButton onClick={() => setIsDrawerOpen(true)} icon={<Plus className="w-4 h-4" />}>
              Log Visit
            </ActionButton>
          </div>
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search doctor or clinic..." />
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
        <DataTable columns={columns} data={filteredData} emptyMessage="No visits found." />
      </TableCard>

      {/* Drawer Form */}
      <Drawer open={isDrawerOpen} onClose={() => setIsDrawerOpen(false)} title="Log New Doctor Visit">
        <form onSubmit={(e) => e.preventDefault()} className="space-y-4">

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Select Doctor *</label>
            <select value={selectedDocId} onChange={(e) => handleSelectDoctor(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500">
              <option value="">-- Select Doctor --</option>
              <option value="NEW_DOCTOR">+ Create New Doctor...</option>
              {doctors.map((d) => (
                <option key={d.id} value={String(d.id)}>{d.name} ({d.specialization})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Doctor Name *</label>
            <input type="text" value={newDocName} readOnly={selectedDocId !== 'NEW_DOCTOR'} onChange={(e) => setNewDocName(e.target.value)}
              className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none ${selectedDocId === 'NEW_DOCTOR' ? 'bg-white focus:border-violet-500 text-slate-900' : 'bg-slate-50 text-slate-500'}`}
              placeholder={selectedDocId === 'NEW_DOCTOR' ? 'Enter Doctor Name' : 'Select a doctor above'} />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Specialty</label>
            <input type="text" value={newSpecialty} readOnly={selectedDocId !== 'NEW_DOCTOR'} onChange={(e) => setNewSpecialty(e.target.value)}
              className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none ${selectedDocId === 'NEW_DOCTOR' ? 'bg-white focus:border-violet-500 text-slate-900' : 'bg-slate-50 text-slate-500'}`}
              placeholder={selectedDocId === 'NEW_DOCTOR' ? 'Enter Specialty' : 'e.g. Cardiologist'} />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Clinic / Hospital Name *</label>
            <input type="text" value={newClinic} readOnly={selectedDocId !== 'NEW_DOCTOR'} onChange={(e) => setNewClinic(e.target.value)}
              className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none ${selectedDocId === 'NEW_DOCTOR' ? 'bg-white focus:border-violet-500 text-slate-900' : 'bg-slate-50 text-slate-500'}`}
              placeholder={selectedDocId === 'NEW_DOCTOR' ? 'Enter Clinic/Hospital Name' : 'e.g. City General Hospital'} />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Mobile Number</label>
            <input type="tel" value={newMobile} readOnly={selectedDocId !== 'NEW_DOCTOR'} onChange={(e) => {
                const cleaned = e.target.value.replace(/[^0-9]/g, '').slice(0, 10);
                setNewMobile(cleaned);
              }}
              className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none ${selectedDocId === 'NEW_DOCTOR' ? 'bg-white focus:border-violet-500 text-slate-900' : 'bg-slate-50 text-slate-500'}`}
              placeholder={selectedDocId === 'NEW_DOCTOR' ? 'Enter Mobile Number' : 'e.g. 9876543210'} maxLength={10} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Visit Date *</label>
              <input type="date" value={newVisitDate} onChange={(e) => setNewVisitDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Visit Time</label>
              <input type="time" value={newVisitTime} onChange={(e) => setNewVisitTime(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Visit Type</label>
              <select value={newVisitType} onChange={(e) => setNewVisitType(e.target.value as DoctorVisit['visitType'])}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500">
                <option value="Routine Visit">Routine Visit</option>
                <option value="Follow Up">Follow Up</option>
                <option value="New Doctor">New Doctor</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Doctor Class</label>
              <select value={newDoctorClass} onChange={(e) => setNewDoctorClass(e.target.value as DoctorVisit['doctorClass'])}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500">
                <option value="A">Class A — High Prescriber</option>
                <option value="B">Class B — Medium Prescriber</option>
                <option value="C">Class C — Low Prescriber</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Products Discussed</label>
            <ProductMultiSelect
              value={newProductsDiscussed}
              onChange={setNewProductsDiscussed}
              withQuantity
              onTotalQuantityChange={(total) => setNewSamplesGiven(String(total))}
              placeholder="Select one or more products..."
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Samples Given</label>
            <input type="number" min="0" value={newSamplesGiven} onChange={(e) => setNewSamplesGiven(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500"
              placeholder="0" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Rx Potential</label>
              <select value={newPrescriptionPotential} onChange={(e) => setNewPrescriptionPotential(e.target.value as DoctorVisit['prescriptionPotential'])}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500">
                <option value="High">🟢 High</option>
                <option value="Medium">🟡 Medium</option>
                <option value="Low">🔴 Low</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Next Follow-Up</label>
              <input type="date" value={newNextFollowUp} onChange={(e) => setNewNextFollowUp(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Remarks / Meeting Notes</label>
            <textarea value={newRemarks} onChange={(e) => setNewRemarks(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-violet-500 min-h-[70px] resize-none"
              placeholder="Any extra notes about the visit..." />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Status</label>
            <select value={newStatus} onChange={(e) => setNewStatus(e.target.value as DoctorVisit['status'])}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-violet-500">
              <option value="Scheduled">Scheduled</option>
              <option value="Completed">Completed</option>
              <option value="Missed">Missed</option>
            </select>
          </div>

          <div className="pt-4 flex gap-3">
            <ActionButton onClick={handleAddVisit} className="flex-1 justify-center">Save Visit</ActionButton>
            <ActionButton variant="secondary" onClick={() => setIsDrawerOpen(false)} className="flex-1 justify-center">Cancel</ActionButton>
          </div>

        </form>
      </Drawer>

      <VisitExcelImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        type="doctor"
        includeMrColumn={false}
        onImport={async (rows) => {
          await doctorVisitService.bulkImportDoctorVisits(rows);
          await loadData();
          alert(`✅ Imported ${rows.length} doctor visit(s) successfully!`);
        }}
      />
    </div>
  );
}