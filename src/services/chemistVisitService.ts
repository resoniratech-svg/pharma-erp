import { apiRequest } from './apiClient';

export type VisitPartyType = 'CHEMIST' | 'STOCKIST';

export interface ChemistVisit {
  id: string;
  partyType: VisitPartyType;
  visitCategory: 'Chemist' | 'Stockist';
  chemistId?: number;
  stockistId?: number;
  chemistName: string;
  shopName?: string;
  mobile?: string;
  address?: string;
  visitDate: string;
  visitTime: string;
  visitType: 'Routine Visit' | 'Payment Collection' | 'New Chemist' | 'Stockist Visit';
  stockCheck: 'Yes' | 'No' | 'Pending';
  quantity?: string;
  productsDiscussed: string;
  orderValue: string;
  remarks?: string;
  status: 'Completed' | 'Scheduled' | 'Missed';
  mrId?: number;
  mrName?: string;
  mrCode?: string;
  territory?: string;
  latitude?: string;
  longitude?: string;
  distanceVerified?: string;
  nextFollowUp?: string;
}

let visitsCache: ChemistVisit[] = [];

try {
  const data = localStorage.getItem('chemist_visits');
  if (data) {
    visitsCache = JSON.parse(data);
  }
} catch (e) {
  console.error('Failed to parse cached chemist visits:', e);
}

const mapBackendChemistVisit = (v: any): ChemistVisit => {
  const emp = v.mr?.user?.employee;
  const partyType: VisitPartyType =
    String(v.partyType || (v.stockistId && !v.chemistId ? 'STOCKIST' : 'CHEMIST')).toUpperCase() === 'STOCKIST'
      ? 'STOCKIST'
      : 'CHEMIST';
  const isStockist = partyType === 'STOCKIST';
  const party = isStockist ? v.stockist : v.chemist;
  const partyName = party?.name || (isStockist ? 'Stockist' : 'Chemist');
  const rawTime = v.visitTime || (v.visitDate ? new Date(v.visitDate).toTimeString().slice(0, 5) : '10:00');

  return {
    id: String(v.id),
    partyType,
    visitCategory: isStockist ? 'Stockist' : 'Chemist',
    chemistId: v.chemistId ? Number(v.chemistId) : undefined,
    stockistId: v.stockistId ? Number(v.stockistId) : undefined,
    mrId: v.mrId,
    mrName: emp?.name || v.mr?.name || 'MR',
    mrCode: emp?.employeeCode || v.mr?.mrCode || '',
    territory: emp?.territory || v.mr?.territory || party?.territory || '',
    chemistName: partyName,
    shopName: partyName,
    mobile: party?.mobile || '',
    address: party?.address || '',
    visitDate: v.visitDate ? String(v.visitDate).split('T')[0] : new Date().toISOString().split('T')[0],
    visitTime: rawTime,
    visitType: (v.visitType || (isStockist ? 'Stockist Visit' : 'Routine Visit')) as ChemistVisit['visitType'],
    stockCheck: (v.stockCheck || 'Pending') as ChemistVisit['stockCheck'],
    quantity: v.quantity || '',
    productsDiscussed: v.productsDiscussed || '',
    orderValue: String(v.orderValue || 0),
    remarks: v.remarks || '',
    status: (v.status || 'Completed') as ChemistVisit['status'],
    latitude: v.latitude !== undefined && v.latitude !== null ? String(v.latitude) : undefined,
    longitude: v.longitude !== undefined && v.longitude !== null ? String(v.longitude) : undefined,
    nextFollowUp: v.nextFollowUpDate ? String(v.nextFollowUpDate).split('T')[0] : '',
  };
};

export const chemistVisitService = {
  getAll(): ChemistVisit[] {
    return visitsCache;
  },

  async loadChemistVisits(mrId: number, partyType?: VisitPartyType): Promise<ChemistVisit[]> {
    try {
      const qs = partyType ? `?partyType=${partyType}` : '';
      const response = await apiRequest<{ success: boolean; data: any[] }>(`/chemist-visits/mr/${mrId}${qs}`);
      if (response.success && Array.isArray(response.data)) {
        const mapped = response.data.map(mapBackendChemistVisit);
        if (!partyType) {
          visitsCache = mapped;
          localStorage.setItem('chemist_visits', JSON.stringify(visitsCache));
        }
        return mapped;
      }
    } catch (err) {
      console.error('Failed to load chemist/stockist visits from backend:', err);
    }
    return visitsCache;
  },

  async loadAllChemistVisits(partyType?: VisitPartyType): Promise<ChemistVisit[]> {
    try {
      const qs = partyType ? `?partyType=${partyType}` : '';
      const response = await apiRequest<{ success: boolean; data: any[] }>(`/chemist-visits${qs}`);
      if (response.success && Array.isArray(response.data)) {
        const mapped = response.data.map(mapBackendChemistVisit);
        if (!partyType) {
          visitsCache = mapped;
          localStorage.setItem('chemist_visits', JSON.stringify(visitsCache));
        }
        return mapped;
      }
    } catch (err) {
      console.error('Failed to load all chemist/stockist visits from backend:', err);
    }
    return visitsCache;
  },

  async addChemistVisit(
    mrId: number,
    visit: Partial<ChemistVisit> & {
      chemistId?: number;
      stockistId?: number;
      stockistCode?: string;
      stockistName?: string;
      partyType?: VisitPartyType;
    }
  ): Promise<ChemistVisit> {
    const dbPayload = {
      mrId: mrId > 0 ? mrId : undefined,
      partyType: visit.partyType || 'CHEMIST',
      chemistId: visit.chemistId,
      chemistName: visit.chemistName,
      stockistId: visit.stockistId,
      stockistCode: visit.stockistCode,
      stockistName: visit.stockistName || visit.chemistName,
      location: visit.address,
      mobile: visit.mobile,
      visitDate: visit.visitDate || new Date().toISOString().split('T')[0],
      visitTime: visit.visitTime || '10:00',
      visitType: visit.visitType || (visit.partyType === 'STOCKIST' ? 'Stockist Visit' : 'Routine Visit'),
      stockCheck: visit.stockCheck || 'Pending',
      quantity: visit.quantity || '',
      status: visit.status || 'Completed',
      remarks: visit.remarks || '',
      productsDiscussed: visit.productsDiscussed || '',
      orderValue: visit.orderValue ? Number(visit.orderValue) : 0,
      latitude: visit.latitude ? Number(visit.latitude) : null,
      longitude: visit.longitude ? Number(visit.longitude) : null,
      nextFollowUpDate: visit.nextFollowUp || null,
    };

    const response = await apiRequest<{ success: boolean; data: any }>('/chemist-visits', {
      method: 'POST',
      bodyData: dbPayload,
    });

    if (!response.success || !response.data) {
      throw new Error('Failed to save chemist/stockist visit');
    }

    const mapped = mapBackendChemistVisit(response.data);
    visitsCache = [mapped, ...visitsCache];
    localStorage.setItem('chemist_visits', JSON.stringify(visitsCache));
    return mapped;
  },

  async bulkImportChemistVisits(rows: any[]): Promise<ChemistVisit[]> {
    const response = await apiRequest<{ success: boolean; insertedCount: number; data: any[]; message?: string }>(
      '/chemist-visits/bulk',
      {
        method: 'POST',
        bodyData: { rows },
      }
    );

    if (!response.success || !Array.isArray(response.data)) {
      throw new Error(response.message || 'Failed to import chemist/stockist visits');
    }

    const mapped = response.data.map(mapBackendChemistVisit);
    visitsCache = [...mapped, ...visitsCache];
    localStorage.setItem('chemist_visits', JSON.stringify(visitsCache));
    return mapped;
  },

  async deleteChemistVisit(id: string): Promise<boolean> {
    const response = await apiRequest<{ success: boolean }>(`/chemist-visits/${id}`, {
      method: 'DELETE',
    });
    if (response.success) {
      visitsCache = visitsCache.filter((v) => v.id !== id);
      localStorage.setItem('chemist_visits', JSON.stringify(visitsCache));
    }
    return response.success;
  },
};
