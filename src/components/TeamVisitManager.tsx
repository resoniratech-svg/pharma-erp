import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { getAllDoctorVisits, bulkImportDoctorVisits } from '../services/doctorService';
import { getAllChemistVisits, bulkImportChemistVisits } from '../services/chemistService';
import { downloadVisitTemplate, exportVisitsToExcel } from '../utils/visitExcelUtils';
import VisitExcelImportModal from './VisitExcelImportModal';

export type TeamVisitTab = 'doctor' | 'chemist' | 'stockist';

interface TeamVisitManagerProps {
  title?: string;
  subtitle?: string;
  roleLabel?: string;
  showBackButton?: boolean;
}

const TeamVisitManager: React.FC<TeamVisitManagerProps> = ({
  title = 'Team Visits',
  subtitle = 'Doctor, Chemist & Stockist field visits with Excel import/export.',
  roleLabel = 'Team',
  showBackButton = false,
}) => {
  const navigation = useNavigation<any>();
  const [activeTab, setActiveTab] = useState<TeamVisitTab>('doctor');
  const [doctorVisits, setDoctorVisits] = useState<any[]>([]);
  const [chemistVisits, setChemistVisits] = useState<any[]>([]);
  const [stockistVisits, setStockistVisits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<any | null>(null);

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [docs, chems] = await Promise.all([
        getAllDoctorVisits().catch(() => []),
        getAllChemistVisits().catch(() => []),
      ]);

      const mappedDocs = (Array.isArray(docs) ? docs : []).map((d: any) => {
        const emp = d.mr?.user?.employee || d.mr?.employee;
        return {
          id: `doc-${d.id}`,
          visitDate: d.visitDate ? String(d.visitDate).split('T')[0] : '-',
          visitTime: d.visitTime || (d.visitDate ? new Date(d.visitDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-'),
          mrName: emp?.name || d.mr?.name || 'MR',
          mrCode: emp?.employeeCode || d.mr?.mrCode || '',
          partyName: d.doctor?.name || d.doctorName || 'Doctor',
          doctorName: d.doctor?.name || d.doctorName || 'Doctor',
          specialty: d.doctor?.specialization || d.specialty || 'General',
          clinic: d.doctor?.hospital || d.clinic || '-',
          mobile: d.doctor?.mobile || d.mobile || '',
          territory: emp?.territory || emp?.headquarters || d.mr?.territory || '-',
          productsDiscussed: d.productsDiscussed || '-',
          samplesGiven: d.samplesGiven ?? 0,
          remarks: d.remarks || '-',
          status: d.status || 'Completed',
        };
      });

      const mappedChems: any[] = [];
      const mappedStocks: any[] = [];

      (Array.isArray(chems) ? chems : []).forEach((c: any) => {
        const emp = c.mr?.user?.employee || c.mr?.employee;
        const isStockist =
          String(c.partyType || (c.stockistId && !c.chemistId ? 'STOCKIST' : 'CHEMIST')).toUpperCase() ===
          'STOCKIST';
        const party = isStockist ? c.stockist : c.chemist;
        const row = {
          id: `${isStockist ? 'stk' : 'chm'}-${c.id}`,
          partyType: isStockist ? 'STOCKIST' : 'CHEMIST',
          visitDate: c.visitDate ? String(c.visitDate).split('T')[0] : '-',
          visitTime: c.visitTime || '-',
          mrName: emp?.name || c.mr?.name || 'MR',
          mrCode: emp?.employeeCode || c.mr?.mrCode || '',
          partyName: party?.name || c.stockistName || c.chemistName || (isStockist ? 'Stockist' : 'Chemist'),
          chemistName: party?.name || c.chemistName || 'Chemist',
          stockistName: party?.name || c.stockistName || 'Stockist',
          shopName: party?.name || c.shopName || '',
          stockistType: c.stockistType || 'Wholesale Distributor',
          stockistClass: c.stockistClass || 'B',
          businessPotential: c.businessPotential || 'Medium',
          address: party?.address || c.location || '-',
          location: party?.address || c.location || '-',
          mobile: party?.mobile || c.mobile || '',
          territory: emp?.territory || emp?.headquarters || c.mr?.territory || '-',
          productsDiscussed: c.productsDiscussed || '-',
          pobAmount: Number(c.orderValue || 0),
          orderValue: Number(c.orderValue || 0),
          stockCheck: c.stockCheck || 'Pending',
          samplesGiven: Number(c.samplesGiven || 0),
          remarks: c.remarks || '-',
          status: c.status || 'Completed',
        };
        if (isStockist) mappedStocks.push(row);
        else mappedChems.push(row);
      });

      setDoctorVisits(mappedDocs);
      setChemistVisits(mappedChems);
      setStockistVisits(mappedStocks);
    } catch (e) {
      console.error('Failed to load team visits:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll])
  );

  const currentList = useMemo(() => {
    const base =
      activeTab === 'doctor' ? doctorVisits : activeTab === 'chemist' ? chemistVisits : stockistVisits;
    const q = search.trim().toLowerCase();
    return base.filter((row) => {
      const matchSearch =
        !q ||
        String(row.mrName || '').toLowerCase().includes(q) ||
        String(row.mrCode || '').toLowerCase().includes(q) ||
        String(row.partyName || '').toLowerCase().includes(q) ||
        String(row.territory || '').toLowerCase().includes(q);
      const matchStatus = statusFilter === 'All' || row.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [activeTab, doctorVisits, chemistVisits, stockistVisits, search, statusFilter]);

  const handleBulkImport = async (rows: any[]) => {
    if (activeTab === 'doctor') {
      await bulkImportDoctorVisits(rows);
    } else {
      const normalized = rows.map((r) => ({
        ...r,
        partyType: activeTab === 'stockist' ? 'STOCKIST' : 'CHEMIST',
      }));
      await bulkImportChemistVisits(normalized);
    }
    Alert.alert('Success', `Imported ${rows.length} ${activeTab} visit(s).`);
    await loadAll();
  };

  const handleExport = async () => {
    if (currentList.length === 0) {
      Alert.alert('No Data', 'No visits available to export.');
      return;
    }
    try {
      const dateStamp = new Date().toISOString().split('T')[0];
      await exportVisitsToExcel(
        activeTab,
        currentList,
        `${roleLabel.toLowerCase()}_${activeTab}_visits_${dateStamp}.xlsx`,
        true
      );
    } catch (e: any) {
      Alert.alert('Export Error', e?.message || 'Failed to export Excel.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          {showBackButton && (
            <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
            </TouchableOpacity>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>
        </View>

        {/* Action Toolbar */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
          <View style={styles.toolbar}>
            <TouchableOpacity style={styles.toolBtn} onPress={loadAll}>
              <Ionicons name="refresh-outline" size={15} color="#334155" />
              <Text style={styles.toolBtnText}>Refresh</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              onPress={() => downloadVisitTemplate(activeTab, true)}
            >
              <Ionicons name="document-text-outline" size={15} color="#059669" />
              <Text style={styles.toolBtnText}>Template</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.toolBtn} onPress={handleExport}>
              <Ionicons name="download-outline" size={15} color="#334155" />
              <Text style={styles.toolBtnText}>Export Excel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.uploadBtn} onPress={() => setIsImportOpen(true)}>
              <Ionicons name="cloud-upload-outline" size={15} color="#FFF" />
              <Text style={styles.uploadBtnText}>Upload Excel</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        {/* Tabs */}
        <View style={styles.tabs}>
          {(['doctor', 'chemist', 'stockist'] as TeamVisitTab[]).map((t) => {
            const count =
              t === 'doctor'
                ? doctorVisits.length
                : t === 'chemist'
                  ? chemistVisits.length
                  : stockistVisits.length;
            const active = activeTab === t;
            return (
              <TouchableOpacity
                key={t}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => setActiveTab(t)}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {t.charAt(0).toUpperCase() + t.slice(1)} ({count})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Search & Status Pills */}
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={16} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search MR, party name, or territory..."
            value={search}
            onChangeText={setSearch}
          />
        </View>

        <View style={styles.statusRow}>
          {['All', 'Completed', 'Scheduled', 'Missed'].map((st) => (
            <TouchableOpacity
              key={st}
              style={[styles.statusChip, statusFilter === st && styles.statusChipActive]}
              onPress={() => setStatusFilter(st)}
            >
              <Text style={[styles.statusChipText, statusFilter === st && styles.statusChipTextActive]}>
                {st}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* List */}
        {loading ? (
          <ActivityIndicator size="large" color="#4F46E5" style={{ marginTop: 40 }} />
        ) : currentList.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="folder-open-outline" size={36} color="#94A3B8" />
            <Text style={styles.emptyText}>No {activeTab} visits found.</Text>
          </View>
        ) : (
          currentList.map((row) => (
            <TouchableOpacity key={row.id} style={styles.card} onPress={() => setSelectedRow(row)}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{row.partyName}</Text>
                  <Text style={styles.cardSub}>
                    {row.mrName} {row.mrCode ? `(${row.mrCode})` : ''} • {row.territory}
                  </Text>
                </View>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{row.status}</Text>
                </View>
              </View>
              <View style={styles.cardBottom}>
                <Text style={styles.cardMeta}>Date: {row.visitDate}</Text>
                <Text style={styles.cardMeta}>Products: {row.productsDiscussed}</Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <VisitExcelImportModal
        visible={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        type={activeTab}
        includeMrColumn={true}
        onImport={handleBulkImport}
      />

      <Modal visible={!!selectedRow} transparent animationType="fade" onRequestClose={() => setSelectedRow(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selectedRow?.partyName}</Text>
              <TouchableOpacity onPress={() => setSelectedRow(null)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            {selectedRow && (
              <ScrollView style={{ maxHeight: 340 }}>
                <Text style={styles.detailRow}>MR: {selectedRow.mrName} ({selectedRow.mrCode || '-'})</Text>
                <Text style={styles.detailRow}>Territory: {selectedRow.territory}</Text>
                <Text style={styles.detailRow}>Date / Time: {selectedRow.visitDate} {selectedRow.visitTime}</Text>
                <Text style={styles.detailRow}>Status: {selectedRow.status}</Text>
                <Text style={styles.detailRow}>Products: {selectedRow.productsDiscussed}</Text>
                <Text style={styles.detailRow}>Remarks: {selectedRow.remarks}</Text>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default TeamVisitManager;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14, gap: 10 },
  backBtn: { padding: 8, backgroundColor: '#E2E8F0', borderRadius: 8 },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 12, color: '#64748B', marginTop: 2 },
  toolbar: { flexDirection: 'row', gap: 8 },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  toolBtnText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  uploadBtnText: { fontSize: 12, fontWeight: '700', color: '#FFF' },
  tabs: { flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 10, padding: 4, marginBottom: 12 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: '#FFF' },
  tabText: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  tabTextActive: { color: '#0F172A' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 13, color: '#0F172A', padding: 0 },
  statusRow: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  statusChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statusChipActive: { backgroundColor: '#4F46E5', borderColor: '#4F46E5' },
  statusChipText: { fontSize: 12, color: '#475569', fontWeight: '600' },
  statusChipTextActive: { color: '#FFF' },
  emptyBox: { alignItems: 'center', paddingVertical: 40, backgroundColor: '#FFF', borderRadius: 12 },
  emptyText: { marginTop: 10, color: '#64748B', fontSize: 13 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  cardSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  badge: { backgroundColor: '#DCFCE7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#15803D' },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  cardMeta: { fontSize: 12, color: '#475569' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: { width: '100%', maxWidth: 400, backgroundColor: '#FFF', borderRadius: 14, padding: 16 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  detailRow: { fontSize: 13, color: '#334155', marginBottom: 8 },
});
