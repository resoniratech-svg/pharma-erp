import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

export const getMyTeam = async () => {
  const token = await AsyncStorage.getItem('@token');
  const response = await api.get('/sales-organization/my-team', {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return response.data.data || response.data;
};

export const getEmployees = async (params?: {
  designation?: string;
  status?: string;
  reportsToId?: number | string;
  search?: string;
}) => {
  const query = new URLSearchParams();
  if (params?.designation) query.append('designation', params.designation);
  if (params?.status) query.append('status', params.status);
  if (params?.reportsToId !== undefined && params?.reportsToId !== null && params?.reportsToId !== '') {
    query.append('reportsToId', String(params.reportsToId));
  }
  if (params?.search) query.append('search', params.search);
  const qs = query.toString() ? `?${query.toString()}` : '';
  const response = await api.get(`/sales-organization/employees${qs}`);
  return response.data?.data || response.data || [];
};

export const createEmployee = async (data: any) => {
  const token = await AsyncStorage.getItem('@token');
  const response = await api.post('/sales-organization/employees', data, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const updateEmployee = async (id: number | string, data: any) => {
  const response = await api.put(`/sales-organization/employees/${id}`, data);
  return response.data;
};
