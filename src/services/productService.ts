import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

export const getProducts = async () => {
  const token = await AsyncStorage.getItem('@token');

  const response = await api.get(
    '/products',
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  return response.data.data;
};

export const getLowStockAlerts = async () => {
  const response = await api.get('/alerts/low-stock');
  return response.data?.data || response.data || [];
};

export const getExpiringBatchAlerts = async () => {
  const response = await api.get('/alerts/expiring-batches');
  return response.data?.data || response.data || [];
};