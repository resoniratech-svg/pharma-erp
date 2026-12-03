import { useState, useEffect } from 'react';
import {
  X,
  Check,
  XCircle,
  Eye,
  Calendar,
  MapPin,
  AlignLeft,
  UserCircle,
  AlertCircle,
  Video,
  Clock,
  Filter,
} from 'lucide-react';
import {
  PageHeader,
  FilterBar,
  SearchInput,
  SelectFilter,
  TableCard,
  DataTable,
  Badge,
} from './components/shared';
import { type Column } from './components/shared';
import { meetingService, type MRMeeting } from '../../services/meetingService';

export default function MrMeetings() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [meetings, setMeetings] = useState<MRMeeting[]>([]);
  const [viewMeeting, setViewMeeting] = useState<MRMeeting | null>(null);

  const mrId = Number(localStorage.getItem('mrId') || '0');

  useEffect(() => {
    async function loadData() {
      try {
        const activeRole = localStorage.getItem('activeRole')?.toLowerCase();
        const isAdminOrManager = [
          'super-admin',
          'super_admin',
          'admin',
          'national_sales_head',
          'regional_sales_manager',
          'area_sales_manager',
        ].includes(activeRole || '');
        const loaded = await meetingService.loadMeetings(isAdminOrManager ? undefined : mrId);
        setMeetings(loaded);
      } catch (error) {
        console.error('Failed to load meetings from database:', error);
      }
    }
    loadData();
  }, [mrId]);

  const handleUpdateStatus = async (id: string, newStatus: 'Completed' | 'Cancelled') => {
    try {
      if (newStatus === 'Completed') {
        await meetingService.completeMeeting(id);
      } else if (newStatus === 'Cancelled') {
        await meetingService.cancelMeeting(id);
      }
      setMeetings((prev) => prev.map((m) => (m.id === id ? { ...m, status: newStatus } : m)));
    } catch (error) {
      console.error('Failed to update meeting status:', error);
      alert('Failed to update meeting status in the database.');
    }
  };

  const columns: Column<MRMeeting>[] = [
    {
      key: 'title',
      label: 'Meeting Title',
      render: (row) => <span className="font-semibold text-slate-900">{row.title}</span>,
    },
    {
      key: 'organizer',
      label: 'Organizer',
      render: (row) => <span className="text-slate-600 font-medium">{row.organizer || '—'}</span>,
    },
    {
      key: 'date',
      label: 'Date',
      render: (row) => <span className="text-slate-600 font-medium">{row.date || '—'}</span>,
    },
    {
      key: 'time',
      label: 'Time',
      render: (row) => <span className="text-slate-600 font-medium">{row.time || '—'}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        const variant =
          row.status === 'Completed' ? 'success' : row.status === 'Scheduled' ? 'info' : 'neutral';
        return <Badge variant={variant}>{row.status}</Badge>;
      },
    },
    {
      key: 'action',
      label: 'Actions',
      render: (row) => (
        <div className="flex gap-2">
          <button
            onClick={() => setViewMeeting(row)}
            className="p-1.5 bg-slate-50 text-slate-600 border border-slate-200 rounded hover:bg-slate-100 transition-colors"
            title="View Details"
          >
            <Eye className="w-4 h-4" />
          </button>
          {row.status === 'Scheduled' && (
            <>
              <button
                onClick={() => handleUpdateStatus(row.id, 'Completed')}
                className="p-1.5 bg-emerald-50 text-emerald-600 border border-emerald-200 rounded hover:bg-emerald-100 transition-colors"
                title="Mark Completed"
              >
                <Check className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleUpdateStatus(row.id, 'Cancelled')}
                className="p-1.5 bg-rose-50 text-rose-600 border border-rose-200 rounded hover:bg-rose-100 transition-colors"
                title="Cancel Meeting"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const filteredData = meetings.filter((item) => {
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      item.title.toLowerCase().includes(q) ||
      (item.type || '').toLowerCase().includes(q) ||
      (item.organizer || '').toLowerCase().includes(q) ||
      (item.location || '').toLowerCase().includes(q);
    const matchStatus = !statusFilter || item.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const scheduledCount = meetings.filter((m) => m.status === 'Scheduled').length;
  const completedCount = meetings.filter((m) => m.status === 'Completed').length;
  const cancelledCount = meetings.filter((m) => m.status === 'Cancelled').length;

  return (
    <div className="animate-in fade-in duration-500">
      <PageHeader
        title="MR Meeting Tracking"
        subtitle="Track meetings assigned and created for your territory, review agendas, and update meeting status."
      />

      {/* SUMMARY CARDS DASHBOARD */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex items-start gap-3 shadow-sm">
          <Calendar className="w-6 h-6 text-indigo-600 mt-1" />
          <div>
            <h3 className="text-sm font-semibold text-indigo-800">Upcoming Meetings</h3>
            <p className="text-2xl font-bold text-indigo-700 mt-1">{scheduledCount}</p>
          </div>
        </div>

        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3 shadow-sm">
          <Check className="w-6 h-6 text-emerald-600 mt-1" />
          <div>
            <h3 className="text-sm font-semibold text-emerald-800">Completed</h3>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{completedCount}</p>
          </div>
        </div>

        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3 shadow-sm">
          <XCircle className="w-6 h-6 text-rose-600 mt-1" />
          <div>
            <h3 className="text-sm font-semibold text-rose-800">Cancelled</h3>
            <p className="text-2xl font-bold text-rose-700 mt-1">{cancelledCount}</p>
          </div>
        </div>
      </div>

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search meetings, organizer or location..." />
        <div className="w-px h-6 bg-slate-200 mx-2 hidden sm:block" />
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600">Filters:</span>
        </div>
        <SelectFilter
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: 'Scheduled', value: 'Scheduled' },
            { label: 'Completed', value: 'Completed' },
            { label: 'Cancelled', value: 'Cancelled' },
          ]}
          placeholder="All Status"
        />
      </FilterBar>

      <TableCard>
        <DataTable columns={columns} data={filteredData} emptyMessage="No created meetings found." />
      </TableCard>

      {/* VIEW MEETING DETAILS MODAL */}
      {viewMeeting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-100">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h2 className="text-lg font-bold text-slate-800">Meeting Details</h2>
              <button
                onClick={() => setViewMeeting(null)}
                className="text-slate-400 hover:text-slate-700 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-xl font-bold text-slate-900">{viewMeeting.title}</h3>
                </div>
                <Badge
                  variant={
                    viewMeeting.status === 'Completed'
                      ? 'success'
                      : viewMeeting.status === 'Scheduled'
                        ? 'info'
                        : 'neutral'
                  }
                >
                  {viewMeeting.status}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-4 mt-4">
                <div className="flex items-start gap-3">
                  <Calendar className="w-5 h-5 text-slate-400 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase">Date & Time</p>
                    <p className="text-sm text-slate-800 font-medium">{viewMeeting.date || '—'}</p>
                    <p className="text-sm text-slate-600">{viewMeeting.time || '—'}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  {viewMeeting.meetingMode === 'Online' ? (
                    <Video className="w-5 h-5 text-slate-400 mt-0.5" />
                  ) : (
                    <MapPin className="w-5 h-5 text-slate-400 mt-0.5" />
                  )}
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase">
                      Location ({viewMeeting.meetingMode})
                    </p>
                    <p className="text-sm text-slate-800 font-medium">{viewMeeting.location || '—'}</p>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                <div className="flex items-start gap-3">
                  <UserCircle className="w-5 h-5 text-slate-400 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase">Organizer</p>
                    <p className="text-sm text-slate-800 font-medium">{viewMeeting.organizer || '—'}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-slate-400 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase">Priority</p>
                    <p
                      className={`text-sm font-semibold ${
                        viewMeeting.priority === 'High'
                          ? 'text-rose-600'
                          : viewMeeting.priority === 'Medium'
                            ? 'text-amber-600'
                            : 'text-slate-600'
                      }`}
                    >
                      {viewMeeting.priority || 'Medium'}
                    </p>
                  </div>
                </div>
              </div>
              {viewMeeting.reminder !== 'None' && (
                <div className="pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-3">
                    <Clock className="w-5 h-5 text-amber-500" />
                    <p className="text-sm text-slate-700">
                      <span className="font-bold">Reminder:</span> {viewMeeting.reminder} before
                    </p>
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-slate-100">
                {viewMeeting.followUpDate && (
                  <div className="flex items-start gap-3 mt-4">
                    <Calendar className="w-5 h-5 text-slate-400 mt-0.5" />
                    <div className="flex-1">
                      <p className="text-xs font-bold text-slate-500 uppercase">Follow-Up Date</p>
                      <p className="text-sm text-slate-700 mt-1">{viewMeeting.followUpDate}</p>
                    </div>
                  </div>
                )}
                {viewMeeting.outcome && (
                  <div className="flex items-start gap-3 mt-4">
                    <Check className="w-5 h-5 text-slate-400 mt-0.5" />
                    <div className="flex-1">
                      <p className="text-xs font-bold text-slate-500 uppercase">Outcome</p>
                      <p className="text-sm text-slate-700 mt-1">{viewMeeting.outcome}</p>
                    </div>
                  </div>
                )}
                <div className="flex items-start gap-3 mt-4">
                  <AlignLeft className="w-5 h-5 text-slate-400 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-xs font-bold text-slate-500 uppercase">Agenda / Notes</p>
                    <p className="text-sm text-slate-700 mt-1 whitespace-pre-wrap">
                      {viewMeeting.agenda || 'No agenda provided.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end bg-slate-50">
              <button
                className="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 transition-colors"
                onClick={() => setViewMeeting(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
