// src/services/api.ts

import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

export const api = axios.create({
  baseURL: process.env.EXPO_PUBLIC_API_URL || 'https://pharma-erp-pharma-erp-backend.ocfbtd.easypanel.host/api',
  // baseURL: 'http://192.168.1.2:5000/api', // Local network IP for testing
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