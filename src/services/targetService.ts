import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

export const getTargetsByMr = async () => {
  const token = await AsyncStorage.getItem('@token');
  const mrId = await AsyncStorage.getItem('@mrId');
  if (!mrId || mrId === 'null' || mrId === 'undefined') return [];
  const response = await api.get(`/targets/mr/${mrId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data.data;
};

export const getASMTargetSummary = async () => {
  const token = await AsyncStorage.getItem('@token');
  const response = await api.get('/target-allocations/asm-summary', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data.data || response.data;
};

export const getRSMTargetSummary = async () => {
  const token = await AsyncStorage.getItem('@token');
  const response = await api.get('/target-allocations/rsm-summary', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data.data || response.data;
};

export const allocateTarget = async (data: any) => {
  const token = await AsyncStorage.getItem('@token');
  const response = await api.post('/target-allocations/allocate', data, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const getNationalTargets = async (financialYear?: string) => {
  const qs = financialYear ? `?financialYear=${encodeURIComponent(financialYear)}` : '';
  const response = await api.get(`/target-allocations/national-targets${qs}`);
  return response.data?.data || response.data || [];
};

export const createNationalTarget = async (data: {
  financialYear: string;
  planningPeriod?: string;
  targetType?: string;
  targetAmount: number;
  startDate?: string;
  endDate?: string;
  remarks?: string;
  status?: string;
}) => {
  const response = await api.post('/target-allocations/national-targets', data);
  return response.data;
};

export const updateNationalTarget = async (id: number | string, data: any) => {
  const response = await api.put(`/target-allocations/national-targets/${id}`, data);
  return response.data;
};

export const getNationalTargetSummary = async (financialYear = '2026-27') => {
  const response = await api.get(
    `/target-allocations/summary?financialYear=${encodeURIComponent(financialYear)}`
  );
  return response.data?.data || response.data;
};

export const getTargetAllocations = async (params?: {
  financialYear?: string;
  allocatedToEmployeeId?: number | string;
  status?: string;
}) => {
  const query = new URLSearchParams();
  if (params?.financialYear) query.append('financialYear', params.financialYear);
  if (params?.allocatedToEmployeeId) {
    query.append('allocatedToEmployeeId', String(params.allocatedToEmployeeId));
  }
  if (params?.status) query.append('status', params.status);
  const qs = query.toString() ? `?${query.toString()}` : '';
  const response = await api.get(`/target-allocations${qs}`);
  return response.data?.data || response.data || [];
};

export const updateTargetAllocation = async (id: number | string, data: any) => {
  const response = await api.put(`/target-allocations/${id}`, data);
  return response.data;
};

export const cancelTargetAllocation = async (id: number | string) => {
  const response = await api.delete(`/target-allocations/${id}`);
  return response.data;
};
