import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import {
  getRSMTargetSummary,
  allocateTarget,
  updateTargetAllocation,
} from '../services/targetService';
import { getMyTeam } from '../services/employeeService';

const formatINR = (val: number) =>
  `₹${(val / 100000).toFixed(2)} L`;

const formatFullINR = (val: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val);

const RSMTargetAllocationScreen = () => {
  const navigation = useNavigation<any>();
  const [activeTab, setActiveTab] = useState<'Overview' | 'ASM Allocation'>('Overview');
  const [summaries, setSummaries] = useState<any[]>([]);
  const [asms, setAsms] = useState<any[]>([]);
  const [allocationInputs, setAllocationInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchTargets = useCallback(async () => {
    try {
      setLoading(true);
      const [summaryRes, teamRes] = await Promise.all([
        getRSMTargetSummary().catch(() => []),
        getMyTeam().catch(() => []),
      ]);
      const summs = Array.isArray(summaryRes) ? summaryRes : [];
      const team = Array.isArray(teamRes) ? teamRes : [];
      const reportingAsms = team.filter(
        (e: any) => !e.designation || e.designation === 'Area Sales Manager'
      );

      setSummaries(summs);
      setAsms(reportingAsms);

      const nextInputs: Record<string, string> = {};
      if (summs.length > 0 && Array.isArray(summs[0].allocations)) {
        summs[0].allocations.forEach((alloc: any) => {
          if (alloc.status === 'Active' || alloc.status === 'Draft') {
            nextInputs[String(alloc.allocatedToEmployeeId)] = String(
              Math.round(Number(alloc.targetAmount || 0))
            );
          }
        });
      }
      setAllocationInputs(nextInputs);
    } catch (e) {
      console.error(e);
      Alert.alert('Error', 'Failed to load RSM target allocations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchTargets();
    }, [fetchTargets])
  );

  const activeSummary = summaries[0] || null;
  const activeParent = activeSummary?.parentAllocation || null;
  const totalAssigned = summaries.reduce(
    (sum, s) => sum + Number(s.parentAllocation?.targetAmount || 0),
    0
  );
  const totalAllocated = summaries.reduce((sum, s) => sum + Number(s.allocatedAmount || 0), 0);
  const remainingToAllocate = Math.max(0, totalAssigned - totalAllocated);
  const activeAllocations: any[] = activeSummary?.allocations || [];
  const allocatedAsmCount = new Set(
    activeAllocations.filter((a) => Number(a.targetAmount) > 0).map((a) => Number(a.allocatedToEmployeeId))
  ).size;
  const pendingAsmCount = Math.max(0, asms.length - allocatedAsmCount);

  const currentInputTotal = Object.values(allocationInputs).reduce(
    (sum, val) => sum + (Number(String(val).replace(/[^0-9.]/g, '')) || 0),
    0
  );

  const handleSubmitASMAllocations = async () => {
    if (!activeParent) {
      Alert.alert('No Target Assigned', 'You do not have an active NSM target to allocate yet.');
      return;
    }
    const parentAmount = Number(activeParent.targetAmount || 0);
    if (currentInputTotal > parentAmount) {
      Alert.alert(
        'Validation Error',
        `Total ASM allocation (${formatFullINR(currentInputTotal)}) exceeds assigned target (${formatFullINR(parentAmount)}).`
      );
      return;
    }

    try {
      setSaving(true);
      let savedCount = 0;

      for (const asm of asms) {
        const amt = Number(String(allocationInputs[String(asm.id)] || '').replace(/[^0-9.]/g, ''));
        if (!amt || amt <= 0) continue;

        const existing = activeAllocations.find(
          (a) => Number(a.allocatedToEmployeeId) === Number(asm.id)
        );
        if (existing) {
          await updateTargetAllocation(existing.id, { targetAmount: amt, status: 'Active' });
          savedCount++;
        } else {
          await allocateTarget({
            sourceAllocationId: Number(activeParent.id),
            allocatedToEmployeeId: Number(asm.id),
            targetAmount: amt,
            financialYear: activeParent.financialYear || '2026-27',
            allocationPeriod: activeParent.allocationPeriod || 'Annual',
            startDate: activeParent.startDate,
            endDate: activeParent.endDate,
          });
          savedCount++;
        }
      }

      if (savedCount === 0) {
        Alert.alert('No Changes', 'Enter at least one valid ASM allocation amount.');
        return;
      }

      Alert.alert('Success', 'ASM target allocations saved successfully.');
      await fetchTargets();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || err?.message || 'Failed to allocate targets.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.navigate('RSMDashboard')} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.title}>Target Allocation</Text>
      </View>

      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16 }}>
        {/* Page Titles */}
        <Text style={styles.pageTitle}>Target Allocation Workspace</Text>
        <Text style={styles.pageSubtitle}>Review targets received from the NSM and allocate them to your Area Sales Managers.</Text>

        {/* Custom Tabs */}
        <View style={styles.tabsContainer}>
          <TouchableOpacity 
            style={[styles.tabBtn, activeTab === 'Overview' && styles.tabBtnActive]} 
            onPress={() => setActiveTab('Overview')}
          >
            <Text style={[styles.tabText, activeTab === 'Overview' && styles.tabTextActive]}>Overview</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.tabBtn, activeTab === 'ASM Allocation' && styles.tabBtnActive]} 
            onPress={() => setActiveTab('ASM Allocation')}
          >
            <Text style={[styles.tabText, activeTab === 'ASM Allocation' && styles.tabTextActive]}>ASM Allocation</Text>
          </TouchableOpacity>
        </View>

        {/* TAB CONTENT */}
        {loading ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', marginTop: 50 }}>
            <ActivityIndicator size="large" color="#4F46E5" />
            <Text style={{ marginTop: 10, color: '#6B7280' }}>Loading targets...</Text>
          </View>
        ) : activeTab === 'Overview' ? (
          <View>
            {/* ROW 1 CARDS */}
            <View style={styles.cardsRow}>
              <View style={styles.card}>
                <View style={[styles.iconCircle, { backgroundColor: '#F1F5F9' }]}>
                  <Ionicons name="disc-outline" size={18} color="#475569" />
                </View>
                <Text style={styles.cardLabel}>Assigned Target</Text>
                <Text style={styles.cardValue}>{formatINR(totalAssigned)}</Text>
                <Text style={styles.cardSubtitle}>{formatFullINR(totalAssigned)}</Text>
              </View>
              <View style={styles.card}>
                <View style={[styles.iconCircle, { backgroundColor: '#DCFCE7' }]}>
                  <Ionicons name="trending-up-outline" size={18} color="#16A34A" />
                </View>
                <Text style={styles.cardLabel}>Total Allocated</Text>
                <Text style={styles.cardValue}>{formatINR(totalAllocated)}</Text>
                <Text style={styles.cardSubtitle}>{formatFullINR(totalAllocated)}</Text>
              </View>
              <View style={styles.card}>
                <View style={[styles.iconCircle, { backgroundColor: '#F1F5F9' }]}>
                  <Ionicons name="alert-circle-outline" size={18} color="#64748B" />
                </View>
                <Text style={styles.cardLabel}>Remaining Target</Text>
                <Text style={styles.cardValue}>{formatINR(remainingToAllocate)}</Text>
                <Text style={styles.cardSubtitle}>Available for allocation</Text>
              </View>
              <View style={styles.card}>
                <View style={[styles.iconCircle, { backgroundColor: '#F3E8FF' }]}>
                  <Ionicons name="calendar-outline" size={18} color="#9333EA" />
                </View>
                <Text style={styles.cardLabel}>Planning Period</Text>
                <Text style={styles.cardValue}>{activeParent?.financialYear || '2026-27'}</Text>
                <Text style={styles.cardSubtitle}>{activeParent?.allocationPeriod || 'Annual'}</Text>
              </View>
            </View>

            {/* ROW 2 CARDS */}
            <View style={styles.cardsRow}>
              <View style={styles.card}>
                <View style={[styles.iconCircle, { backgroundColor: '#F1F5F9' }]}>
                  <Ionicons name="disc-outline" size={18} color="#475569" />
                </View>
                <Text style={styles.cardLabel}>Total Active ASMs</Text>
                <Text style={styles.cardValue}>{asms.length}</Text>
                <Text style={styles.cardSubtitle}></Text>
              </View>
              <View style={styles.card}>
                <View style={[styles.iconCircle, { backgroundColor: '#DCFCE7' }]}>
                  <Ionicons name="checkmark-circle-outline" size={18} color="#16A34A" />
                </View>
                <Text style={styles.cardLabel}>Allocated ASMs</Text>
                <Text style={styles.cardValue}>{allocatedAsmCount}</Text>
                <Text style={styles.cardSubtitle}></Text>
              </View>
              <View style={styles.card}>
                <View style={[styles.iconCircle, { backgroundColor: '#FEF3C7' }]}>
                  <Ionicons name="warning-outline" size={18} color="#D97706" />
                </View>
                <Text style={styles.cardLabel}>Pending Allocation</Text>
                <Text style={styles.cardValue}>{pendingAsmCount}</Text>
                <Text style={styles.cardSubtitle}></Text>
              </View>
            </View>

            {/* BIG BLOCK: Assigned Targets */}
            <View style={styles.emptyStateBlock}>
              <Text style={styles.emptyStateTitle}>Assigned Targets (from NSM)</Text>
              {summaries.length === 0 ? (
                <View style={styles.emptyStateInner}>
                  <View style={styles.bigSearchIcon}>
                    <Ionicons name="search-outline" size={32} color="#94A3B8" />
                  </View>
                  <Text style={styles.emptyStateDesc}>No targets have been assigned to you yet.</Text>
                </View>
              ) : (
                summaries.map((s: any, idx: number) => {
                  const p = s.parentAllocation || {};
                  return (
                    <View
                      key={p.id || idx}
                      style={{
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                        borderRadius: 10,
                        padding: 14,
                        marginBottom: 12,
                        backgroundColor: '#F8FAFC',
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                        <Text style={{ fontWeight: '700', color: '#0F172A', fontSize: 14 }}>
                          {p.allocationCode || `Target #${p.id}`} ({p.financialYear || '2026-27'})
                        </Text>
                        <Text style={{ color: '#4F46E5', fontWeight: '600', fontSize: 12 }}>
                          {p.allocationPeriod || 'Annual'}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#475569' }}>
                          Assigned: <Text style={{ fontWeight: '700', color: '#0F172A' }}>{formatFullINR(Number(p.targetAmount || 0))}</Text>
                        </Text>
                        <Text style={{ fontSize: 12, color: '#475569' }}>
                          Allocated: <Text style={{ fontWeight: '700', color: '#16A34A' }}>{formatFullINR(Number(s.allocatedAmount || 0))}</Text>
                        </Text>
                        <Text style={{ fontSize: 12, color: '#475569' }}>
                          Balance: <Text style={{ fontWeight: '700', color: '#D97706' }}>{formatFullINR(Number(s.remainingAmount || 0))}</Text>
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </View>
        ) : (
          <View style={styles.emptyStateBlock}>
            <Text style={styles.emptyStateTitle}>Allocate Target to ASMs</Text>
            {!activeParent ? (
              <Text style={styles.emptyStateDesc}>No active NSM target available to allocate.</Text>
            ) : asms.length === 0 ? (
              <Text style={styles.emptyStateDesc}>No Area Sales Managers reporting to you.</Text>
            ) : (
              <View>
                <Text style={{ fontSize: 12, color: '#475569', marginBottom: 12 }}>
                  Pool: {formatFullINR(Number(activeParent.targetAmount || 0))} | Entered Total: {formatFullINR(currentInputTotal)}
                </Text>
                {asms.map((asm: any) => {
                  const key = String(asm.id);
                  return (
                    <View
                      key={key}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingVertical: 12,
                        borderBottomWidth: 1,
                        borderBottomColor: '#E2E8F0',
                      }}
                    >
                      <View style={{ flex: 1, paddingRight: 12 }}>
                        <Text style={{ fontWeight: '700', color: '#0F172A', fontSize: 14 }}>{asm.name}</Text>
                        <Text style={{ color: '#64748B', fontSize: 12 }}>
                          {asm.employeeCode || '-'} • {asm.headquarters || asm.area || '-'}
                        </Text>
                      </View>
                      <TextInput
                        style={{
                          width: 130,
                          borderWidth: 1,
                          borderColor: '#CBD5E1',
                          borderRadius: 8,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          backgroundColor: '#FFF',
                          color: '#0F172A',
                          textAlign: 'right',
                        }}
                        keyboardType="numeric"
                        placeholder="Amount (₹)"
                        value={allocationInputs[key] || ''}
                        onChangeText={(val) =>
                          setAllocationInputs((prev) => ({
                            ...prev,
                            [key]: val.replace(/[^0-9]/g, ''),
                          }))
                        }
                      />
                    </View>
                  );
                })}
                <TouchableOpacity
                  onPress={handleSubmitASMAllocations}
                  disabled={saving}
                  style={{
                    marginTop: 16,
                    backgroundColor: '#4F46E5',
                    paddingVertical: 12,
                    borderRadius: 10,
                    alignItems: 'center',
                    opacity: saving ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}>
                    {saving ? 'Saving Allocations...' : 'Submit ASM Allocations'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        {/* Bottom spacer */}
        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

export default RSMTargetAllocationScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: '#FFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  backBtn: { padding: 4, marginRight: 12, backgroundColor: '#F1F5F9', borderRadius: 8 },
  title: { fontSize: 20, fontWeight: 'bold', color: '#0F172A' },
  
  pageTitle: { fontSize: 22, fontWeight: 'bold', color: '#0F172A', marginTop: 12, marginBottom: 6 },
  pageSubtitle: { fontSize: 13, color: '#64748B', marginBottom: 20 },
  
  tabsContainer: { flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 8, padding: 4, alignSelf: 'flex-start', marginBottom: 24 },
  tabBtn: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 6 },
  tabBtnActive: { backgroundColor: '#FFF', shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  tabText: { fontSize: 13, fontWeight: '500', color: '#64748B' },
  tabTextActive: { color: '#0F172A', fontWeight: '600' },

  cardsRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 16 },
  card: { 
    backgroundColor: '#FFF', 
    borderRadius: 16, 
    padding: 16, 
    width: '48%', 
    marginBottom: 16, 
    borderWidth: 1, 
    borderColor: '#F1F5F9',
    shadowColor: '#000', 
    shadowOffset: { width: 0, height: 1 }, 
    shadowOpacity: 0.02, 
    shadowRadius: 4, 
    elevation: 1 
  },
  iconCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  cardLabel: { fontSize: 12, color: '#64748B', fontWeight: '500', marginBottom: 4 },
  cardValue: { fontSize: 22, fontWeight: 'bold', color: '#0F172A', marginBottom: 4 },
  cardSubtitle: { fontSize: 10, color: '#94A3B8', minHeight: 14 },

  emptyStateBlock: { backgroundColor: '#FFF', borderRadius: 12, padding: 16, borderWidth: 1, borderColor: '#E2E8F0', marginTop: 8 },
  emptyStateTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A', marginBottom: 20 },
  emptyStateInner: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  bigSearchIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  emptyStateDesc: { fontSize: 14, color: '#64748B' }
});
