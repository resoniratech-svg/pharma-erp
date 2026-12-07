import { useCallback, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  checkAttendanceStatus,
  clearAttendanceSessionStorage,
  getRoleAttendanceRoute,
  isFieldAttendanceRole,
} from '../services/attendanceService';

export const useCheckInGate = (fallbackRole?: string) => {
  const navigation = useNavigation<any>();
  const [isCheckedIn, setIsCheckedIn] = useState<boolean>(true);
  const [isCheckedOut, setIsCheckedOut] = useState<boolean>(false);
  const [showCheckInModal, setShowCheckInModal] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<string>(fallbackRole || '');

  const refreshGateStatus = useCallback(async () => {
    try {
      const userJson = await AsyncStorage.getItem('@user');
      const parsedUser = userJson ? JSON.parse(userJson) : null;
      const role = parsedUser?.role || (await AsyncStorage.getItem('@designation')) || fallbackRole || '';
      setUserRole(role);

      if (!isFieldAttendanceRole(role)) {
        setIsCheckedIn(true);
        setIsCheckedOut(false);
        setShowCheckInModal(false);
        return { isCheckedInToday: true, isCheckedOutToday: false };
      }

      const status = await checkAttendanceStatus();
      setIsCheckedIn(status.isCheckedInToday);
      setIsCheckedOut(status.isCheckedOutToday);
      setShowCheckInModal(!status.isCheckedInToday);
      return status;
    } catch (e) {
      console.log('useCheckInGate verify failed:', e);
      return { isCheckedInToday: isCheckedIn, isCheckedOutToday: isCheckedOut };
    }
  }, [fallbackRole, isCheckedIn, isCheckedOut]);

  useFocusEffect(
    useCallback(() => {
      refreshGateStatus();
    }, [refreshGateStatus])
  );

  const openCheckIn = useCallback(() => {
    setShowCheckInModal(false);
    navigation.navigate('CheckIn');
  }, [navigation]);

  const openAttendanceLog = useCallback(() => {
    setShowCheckInModal(false);
    const routeName = getRoleAttendanceRoute(userRole || fallbackRole);
    navigation.navigate(routeName);
  }, [navigation, userRole, fallbackRole]);

  const handleGateLogout = useCallback(async () => {
    setShowCheckInModal(false);
    await clearAttendanceSessionStorage(true);
    await AsyncStorage.multiRemove(['@token', '@user', '@user_name', '@designation']);
    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
  }, [navigation]);

  /**
   * Verifies active Check-In before running an operational task or navigating.
   */
  const requireCheckIn = useCallback(
    async (onAllowed: () => void | Promise<void>) => {
      const status = await refreshGateStatus();
      if (!status.isCheckedInToday) {
        setShowCheckInModal(true);
        return false;
      }
      await onAllowed();
      return true;
    },
    [refreshGateStatus]
  );

  return {
    isCheckedIn,
    isCheckedOut,
    showCheckInModal,
    setShowCheckInModal,
    refreshGateStatus,
    openCheckIn,
    openAttendanceLog,
    handleGateLogout,
    requireCheckIn,
  };
};
