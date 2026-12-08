import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { api } from './api';

export const getCurrentCoordsSafe = async (): Promise<{ latitude: number; longitude: number }> => {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status === 'granted') {
      try {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (loc?.coords) {
          return { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
        }
      } catch {
        const lastLoc = await Location.getLastKnownPositionAsync();
        if (lastLoc?.coords) {
          return { latitude: lastLoc.coords.latitude, longitude: lastLoc.coords.longitude };
        }
      }
    }
  } catch (e) {
    console.log('GPS location fallback in attendanceService:', e);
  }
  return { latitude: 19.076, longitude: 72.8777 };
};

export const checkInAttendance = async (
  mrId: number,
  latitude: number,
  longitude: number
) => {
  const token = await AsyncStorage.getItem('@token');

  const response = await api.post(
    '/attendance/checkin',
    {
      mrId,
      checkInLatitude: latitude,
      checkInLongitude: longitude,
      status: 'PRESENT',
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  return response.data;
};

export const checkOutAttendance = async (
  attendanceId: number,
  latitude: number,
  longitude: number
) => {
  const token = await AsyncStorage.getItem('@token');

  const response = await api.put(
    `/attendance/checkout/${attendanceId}`,
    {
      checkOutLatitude: latitude,
      checkOutLongitude: longitude,
      status: 'PRESENT',
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  return response.data;
};

export const getAttendanceLogs = async () => {
  const token = await AsyncStorage.getItem('@token');
  const mrId = await AsyncStorage.getItem('@mrId');
  if (!mrId || mrId === 'null' || mrId === 'undefined') {
    try {
      const response = await api.get('/attendance', {
        headers: { Authorization: `Bearer ${token}` }
      });
      return response.data.data || response.data || [];
    } catch (e) {
      return [];
    }
  }
  const response = await api.get(`/attendance/mr/${mrId}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return response.data.data || response.data;
};   

export const getASMTeamAttendance = async () => {
  const token = await AsyncStorage.getItem('@token');
  const response = await api.get('/attendance/asm/team', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data.data || response.data;
};

export const getRSMTeamAttendance = async () => {
  const token = await AsyncStorage.getItem('@token');
  try {
    const response = await api.get('/attendance', {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.data.data || response.data;
  } catch (error) {
    console.warn('Fallback to empty array for team attendance');
    return [];
  }
};

///////////////////////////////////////////////////////////////


// Local Timezone Safe Date Generator (IST Safe)
export const getLocalDateStr = (d = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const FIELD_ROLE_NAMES = new Set([
  'NATIONAL_SALES_HEAD',
  'NATIONAL SALES HEAD',
  'NATIONAL SALES MANAGER',
  'NSM',
  'REGIONAL_SALES_MANAGER',
  'REGIONAL SALES MANAGER',
  'RSM',
  'AREA_SALES_MANAGER',
  'AREA SALES MANAGER',
  'ASM',
  'MEDICAL_REPRESENTATIVE',
  'MEDICAL REPRESENTATIVE',
  'MR',
]);

export const isAllowedMobileRole = (role?: string | null): boolean => {
  if (!role) return false;
  return FIELD_ROLE_NAMES.has(String(role).trim().toUpperCase());
};

export const isFieldAttendanceRole = (role?: string | null): boolean => {
  if (!role) return true; // Mobile app portals default to field roles
  return FIELD_ROLE_NAMES.has(String(role).trim().toUpperCase());
};

export const getRoleDashboardRoute = (role?: string | null): string => {
  const upper = String(role || '').trim().toUpperCase();
  if (upper === 'NATIONAL_SALES_HEAD' || upper === 'NATIONAL SALES HEAD' || upper === 'NATIONAL SALES MANAGER' || upper === 'NSM') {
    return 'NSMDashboard';
  }
  if (upper === 'REGIONAL_SALES_MANAGER' || upper === 'REGIONAL SALES MANAGER' || upper === 'RSM') {
    return 'RSMDashboard';
  }
  if (upper === 'AREA_SALES_MANAGER' || upper === 'AREA SALES MANAGER' || upper === 'ASM') {
    return 'ASMDashboard';
  }
  return 'Dashboard';
};

export const getRoleAttendanceRoute = (role?: string | null): string => {
  const upper = String(role || '').trim().toUpperCase();
  if (upper === 'NATIONAL_SALES_HEAD' || upper === 'NATIONAL SALES HEAD' || upper === 'NATIONAL SALES MANAGER' || upper === 'NSM') {
    return 'NSMAttendanceMonitoring';
  }
  if (upper === 'REGIONAL_SALES_MANAGER' || upper === 'REGIONAL SALES MANAGER' || upper === 'RSM') {
    return 'RSMAttendance';
  }
  if (upper === 'AREA_SALES_MANAGER' || upper === 'AREA SALES MANAGER' || upper === 'ASM') {
    return 'ASMAttendance';
  }
  return 'Attendance';
};

export const clearAttendanceSessionStorage = async (clearMrId = true) => {
  const keys = [
    '@checked_in',
    '@attendanceId',
    '@check_in_date',
    '@check_in_time',
    '@check_in_lat',
    '@check_in_lng',
    '@check_in_address',
    '@attendance_date',
  ];
  if (clearMrId) keys.push('@mrId');
  try {
    await AsyncStorage.multiRemove(keys);
  } catch (e) {
    console.log('Failed clearing attendance session keys:', e);
  }
};

export const clearUserSessionStorage = async () => {
  await clearAttendanceSessionStorage(true);
  try {
    await AsyncStorage.multiRemove([
      '@token',
      '@user',
      '@user_name',
      '@designation',
      '@employee_id',
      '@last_login_time',
      '@user_mobile',
      '@user_email',
      '@user_address',
      '@user_password',
      '@attendance_logs',
      '@doctor_visits',
      '@chemist_visits',
      '@monthly_targets',
      '@recent_orders',
      '@orders',
      '@leads',
      '@sales_target',
      '@nsm_keep_menu_open',
      '@nsm_target_planning',
      '@nsm_recent_target_plans',
      '@nsm_rsm_list',
      '@nsm_state_performance',
      '@nsm_team_visits',
      '@rsm_keep_menu_open',
      '@rsm_sales_ops_open',
      '@asm_keep_menu_open',
      '@asm_sales_ops_open',
    ]);
  } catch (e) {
    console.log('Failed clearing user session keys:', e);
  }
};

export const formatRoleLabel = (role?: string | null, fallback = 'Medical Representative'): string => {
  const raw = String(role || '').trim();
  if (!raw) return fallback;
  const upper = raw.toUpperCase();
  if (upper === 'NATIONAL_SALES_HEAD' || upper === 'NSM') return 'National Sales Head';
  if (upper === 'REGIONAL_SALES_MANAGER' || upper === 'RSM') return 'Regional Sales Manager';
  if (upper === 'AREA_SALES_MANAGER' || upper === 'ASM') return 'Area Sales Manager';
  if (upper === 'MEDICAL_REPRESENTATIVE' || upper === 'MR') return 'Medical Representative';
  return raw
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
};

export const loadLoggedInUserMeta = async (
  fallbackName = 'User',
  fallbackRole = 'Medical Representative'
): Promise<{ userName: string; roleLabel: string; rawRole: string }> => {
  try {
    const [storedUserJson, storedName, storedDesignation] = await Promise.all([
      AsyncStorage.getItem('@user'),
      AsyncStorage.getItem('@user_name'),
      AsyncStorage.getItem('@designation'),
    ]);
    const parsedUser = storedUserJson ? JSON.parse(storedUserJson) : null;
    const rawName =
      parsedUser?.employee?.name ||
      parsedUser?.fullName ||
      parsedUser?.name ||
      storedName ||
      fallbackName;
    const rawRole = parsedUser?.role || storedDesignation || '';
    return {
      userName: String(rawName || fallbackName).trim() || fallbackName,
      roleLabel: formatRoleLabel(rawRole, fallbackRole),
      rawRole,
    };
  } catch {
    return { userName: fallbackName, roleLabel: fallbackRole, rawRole: '' };
  }
};

const formatDurationMs = (diffMs: number, suffix = ''): string => {
  if (diffMs <= 0) return '0h 0m';
  const h = Math.floor(diffMs / 3600000);
  const m = Math.floor((diffMs % 3600000) / 60000);
  return `${h}h ${m}m${suffix}`;
};

export const summarizeSelfAttendanceLogs = (logs: any[]) => {
  if (!Array.isArray(logs) || logs.length === 0) {
    return {
      formattedHistory: [] as any[],
      todayHoursLabel: '0h 0m',
      monthHoursLabel: '0 hrs',
    };
  }

  const now = new Date();
  const todayStr = getLocalDateStr(now);
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  let todayMs = 0;
  let monthMs = 0;

  const formattedHistory = logs.map((log: any, idx: number) => {
    const dateObj = new Date(log.attendanceDate || log.date || log.checkInTime || log.createdAt);
    const validDate = !isNaN(dateObj.getTime());
    const dateStr = validDate
      ? dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      : 'Today';
    const inTime = log.checkInTime
      ? new Date(log.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '--';
    const outTime = log.checkOutTime
      ? new Date(log.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : log.checkInTime
      ? 'In-Progress'
      : '--';

    let diffMs = 0;
    let hours = '--';
    if (log.checkInTime && log.checkOutTime) {
      diffMs = Math.max(0, new Date(log.checkOutTime).getTime() - new Date(log.checkInTime).getTime());
      hours = formatDurationMs(diffMs);
    } else if (log.checkInTime) {
      diffMs = Math.max(0, Date.now() - new Date(log.checkInTime).getTime());
      hours = formatDurationMs(diffMs, ' (Active)');
    }

    if (validDate && getLocalDateStr(dateObj) === todayStr) {
      todayMs += diffMs;
    }
    if (validDate && dateObj.getMonth() === currentMonth && dateObj.getFullYear() === currentYear) {
      monthMs += diffMs;
    }

    const rowStatus = log.checkOutTime ? 'Completed' : log.checkInTime ? 'Checked-In' : 'Present';
    return {
      id: String(log.id || idx),
      date: dateStr,
      checkIn: inTime,
      checkOut: outTime,
      hours,
      status: rowStatus,
    };
  });

  const totalMonthHrs = Math.round((monthMs / 3600000) * 10) / 10;
  return {
    formattedHistory,
    todayHoursLabel: formatDurationMs(todayMs),
    monthHoursLabel: `${totalMonthHrs} hrs`,
  };
};

export const syncAttendanceStorageFromResponse = async (
  attendanceResponse: any,
  isCheckout = false
) => {
  const rec = attendanceResponse?.data?.data || attendanceResponse?.data || attendanceResponse;
  const todayDateStr = getLocalDateStr();
  if (isCheckout) {
    await AsyncStorage.setItem('@checked_in', 'false');
    await AsyncStorage.removeItem('@attendanceId');
    await AsyncStorage.setItem('@check_in_date', todayDateStr);
    return;
  }

  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  await AsyncStorage.setItem('@checked_in', 'true');
  await AsyncStorage.setItem('@check_in_date', todayDateStr);
  await AsyncStorage.setItem('@check_in_time', time);
  await AsyncStorage.setItem('@attendance_date', new Date().toISOString());
  if (rec?.id) {
    await AsyncStorage.setItem('@attendanceId', String(rec.id));
  }
  if (rec?.mrId) {
    await AsyncStorage.setItem('@mrId', String(rec.mrId));
  }
};

// Live Backend Attendance Status Verifier
export const checkAttendanceStatus = async (): Promise<{
  isCheckedInToday: boolean;
  isCheckedOutToday: boolean;
  activeRecord?: any;
}> => {
  const todayLocalStr = getLocalDateStr();
  try {
    const token = await AsyncStorage.getItem('@token');
    if (token) {
      const statusRes = await api.get(`/attendance/status?date=${encodeURIComponent(todayLocalStr)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (statusRes.data && statusRes.data.success && statusRes.data.data) {
        const d = statusRes.data.data;
        if (d.isCheckedIn) {
          await AsyncStorage.setItem('@checked_in', 'true');
          await AsyncStorage.setItem('@check_in_date', todayLocalStr);
          await AsyncStorage.setItem(
            '@attendance_date',
            d.activeRecord?.checkInTime || new Date().toISOString()
          );
          if (d.activeRecord?.checkInTime) {
            await AsyncStorage.setItem(
              '@check_in_time',
              new Date(d.activeRecord.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            );
          }
          if (d.activeRecord?.id) {
            await AsyncStorage.setItem('@attendanceId', String(d.activeRecord.id));
          }
          if (d.activeRecord?.mrId) {
            await AsyncStorage.setItem('@mrId', String(d.activeRecord.mrId));
          }
        } else {
          await AsyncStorage.setItem('@checked_in', 'false');
          await AsyncStorage.setItem('@check_in_date', todayLocalStr);
          if (d.isCheckedOut) {
            await AsyncStorage.removeItem('@attendanceId');
          }
        }
        return {
          isCheckedInToday: !!d.isCheckedIn,
          isCheckedOutToday: !!d.isCheckedOut,
          activeRecord: d.activeRecord
        };
      }
    }
  } catch (e) {
    console.log('Error checking /attendance/status in mobile, falling back to logs:', e);
  }
  
  // Call live backend API fallback scoped to logged-in user
  const userJson = await AsyncStorage.getItem('@user');
  const parsedUser = userJson ? JSON.parse(userJson) : null;
  const currentUserId = parsedUser?.id ? Number(parsedUser.id) : null;
  const storedMrId = await AsyncStorage.getItem('@mrId');
  const numericMrId = storedMrId && storedMrId !== 'null' && storedMrId !== 'undefined' ? Number(storedMrId) : null;

  const serverLogs = await getAttendanceLogs();
  const rawLogsList = Array.isArray(serverLogs) ? serverLogs : (serverLogs?.data || []);
  const logsList = rawLogsList.filter((log: any) => {
    if (numericMrId) return Number(log.mrId) === numericMrId;
    if (currentUserId && log.mr?.userId) return Number(log.mr.userId) === currentUserId;
    return false;
  });

  let isCheckedInToday = false;
  let isCheckedOutToday = false;
  let foundTodayLog: any = null;

  if (logsList && logsList.length > 0) {
    const todayLogs = logsList.filter((log: any) => {
      const rawDate = log.date || log.checkIn || log.checkInTime || log.attendanceDate;
      if (!rawDate) return false;
      const logDateStr = getLocalDateStr(new Date(rawDate));
      return logDateStr === todayLocalStr;
    });

    const activeTodayLog = todayLogs.find((log: any) => {
      const checkOut = log.checkOut ?? log.checkOutTime;
      return !checkOut || checkOut === 'null' || checkOut === 'NULL';
    });

    const todayLog = activeTodayLog || todayLogs[0];

    if (todayLog) {
      foundTodayLog = todayLog;
      const checkOut = todayLog.checkOut ?? todayLog.checkOutTime;
      // If no active log remains today, previous session has been checked out
      if (checkOut && checkOut !== 'null' && checkOut !== 'NULL') {
        isCheckedOutToday = true;
        isCheckedInToday = false;
        await AsyncStorage.setItem('@checked_in', 'false');
        await AsyncStorage.removeItem('@attendanceId');
      } else {
        isCheckedInToday = true;
        isCheckedOutToday = false;
        await AsyncStorage.setItem('@checked_in', 'true');
        if (todayLog.id) {
          await AsyncStorage.setItem('@attendanceId', String(todayLog.id));
        }
      }
    }
  }

  return { isCheckedInToday, isCheckedOutToday, activeRecord: foundTodayLog };
};