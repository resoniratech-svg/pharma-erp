import { apiRequest } from './apiClient';

export interface MRMeeting {
  id: string;
  title: string;
  type: string;
  organizer: string;
  location: string;
  meetingMode: 'Offline' | 'Online' | 'Hybrid';
  date: string;
  time: string;
  rawTime: string;
  priority: 'High' | 'Medium' | 'Low';
  reminder: '15 Minutes' | '30 Minutes' | '1 Hour' | '1 Day' | 'None';
  status: 'Scheduled' | 'Completed' | 'Cancelled';
  agenda: string;
  participants: string;
  attendeesCount: number;
  followUpDate: string;
  outcome: string;
}

const STORAGE_KEY = 'crm_meetings';

function getLocalMeetings(): MRMeeting[] {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return [];
  try {
    return JSON.parse(stored) as MRMeeting[];
  } catch {
    return [];
  }
}

function saveLocalMeetings(meetings: MRMeeting[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(meetings));
}

function mapBackendToMRMeeting(m: any): MRMeeting {
  const rawDateTime = m.meetingDate || m.date || m.createdAt || '';
  const d = rawDateTime ? new Date(rawDateTime) : null;
  const isValidDate = Boolean(d && !isNaN(d.getTime()));

  const dateStr = isValidDate && d
    ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    : (m.date || '');

  const rawDesc = m.description || m.agenda || '';
  const leadMatch = rawDesc.match(/Lead:\s*([^\]|]+)/i);
  const timeMatch = rawDesc.match(/Time:\s*([0-9]{1,2}:[0-9]{2}\s*(?:AM|PM|am|pm)?)/i);
  const rawTimeMatch = rawDesc.match(/RawTime:\s*([0-9]{1,2}:[0-9]{2})/i);
  const cleanAgenda = rawDesc.replace(/\[[^\]]*(?:Lead|Time|ID)[^\]]*\]\s*/gi, '').trim();

  const timeStr =
    (timeMatch ? timeMatch[1].trim() : null) ||
    (isValidDate && d
      ? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
      : m.time || '10:00 AM');

  const rawTimeStr =
    (rawTimeMatch ? rawTimeMatch[1].trim() : null) ||
    (isValidDate && d
      ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
      : m.rawTime || '10:00');

  const sUpper = String(m.status || 'SCHEDULED').toUpperCase();
  const status: MRMeeting['status'] =
    sUpper === 'COMPLETED' ? 'Completed' : sUpper === 'CANCELLED' ? 'Cancelled' : 'Scheduled';

  const organizerName =
    m.organizer ||
    m.mr?.name ||
    (leadMatch ? leadMatch[1].trim() : '') ||
    m.meetingDoctors?.[0]?.doctor?.name ||
    m.meetingChemists?.[0]?.chemist?.name ||
    'Manager / CRM';

  const participantsList =
    m.participants ||
    [
      ...(m.meetingDoctors || []).map((md: any) => md.doctor?.name),
      ...(m.meetingChemists || []).map((mc: any) => mc.chemist?.name),
      ...(m.meetingHospitals || []).map((mh: any) => mh.hospital?.name),
      ...(m.meetingStockists || []).map((ms: any) => ms.stockist?.name),
    ]
      .filter(Boolean)
      .join(', ');

  return {
    id: String(m.id),
    title: m.title || 'Scheduled Meeting',
    type: m.type || m.meetingType || 'Scheduled Meeting',
    organizer: organizerName,
    location: m.location || m.venue || '—',
    meetingMode: (m.meetingMode || 'Offline') as MRMeeting['meetingMode'],
    date: dateStr,
    time: timeStr,
    rawTime: rawTimeStr,
    priority: (m.priority || 'Medium') as MRMeeting['priority'],
    reminder: (m.reminder || '15 Minutes') as MRMeeting['reminder'],
    status,
    agenda: cleanAgenda,
    participants: participantsList,
    attendeesCount: participantsList
      ? participantsList.split(',').map((s: string) => s.trim()).filter(Boolean).length
      : Number(m.attendeesCount) || 0,
    followUpDate: m.followUpDate || '',
    outcome: m.outcome || '',
  };
}

export const meetingService = {
  getAll(): MRMeeting[] {
    return getLocalMeetings();
  },

  async getLiveMeetings(): Promise<any[]> {
    try {
      const res = await apiRequest<{ success: boolean; data: any[] }>('/meetings');
      if (res && res.success && Array.isArray(res.data)) {
        saveLocalMeetings(res.data);
        return res.data;
      }
    } catch (e) {
      console.error('Failed to load live meetings:', e);
    }
    return getLocalMeetings();
  },

  async loadMeetings(mrId?: number): Promise<MRMeeting[]> {
    try {
      const endpoint = mrId && mrId > 0 ? `/meetings/mr/${mrId}` : '/meetings';
      const res = await apiRequest<{ success: boolean; data: any[] }>(endpoint);
      if (res.success && Array.isArray(res.data)) {
        const mapped = res.data.map(mapBackendToMRMeeting);
        saveLocalMeetings(mapped);
        return mapped;
      }
    } catch (e) {
      console.error(e);
    }
    return getLocalMeetings().map(mapBackendToMRMeeting);
  },

  async addMeeting(mrId: number, meeting: Partial<MRMeeting> & { doctorId?: number; chemistId?: number; meetingDate?: string; description?: string }): Promise<MRMeeting> {
    try {
      const meetingDate = meeting.meetingDate || (meeting.date ? `${meeting.date}T${meeting.rawTime || meeting.time || '10:00'}:00` : new Date().toISOString());
      const res = await apiRequest<{ success: boolean; data: MRMeeting }>('/meetings', {
        method: 'POST',
        bodyData: { ...meeting, meetingDate, mrId }
      });
      if (res.success && res.data) {
        const meetings = getLocalMeetings();
        meetings.unshift(res.data);
        saveLocalMeetings(meetings);
        return res.data;
      }
    } catch (e) {
      console.error(e);
      throw e;
    }
    throw new Error('Failed to create meeting');
  },

  async updateMeeting(id: number | string, data: Partial<MRMeeting>): Promise<boolean> {
    try {
      const res = await apiRequest<{ success: boolean; data: MRMeeting }>(`/meetings/${id}`, {
        method: 'PUT',
        bodyData: data
      });
      if (res.success && res.data) {
        const meetings = getLocalMeetings();
        const index = meetings.findIndex(m => String(m.id) === String(id));
        if (index !== -1) {
          meetings[index] = res.data;
          saveLocalMeetings(meetings);
        }
        return true;
      }
    } catch (e) {
      console.error(e);
    }
    return false;
  },

  async deleteMeeting(id: number | string): Promise<boolean> {
    try {
      const res = await apiRequest<{ success: boolean }>(`/meetings/${id}`, { method: 'DELETE' });
      if (res.success) return true;
    } catch (e) {
      console.error(e);
    }
    return false;
  },

  async completeMeeting(id: number | string): Promise<boolean> {
    return this.updateMeeting(id, { status: 'Completed' });
  },

  async cancelMeeting(id: number | string): Promise<boolean> {
    return this.updateMeeting(id, { status: 'Cancelled' });
  }
};
