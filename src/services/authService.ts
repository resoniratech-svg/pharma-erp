// src/services/authService.ts

import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

export const loginUser = async (
  email: string,
  password: string
) => {
  const response = await api.post(
    '/auth/login',
    {
      email,
      password,
    }
  );

  return response.data;
};

/**
 * Change password via backend API.
 * POST /auth/change-password
 * Never store passwords in AsyncStorage.
 */
export const changePassword = async (
  currentPassword: string,
  newPassword: string
) => {
  const token = await AsyncStorage.getItem('@token');
  const mrId  = await AsyncStorage.getItem('@mrId');

  const response = await api.post(
    '/auth/change-password',
    { mrId: Number(mrId), currentPassword, newPassword },
    { headers: { Authorization: `Bearer ${token}` } }
  );

  return response.data;
};

/**
 * Update MR contact/profile information via backend API.
 * PATCH /mr/profile/:mrId
 * AsyncStorage is updated ONLY after the API succeeds.
 */
export const updateMrProfile = async (
  mobile: string,
  email: string,
  address: string
) => {
  const token = await AsyncStorage.getItem('@token');
  const mrId  = await AsyncStorage.getItem('@mrId');

  const response = await api.patch(
    `/mr/profile/${mrId}`,
    { mobile, email, address },
    { headers: { Authorization: `Bearer ${token}` } }
  );

  return response.data;
};
export const getMe = async () => {
  const token = await AsyncStorage.getItem('@token');
  const response = await api.get('/auth/me', {
    headers: { Authorization: `Bearer ${token}`}
  });
  return response.data;
};

export const updateProfile = async (payload: {
  name?: string;
  email?: string;
  mobile?: string;
  address?: string;
  profileImage?: string | null;
  currentPassword?: string;
  newPassword?: string;
  gstNumber?: string;
  licenseNumber?: string;
  upiId?: string;
}) => {
  const token = await AsyncStorage.getItem('@token');
  const response = await api.put('/auth/profile', payload, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
};

export const forgotPassword = async (email: string) => {
  const response = await api.post('/auth/forgot-password', { email });
  return response.data;
};

export const resetPassword = async (id: string | number, token: string, newPassword: string) => {
  const response = await api.post('/auth/reset-password', {
    id,
    token,
    newPassword,
  });
  return response.data;
};
