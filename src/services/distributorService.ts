import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

export const getDistributors = async () => {
  const token = await AsyncStorage.getItem('@token');
  const response = await api.get('/distributors', {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (Array.isArray(response.data)) {
    return response.data;
  }
  if (Array.isArray(response.data?.data)) {
    return response.data.data;
  }
  return [];
};
