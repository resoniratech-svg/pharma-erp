import { apiRequest } from './apiClient';

export interface DoctorVisit {
  id: string;
  doctorName: string;
  specialty: string;
  clinic: string;
  mobile?: string;
  visitDate: string;
  visitTime: string;
  visitType: 'Routine Visit' | 'Follow Up' | 'New Doctor';
  doctorClass: 'A' | 'B' | 'C';
  productsDiscussed: string;
  samplesGiven: string;
  prescriptionPotential: 'High' | 'Medium' | 'Low';
  nextFollowUp: string;
  remarks?: string;
  status: 'Completed' | 'Scheduled' | 'Missed';
  mrId?: number;
  mrName?: string;
  mrCode?: string;
  territory?: string;
  latitude?: string;
  longitude?: string;
  distanceVerified?: string;
}

let visitsCache: DoctorVisit[] = [];

try {
  const data = localStorage.getItem('doctor_visits');
  if (data) {
    visitsCache = JSON.parse(data);
  }
} catch (e) {
  console.error('Failed to parse cached doctor visits:', e);
}

const mapBackendDoctorVisit = (v: any): DoctorVisit => {
  const emp = v.mr?.user?.employee;
  const rawTime = v.visitTime || (v.visitDate ? new Date(v.visitDate).toTimeString().slice(0, 5) : '10:00');
  const rawClass = String(v.doctorClass || 'B').replace(/^Class\s+/i, '').toUpperCase();
  const doctorClass = (['A', 'B', 'C'].includes(rawClass) ? rawClass : 'B') as DoctorVisit['doctorClass'];

  return {
    id: String(v.id),
    mrId: v.mrId,
    mrName: emp?.name || v.mr?.name || 'MR',
    mrCode: emp?.employeeCode || v.mr?.mrCode || '',
    territory: emp?.territory || v.mr?.territory || v.doctor?.territory || '',
    doctorName: v.doctor?.name || 'Dr. Unknown',
    specialty: v.doctor?.specialization || 'General',
    clinic: v.doctor?.hospital || v.doctor?.address || 'Clinic',
    mobile: v.doctor?.mobile || '',
    visitDate: v.visitDate ? String(v.visitDate).split('T')[0] : new Date().toISOString().split('T')[0],
    visitTime: rawTime,
    visitType: (v.visitType || 'Routine Visit') as DoctorVisit['visitType'],
    doctorClass,
    productsDiscussed: v.productsDiscussed || '',
    samplesGiven: String(v.samplesGiven ?? 0),
    prescriptionPotential: (v.prescriptionPotential || 'Medium') as DoctorVisit['prescriptionPotential'],
    nextFollowUp: v.nextFollowUpDate ? String(v.nextFollowUpDate).split('T')[0] : '',
    remarks: v.remarks || '',
    status: (v.status || 'Completed') as DoctorVisit['status'],
    latitude: v.latitude !== undefined && v.latitude !== null ? String(v.latitude) : undefined,
    longitude: v.longitude !== undefined && v.longitude !== null ? String(v.longitude) : undefined,
    distanceVerified: v.distanceVerified,
  };
};

export const doctorVisitService = {
  getAll(): DoctorVisit[] {
    return visitsCache;
  },

  async loadDoctorVisits(mrId?: number): Promise<DoctorVisit[]> {
    try {
      const endpoint = mrId ? `/doctor-visits/mr/${mrId}` : '/doctor-visits';
      const response = await apiRequest<{ success: boolean; data: any[] }>(endpoint);
      if (response && response.success && Array.isArray(response.data)) {
        visitsCache = response.data.map(mapBackendDoctorVisit);
        localStorage.setItem('doctor_visits', JSON.stringify(visitsCache));
      }
    } catch (e) {
      console.error('Failed to load doctor visits from backend:', e);
    }
    return visitsCache;
  },

  async loadAllDoctorVisits(): Promise<DoctorVisit[]> {
    try {
      const response = await apiRequest<{ success: boolean; data: any[] }>('/doctor-visits');
      if (response.success && Array.isArray(response.data)) {
        visitsCache = response.data.map(mapBackendDoctorVisit);
        localStorage.setItem('doctor_visits', JSON.stringify(visitsCache));
      }
    } catch (err) {
      console.error('Failed to load all doctor visits from backend:', err);
    }
    return visitsCache;
  },

  async addDoctorVisit(mrId: number, visit: Partial<DoctorVisit> & { doctorId?: number }): Promise<DoctorVisit> {
    const dbPayload = {
      mrId: mrId > 0 ? mrId : undefined,
      doctorId: visit.doctorId,
      doctorName: visit.doctorName,
      specialty: visit.specialty,
      clinic: visit.clinic,
      mobile: visit.mobile,
      visitDate: visit.visitDate || new Date().toISOString().split('T')[0],
      visitTime: visit.visitTime || '10:00',
      visitType: visit.visitType || 'Routine Visit',
      doctorClass: visit.doctorClass || 'B',
      prescriptionPotential: visit.prescriptionPotential || 'Medium',
      status: visit.status || 'Completed',
      remarks: visit.remarks || '',
      productsDiscussed: visit.productsDiscussed || '',
      samplesGiven: visit.samplesGiven ? Number(visit.samplesGiven) : 0,
      latitude: visit.latitude ? Number(visit.latitude) : null,
      longitude: visit.longitude ? Number(visit.longitude) : null,
      nextFollowUpDate: visit.nextFollowUp || null,
    };

    const response = await apiRequest<{ success: boolean; data: any }>('/doctor-visits', {
      method: 'POST',
      bodyData: dbPayload,
    });

    if (!response.success || !response.data) {
      throw new Error('Failed to save doctor visit');
    }

    const mapped = mapBackendDoctorVisit(response.data);
    visitsCache = [mapped, ...visitsCache];
    localStorage.setItem('doctor_visits', JSON.stringify(visitsCache));
    return mapped;
  },

  async bulkImportDoctorVisits(rows: any[]): Promise<DoctorVisit[]> {
    const response = await apiRequest<{ success: boolean; insertedCount: number; data: any[]; message?: string }>(
      '/doctor-visits/bulk',
      {
        method: 'POST',
        bodyData: { rows },
      }
    );

    if (!response.success || !Array.isArray(response.data)) {
      throw new Error(response.message || 'Failed to import doctor visits');
    }

    const mapped = response.data.map(mapBackendDoctorVisit);
    visitsCache = [...mapped, ...visitsCache];
    localStorage.setItem('doctor_visits', JSON.stringify(visitsCache));
    return mapped;
  },

  async deleteDoctorVisit(id: string): Promise<boolean> {
    const response = await apiRequest<{ success: boolean }>(`/doctor-visits/${id}`, {
      method: 'DELETE',
    });
    if (response.success) {
      visitsCache = visitsCache.filter((v) => v.id !== id);
      localStorage.setItem('doctor_visits', JSON.stringify(visitsCache));
    }
    return response.success;
  },
};
