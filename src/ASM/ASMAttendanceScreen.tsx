import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getASMTeamAttendance,
  checkInAttendance,
  checkOutAttendance,
  checkAttendanceStatus,
  getAttendanceLogs,
  getCurrentCoordsSafe,
  syncAttendanceStorageFromResponse,
} from '../services/attendanceService';

const ASMAttendanceScreen = () => {
  const navigation = useNavigation<any>();
  const [activeTab, setActiveTab] = useState<'MyAttendance' | 'TeamAttendance'>('MyAttendance');

  // Self Attendance State
  const [isCheckedIn, setIsCheckedIn] = useState(false);
  const [hasCheckedOut, setHasCheckedOut] = useState(false);
  const [checkInTime, setCheckInTime] = useState<string | null>(null);
  const [checkOutTime, setCheckOutTime] = useState<string | null>(null);
  const [activeAttendanceId, setActiveAttendanceId] = useState<number | null>(null);

  // Self Attendance History
  const [attendanceHistory, setAttendanceHistory] = useState<any[]>([]);

  const [teamAttendanceData, setTeamAttendanceData] = useState<any[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(false);

  const loadSelfStatus = useCallback(async () => {
    try {
      const status = await checkAttendanceStatus();
      setIsCheckedIn(status.isCheckedInToday);
      setHasCheckedOut(status.isCheckedOutToday);
      if (status.activeRecord) {
        setActiveAttendanceId(status.activeRecord.id);
        if (status.activeRecord.checkInTime) {
          setCheckInTime(new Date(status.activeRecord.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
        if (status.activeRecord.checkOutTime) {
          setCheckOutTime(new Date(status.activeRecord.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
      }

      const logs = await getAttendanceLogs();
      if (Array.isArray(logs) && logs.length > 0) {
        const formatted = logs.map((log: any, idx: number) => {
          const dateObj = new Date(log.attendanceDate || log.date || log.createdAt);
          const dateStr = !isNaN(dateObj.getTime())
            ? dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
            : 'Today';
          const inTime = log.checkInTime ? new Date(log.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--';
          const outTime = log.checkOutTime ? new Date(log.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : (log.checkInTime ? 'In-Progress' : '--');
          let hours = '--';
          if (log.checkInTime && log.checkOutTime) {
            const diffMs = new Date(log.checkOutTime).getTime() - new Date(log.checkInTime).getTime();
            if (diffMs > 0) {
              const h = Math.floor(diffMs / 3600000);
              const m = Math.floor((diffMs % 3600000) / 60000);
              hours = `${h}h ${m}m`;
            }
          } else if (log.checkInTime) {
            const diffMs = Date.now() - new Date(log.checkInTime).getTime();
            if (diffMs > 0) {
              const h = Math.floor(diffMs / 3600000);
              const m = Math.floor((diffMs % 3600000) / 60000);
              hours = `${h}h ${m}m (Active)`;
            }
          }
          const rowStatus = log.checkOutTime ? 'Completed' : (log.checkInTime ? 'Checked-In' : 'Present');
          return {
            id: String(log.id || idx),
            date: dateStr,
            checkIn: inTime,
            checkOut: outTime,
            hours,
            status: rowStatus
          };
        });
        setAttendanceHistory(formatted);
      }
    } catch (e) {
      console.log('Failed to check ASM self attendance status:', e);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSelfStatus();
    }, [loadSelfStatus])
  );

  useEffect(() => {
    if (activeTab === 'TeamAttendance') {
      fetchTeamAttendance();
    }
  }, [activeTab]);

  const fetchTeamAttendance = async () => {
    try {
      setLoadingTeam(true);
      const data = await getASMTeamAttendance();
      if (data && data.length > 0) {
        setTeamAttendanceData(data.map((item: any) => {
           const presence = item.status === 'PRESENT' ? 1 : 0;
           return {
              id: item.id?.toString() || Math.random().toString(),
              mrName: item.mr?.user?.employee?.name || item.mr?.employee?.name || item.mr?.name || 'Unknown',
              region: item.territory || 'Unassigned',
              workingDays: 26, // Derived dynamically in a real scenario
              present: presence,
              absent: presence ? 0 : 1,
              leave: 0,
              late: 0,
              latePct: '0%',
              earlyOut: 0,
              missingPunch: item.checkOutTime ? 0 : 1,
              gpsException: 0,
              attdPct: presence ? '100%' : '0%',
              status: presence ? 'Good' : 'Needs Focus',
              statusBg: presence ? '#DCFCE7' : '#FEE2E2',
              statusColor: presence ? '#15803D' : '#DC2626'
           };
        }));
      } else {
        setTeamAttendanceData([]);
      }
    } catch (error) {
      console.error('Failed to fetch team attendance', error);
    } finally {
      setLoadingTeam(false);
    }
  };

  const handleCheckIn = async () => {
    try {
      const rawMrId = await AsyncStorage.getItem('@mrId');
      const mrId = rawMrId ? Number(rawMrId) : 0;
      const coords = await getCurrentCoordsSafe();
      const res = await checkInAttendance(mrId, coords.latitude, coords.longitude);
      await syncAttendanceStorageFromResponse(res, false);
      const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setIsCheckedIn(true);
      setHasCheckedOut(false);
      setCheckInTime(time);
      setCheckOutTime(null);
      if (res?.data?.id || res?.id) {
        setActiveAttendanceId(res?.data?.id || res?.id);
      }
      Alert.alert(
        '🟢 Checked In Successfully',
        `Recorded Check-In at ${time} (Lat: ${coords.latitude.toFixed(4)}, Lng: ${coords.longitude.toFixed(4)}).`
      );
      loadSelfStatus();
    } catch (e: any) {
      Alert.alert('Check-In', e?.response?.data?.message || e?.message || 'Check-In failed');
    }
  };

  const handleCheckOut = async () => {
    try {
      const storedId = await AsyncStorage.getItem('@attendanceId');
      const idToCheckout = activeAttendanceId || (storedId ? Number(storedId) : 0);
      const coords = await getCurrentCoordsSafe();
      await checkOutAttendance(idToCheckout, coords.latitude, coords.longitude);
      await syncAttendanceStorageFromResponse(null, true);
      const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setIsCheckedIn(false);
      setHasCheckedOut(true);
      setCheckOutTime(time);
      Alert.alert('🔴 Checked Out Successfully', `Recorded Check-Out at ${time}.`);
      loadSelfStatus();
    } catch (e: any) {
      Alert.alert('Check-Out', e?.response?.data?.message || e?.message || 'Check-Out failed');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity onPress={() => navigation.navigate('ASMDashboard')} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={24} color="#0F172A" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>📋 Attendance & GPS Tracking</Text>
            <Text style={styles.subtitle}>Self GPS attendance punch-in & Team Attendance health tracking.</Text>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* 2 Main Attendance Tabs */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'MyAttendance' && styles.activeTab]}
            onPress={() => setActiveTab('MyAttendance')}
          >
            <Text style={[styles.tabText, activeTab === 'MyAttendance' && styles.activeTabText]}>👤 My Attendance</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tab, activeTab === 'TeamAttendance' && styles.activeTab]}
            onPress={() => setActiveTab('TeamAttendance')}
          >
            <Text style={[styles.tabText, activeTab === 'TeamAttendance' && styles.activeTabText]}>👥 Team Attendance</Text>
          </TouchableOpacity>
        </View>

        {/* ── TAB 1: MY ATTENDANCE ── */}
        {activeTab === 'MyAttendance' && (
          <View>
            {/* Punch In / Punch Out Card */}
            <View style={styles.punchCard}>
              <View style={{ alignItems: 'center', marginBottom: 14 }}>
                <Text style={styles.punchStatusTitle}>
                  {isCheckedIn ? '🟢 Currently Checked-In' : hasCheckedOut ? '🔴 Shift Completed Today' : '⚪ Not Checked-In Today'}
                </Text>
                <Text style={styles.punchStatusSub}>
                  {isCheckedIn ? `In since ${checkInTime}` : hasCheckedOut ? `Checked out at ${checkOutTime || '--'}` : 'Tap Check-In button to record today’s attendance'}
                </Text>
                <View style={styles.gpsPill}>
                  <Ionicons name="location-outline" size={13} color="#4F46E5" />
                  <Text style={styles.gpsPillText}>GPS Location: Live Device Tracking</Text>
                </View>
              </View>

              <View style={styles.punchBtnRow}>
                <TouchableOpacity
                  style={[styles.punchBtn, (isCheckedIn || hasCheckedOut) ? styles.disabledBtn : styles.checkInBtn]}
                  disabled={isCheckedIn || hasCheckedOut}
                  onPress={handleCheckIn}
                >
                  <Ionicons name="location-outline" size={20} color="#FFF" />
                  <Text style={styles.punchBtnText}>Check-In</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.punchBtn, !isCheckedIn ? styles.disabledBtn : styles.checkOutBtn]}
                  disabled={!isCheckedIn}
                  onPress={handleCheckOut}
                >
                  <Ionicons name="log-out-outline" size={20} color="#FFF" />
                  <Text style={styles.punchBtnText}>Check-Out</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Hours Summary Boxes */}
            <View style={styles.hoursGrid}>
              <View style={styles.hoursBox}>
                <Ionicons name="time-outline" size={20} color="#4F46E5" />
                <Text style={styles.hoursVal}>{isCheckedIn ? '4h 15m' : '8h 45m'}</Text>
                <Text style={styles.hoursLbl}>Working Hours Today</Text>
              </View>

              <View style={styles.hoursBox}>
                <Ionicons name="calendar-outline" size={20} color="#059669" />
                <Text style={[styles.hoursVal, { color: '#059669' }]}>184 hrs</Text>
                <Text style={styles.hoursLbl}>Total Hours This Month</Text>
              </View>
            </View>

            {/* Attendance History Table */}
            <View style={[styles.card, { marginTop: 16 }]}>
              <Text style={styles.cardTitle}>📜 Attendance History</Text>

              {attendanceHistory.map((item) => (
                <View key={item.id} style={styles.historyRow}>
                  <View>
                    <Text style={styles.historyDate}>{item.date}</Text>
                    <Text style={styles.historyTime}>In: {item.checkIn} | Out: {item.checkOut}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.historyHours}>{item.hours}</Text>
                    <Text style={[
                      styles.historyStatus,
                      item.status === 'Checked-In'
                        ? { color: '#059669', fontWeight: 'bold' }
                        : item.status === 'Completed'
                        ? { color: '#4F46E5', fontWeight: 'bold' }
                        : { color: '#059669' }
                    ]}>
                      {item.status === 'Checked-In' ? '🟢 Checked-In' : item.status === 'Completed' ? '⚪ Checked-Out' : item.status}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* ── TAB 2: TEAM ATTENDANCE (MRs) ── */}
        {activeTab === 'TeamAttendance' && (
          <View>
            {/* Team Counters */}
            <View style={styles.summaryGrid}>
              <View style={[styles.summaryBox, { backgroundColor: '#ECFDF5' }]}>
                <Text style={[styles.sumVal, { color: '#059669' }]}>91</Text>
                <Text style={styles.sumLbl}>Present</Text>
              </View>

              <View style={[styles.summaryBox, { backgroundColor: '#FEE2E2' }]}>
                <Text style={[styles.sumVal, { color: '#DC2626' }]}>5</Text>
                <Text style={styles.sumLbl}>Absent</Text>
              </View>

              <View style={[styles.summaryBox, { backgroundColor: '#FEF3C7' }]}>
                <Text style={[styles.sumVal, { color: '#D97706' }]}>4</Text>
                <Text style={styles.sumLbl}>Leave</Text>
              </View>

              <View style={[styles.summaryBox, { backgroundColor: '#F3E8FF' }]}>
                <Text style={[styles.sumVal, { color: '#7E22CE' }]}>8</Text>
                <Text style={styles.sumLbl}>Late Check-In</Text>
              </View>
            </View>

            {/* MR Team Attendance & GPS Exception Health List */}
            <View style={[styles.card, { marginTop: 16 }]}>
              <Text style={styles.cardTitle}>👨‍💼 MR Attendance & GPS Exception Health</Text>

              {teamAttendanceData.map((item) => (
                <View key={item.id} style={styles.teamAttdCard}>
                  <View style={styles.teamAttdHeader}>
                    <View>
                      <Text style={styles.teamRsmName}>{item.mrName}</Text>
                      <Text style={styles.teamRegion}>📍 {item.region}</Text>
                    </View>
                    <View style={[styles.attdBadge, { backgroundColor: item.statusBg }]}>
                      <Text style={[styles.attdBadgeText, { color: item.statusColor }]}>{item.attdPct} ({item.status})</Text>
                    </View>
                  </View>

                  <View style={styles.teamStatsGrid}>
                    <View style={styles.teamStatBox}>
                      <Text style={styles.statLabel}>Present</Text>
                      <Text style={[styles.statVal, { color: '#059669' }]}>{item.present}</Text>
                    </View>

                    <View style={styles.teamStatBox}>
                      <Text style={styles.statLabel}>Late Check-In %</Text>
                      <Text style={[styles.statVal, { color: '#7E22CE' }]}>{item.latePct}</Text>
                    </View>

                    <View style={styles.teamStatBox}>
                      <Text style={styles.statLabel}>Early Out</Text>
                      <Text style={[styles.statVal, { color: '#D97706' }]}>{item.earlyOut}</Text>
                    </View>

                    <View style={styles.teamStatBox}>
                      <Text style={styles.statLabel}>Missing Punch</Text>
                      <Text style={[styles.statVal, { color: '#DC2626' }]}>{item.missingPunch}</Text>
                    </View>

                    <View style={styles.teamStatBox}>
                      <Text style={styles.statLabel}>GPS Exceptions</Text>
                      <Text style={[styles.statVal, { color: '#B91C1C' }]}>{item.gpsException}</Text>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

export default ASMAttendanceScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { 
    flexDirection: 'row', 
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: 16, 
    backgroundColor: '#FFF', 
    borderBottomWidth: 1, 
    borderBottomColor: '#E2E8F0',
    gap: 12
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1
  },
  backBtn: { 
    padding: 6, 
    marginRight: 12, 
    backgroundColor: '#F1F5F9', 
    borderRadius: 8,
    marginTop: 2
  },
  title: { fontSize: 20, fontWeight: 'bold', color: '#0F172A' },
  subtitle: { fontSize: 12, color: '#64748B', marginTop: 2 },
  scrollContent: { padding: 16 },

  tabContainer: { flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 10, padding: 3, marginBottom: 16 },
  tab: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: 8 },
  activeTab: { backgroundColor: '#FFF', elevation: 1 },
  tabText: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  activeTabText: { color: '#4F46E5', fontWeight: 'bold' },

  punchCard: { backgroundColor: '#FFF', padding: 18, borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 14 },
  punchStatusTitle: { fontSize: 16, fontWeight: 'bold', color: '#0F172A' },
  punchStatusSub: { fontSize: 11, color: '#64748B', marginTop: 4 },
  gpsPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#EEF2FF', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginTop: 8, gap: 4 },
  gpsPillText: { fontSize: 10, color: '#4F46E5', fontWeight: '600' },
  punchBtnRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  punchBtn: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 12, borderRadius: 10, gap: 6 },
  checkInBtn: { backgroundColor: '#059669' },
  checkOutBtn: { backgroundColor: '#DC2626' },
  disabledBtn: { backgroundColor: '#CBD5E1' },
  punchBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },

  hoursGrid: { flexDirection: 'row', gap: 10 },
  hoursBox: { flex: 1, backgroundColor: '#FFF', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center' },
  hoursVal: { fontSize: 17, fontWeight: 'bold', color: '#4F46E5', marginTop: 4 },
  hoursLbl: { fontSize: 10, color: '#64748B', marginTop: 2 },

  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  summaryBox: { width: '48%', backgroundColor: '#FFF', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center' },
  sumVal: { fontSize: 18, fontWeight: 'bold', color: '#0F172A' },
  sumLbl: { fontSize: 11, color: '#64748B', marginTop: 2 },

  card: { backgroundColor: '#FFF', padding: 16, borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0' },
  cardTitle: { fontSize: 15, fontWeight: 'bold', color: '#0F172A', marginBottom: 12 },
  historyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  historyDate: { fontSize: 13, fontWeight: 'bold', color: '#0F172A' },
  historyTime: { fontSize: 11, color: '#64748B', marginTop: 2 },
  historyHours: { fontSize: 12, fontWeight: 'bold', color: '#4F46E5' },
  historyStatus: { fontSize: 11, fontWeight: 'bold', marginTop: 2 },

  teamAttdCard: { backgroundColor: '#F8FAFC', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 10 },
  teamAttdHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  teamRsmName: { fontSize: 14, fontWeight: 'bold', color: '#0F172A' },
  teamRegion: { fontSize: 11, color: '#64748B', marginTop: 2 },
  attdBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  attdBadgeText: { fontSize: 10, fontWeight: 'bold' },

  teamStatsGrid: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  teamStatBox: { flex: 1, alignItems: 'center' },
  statLabel: { fontSize: 8, color: '#94A3B8', textAlign: 'center' },
  statVal: { fontSize: 11, fontWeight: 'bold', color: '#0F172A', marginTop: 2 },
});
