import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { getTargetAllocations } from '../../services/targetService';
import { getRetailerOrders } from '../../services/orderService';

const formatINR = (val: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(val || 0);

const MyTargetsScreen = () => {
  const [allocations, setAllocations] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const userStr = await AsyncStorage.getItem('@user');
      const user = userStr ? JSON.parse(userStr) : null;
      const empId = user?.employeeId || user?.employee?.id;

      const [allocRes, orderRes] = await Promise.all([
        empId
          ? getTargetAllocations({ allocatedToEmployeeId: empId, status: 'Active' }).catch(() => [])
          : Promise.resolve([]),
        getRetailerOrders().catch(() => []),
      ]);

      setAllocations(Array.isArray(allocRes) ? allocRes : []);
      setOrders(Array.isArray(orderRes) ? orderRes : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const totalTarget = allocations.reduce((s, a) => s + Number(a.targetAmount || 0), 0);
  const totalOrdersVal = orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const totalAchieved = allocations.reduce((s, a) => s + Number(a.achievedAmount || 0), 0) || totalOrdersVal;
  const remaining = Math.max(0, totalTarget - totalAchieved);
  const pct = totalTarget > 0 ? ((totalAchieved / totalTarget) * 100).toFixed(1) : '0.0';

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Text style={styles.title}>🎯 My Allocated Targets</Text>
      <Text style={styles.subtitle}>Targets assigned to you by your manager & achievement progress.</Text>

      {loading ? (
        <ActivityIndicator size="large" color="#4F46E5" style={{ marginTop: 40 }} />
      ) : (
        <>
          <View style={styles.grid}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Assigned Target</Text>
              <Text style={styles.kpiValue}>{formatINR(totalTarget)}</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Achieved</Text>
              <Text style={[styles.kpiValue, { color: '#059669' }]}>{formatINR(totalAchieved)}</Text>
              <Text style={styles.kpiSub}>{pct}%</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Remaining</Text>
              <Text style={[styles.kpiValue, { color: '#D97706' }]}>{formatINR(remaining)}</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Retail Orders</Text>
              <Text style={styles.kpiValue}>{orders.length}</Text>
              <Text style={styles.kpiSub}>{formatINR(totalOrdersVal)}</Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Target Allocations ({allocations.length})</Text>
          {allocations.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No active target allocations assigned yet.</Text>
            </View>
          ) : (
            allocations.map((a, idx) => (
              <View key={a.id || idx} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {a.allocationCode || `Target #${a.id}`} ({a.financialYear || '2026-27'})
                  </Text>
                  <Text style={styles.badge}>{a.allocationPeriod || 'Annual'}</Text>
                </View>
                <Text style={styles.meta}>
                  Target: {formatINR(Number(a.targetAmount || 0))} • Achieved: {formatINR(Number(a.achievedAmount || 0))}
                </Text>
                <Text style={styles.meta}>
                  Period: {a.startDate ? String(a.startDate).split('T')[0] : '-'} to{' '}
                  {a.endDate ? String(a.endDate).split('T')[0] : '-'}
                </Text>
              </View>
            ))
          )}
        </>
      )}
    </ScrollView>
  );
};

export default MyTargetsScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 12, color: '#64748B', marginTop: 2, marginBottom: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 18 },
  kpiCard: {
    width: '48%',
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  kpiLabel: { fontSize: 12, color: '#64748B', marginBottom: 4 },
  kpiValue: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  kpiSub: { fontSize: 11, color: '#64748B', marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A', marginBottom: 10 },
  emptyBox: {
    backgroundColor: '#FFF',
    padding: 24,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyText: { color: '#64748B', fontSize: 13 },
  card: {
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  badge: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4F46E5',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  meta: { fontSize: 12, color: '#475569', marginTop: 2 },
});
