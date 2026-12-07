// src/services/api.ts

import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

export const api = axios.create({
  baseURL: 'https://pharma-erp-pharma-backend.rrh5yv.easypanel.host/api',
  // baseURL: 'http://192.168.1.2:3000/api', // Local network IP for testing
  responseEncoding: 'utf8',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  async (config) => {
    try {
      const token = await AsyncStorage.getItem('@token');
      if (token && !config.headers?.Authorization) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (e) {
      console.log('Failed to attach auth token to request:', e);
    }
    return config;
  },
  (error) => Promise.reject(error)
);