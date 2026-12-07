import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

const getAuthConfig = async () => {
  const token = await AsyncStorage.getItem('@token');
  return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
};

export const leadService = {
  getLeads: async () => {
    try {
      const response = await api.get('/leads', await getAuthConfig());
      return response.data;
    } catch (error) {
      console.error('Error fetching leads:', error);
      throw error;
    }
  },

  getLeadsByMr: async (mrId: number | string) => {
    try {
      if (!mrId || mrId === 'null' || mrId === 'undefined') return [];
      const response = await api.get(`/leads/mr/${mrId}`, await getAuthConfig());
      return response.data;
    } catch (error) {
      console.error('Error fetching MR leads:', error);
      throw error;
    }
  },

  getScopedLeads: async (): Promise<any[]> => {
    const [mrIdStr, designation, userJson] = await Promise.all([
      AsyncStorage.getItem('@mrId'),
      AsyncStorage.getItem('@designation'),
      AsyncStorage.getItem('@user'),
    ]);
    let role = designation || '';
    try {
      const parsed = userJson ? JSON.parse(userJson) : null;
      if (parsed?.role) role = parsed.role;
    } catch {}
    const upperRole = String(role).trim().toUpperCase();
    const isMR = upperRole === 'MEDICAL_REPRESENTATIVE' || upperRole === 'MR';
    const mrId = mrIdStr && mrIdStr !== 'null' && mrIdStr !== 'undefined' ? Number(mrIdStr) : null;

    const response =
      isMR && mrId ? await leadService.getLeadsByMr(mrId) : await leadService.getLeads();
    return Array.isArray(response) ? response : response?.data || [];
  },

  getLeadById: async (id: number) => {
    try {
      const response = await api.get(`/leads/${id}`, await getAuthConfig());
      return response.data;
    } catch (error) {
      console.error(`Error fetching lead ${id}:`, error);
      throw error;
    }
  },

  createLead: async (data: any) => {
    try {
      const response = await api.post('/leads', data, await getAuthConfig());
      return response.data;
    } catch (error) {
      console.error('Error creating lead:', error);
      throw error;
    }
  },

  updateLead: async (id: number, data: any) => {
    try {
      const response = await api.put(`/leads/${id}`, data, await getAuthConfig());
      return response.data;
    } catch (error) {
      console.error(`Error updating lead ${id}:`, error);
      throw error;
    }
  },

  assignLead: async (id: number, assignedToMrId: number) => {
    try {
      const response = await api.patch(`/leads/${id}/assign`, { mrId: assignedToMrId }, await getAuthConfig());
      return response.data;
    } catch (error) {
      console.error(`Error assigning lead ${id}:`, error);
      throw error;
    }
  },

  convertLead: async (id: number, convertedTo: string, stockistId?: number) => {
    try {
      const response = await api.patch(
        `/leads/${id}/convert`,
        { convertedTo, stockistId },
        await getAuthConfig()
      );
      return response.data;
    } catch (error) {
      console.error(`Error converting lead ${id}:`, error);
      throw error;
    }
  },
};
