import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

export const createDoctorVisit = async (
  doctorId: number,
  remarks: string,
  productsDiscussed: string,
  samplesGiven: number,
  latitude?: number,
  longitude?: number
) => {
  const token = await AsyncStorage.getItem('@token');
  const mrId = await AsyncStorage.getItem('@mrId');

  const response = await api.post(
    '/doctor-visits',
    {
      mrId: Number(mrId),
      doctorId: Number(doctorId),
      remarks,
      productsDiscussed,
      samplesGiven,
      latitude,
      longitude,
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  return response.data;
};

export const createDoctor = async (
  name: string,
  specialization: string,
  hospital: string,
  mobile: string
) => {
  const token = await AsyncStorage.getItem('@token');
  const doctorCode = `DOC${Date.now()}`;
  const response = await api.post(
    '/doctors',
    {
      doctorCode,
      name,
      specialization,
      hospital,
      mobile,
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  return response.data.data || response.data;
};

export const getDoctors = async () => {
  const token = await AsyncStorage.getItem('@token');
  const response = await api.get('/doctors', {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return response.data;
};

export const getDoctorVisitsByMr = async () => {
  const token = await AsyncStorage.getItem('@token');
  const mrId = await AsyncStorage.getItem('@mrId');
  if (!mrId || mrId === 'null' || mrId === 'undefined') return [];
  const response = await api.get(`/doctor-visits/mr/${mrId}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return response.data.data || response.data;
};

export const updateDoctorVisit = async (
  visitId: string | number,
  doctorId: number,
  remarks: string,
  productsDiscussed: string,
  samplesGiven: number,
  latitude?: number,
  longitude?: number
) => {
  const token = await AsyncStorage.getItem('@token');
  const mrId = await AsyncStorage.getItem('@mrId');
  const response = await api.put(
    `/doctor-visits/${visitId}`,
    {
      mrId: Number(mrId),
      doctorId: Number(doctorId),
      remarks,
      productsDiscussed,
      samplesGiven,
      latitude,
      longitude,
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  return response.data;
};

export const getAllDoctorVisits = async () => {
  const response = await api.get('/doctor-visits');
  return response.data?.data || response.data || [];
};

export const bulkImportDoctorVisits = async (rows: any[]) => {
  const response = await api.post('/doctor-visits/bulk', { rows });
  return response.data;
};
