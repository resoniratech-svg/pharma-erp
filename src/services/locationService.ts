import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

const getAuthConfig = async () => {
  const token = await AsyncStorage.getItem('@token');
  return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
};

export const locationService = {
  getLocations: async () => {
    try {
      const response = await api.get('/locations', await getAuthConfig());
      return response.data;
    } catch (error) {
      console.error('Error fetching locations:', error);
      throw error;
    }
  },
  createLocation: async (data: { type: string; value: string; parent?: string }) => {
    try {
      const response = await api.post('/locations', data, await getAuthConfig());
      return response.data;
    } catch (error) {
      console.error('Error creating location:', error);
      throw error;
    }
  },
};
