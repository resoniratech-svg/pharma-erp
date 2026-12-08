import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import * as Location from 'expo-location';
import { checkAttendanceStatus } from '../../services/attendanceService';
import { getDistributors } from '../../services/distributorService';
import {
  createStockistVisit,
  getStockistVisitsByMr,
  bulkImportChemistVisits,
} from '../../services/chemistService';
import VisitExcelImportModal from '../../components/VisitExcelImportModal';
import ProductMultiSelectModal from '../../components/ProductMultiSelectModal';
import { exportVisitsToExcel } from '../../utils/visitExcelUtils';

const StockistVisitScreen = () => {
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();

  const [stockists, setStockists] = useState<any[]>([]);
  const [selectedStockistId, setSelectedStockistId] = useState('');
  const [stockistName, setStockistName] = useState('');
  const [stockistType, setStockistType] = useState('Wholesale Distributor');
  const [locationText, setLocationText] = useState('');
  const [mobile, setMobile] = useState('');
  const [visitType, setVisitType] = useState('Routine Visit');
  const [stockistClass, setStockistClass] = useState<'A' | 'B' | 'C'>('B');
  const [businessPotential, setBusinessPotential] = useState<'High' | 'Medium' | 'Low'>('Medium');
  const [productsDiscussed, setProductsDiscussed] = useState('');
  const [samplesGiven, setSamplesGiven] = useState('0');
  const [remarks, setRemarks] = useState('');

  const [visits, setVisits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isProductsModalOpen, setIsProductsModalOpen] = useState(false);

  const customAlert = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [distRes, visitRes] = await Promise.all([
        getDistributors().catch(() => []),
        getStockistVisitsByMr().catch(() => []),
      ]);
      setStockists(Array.isArray(distRes) ? distRes : []);
      setVisits(Array.isArray(visitRes) ? visitRes : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isFocused) return;
    checkAttendanceStatus().then((st) => {
      if (!st.isCheckedInToday) {
        customAlert('Check-In Required', 'Please check-in first before logging stockist visits.');
        navigation.navigate('Attendance');
      }
    });
    loadData();
  }, [isFocused, loadData, navigation]);

  const handleSelectStockist = (val: string) => {
    setSelectedStockistId(val);
    const found = stockists.find((s) => String(s.id) === val);
    if (found) {
      setStockistName(found.name || '');
      setLocationText(found.address || found.state || '');
      setMobile(found.mobile || '');
    }
  };

  const handleSubmit = async () => {
    if (!stockistName.trim()) {
      customAlert('Validation Error', 'Please select or enter a Stockist / Distributor name.');
      return;
    }

    try {
      setSubmitting(true);
      let lat: number | null = null;
      let lng: number | null = null;
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          lat = loc.coords.latitude;
          lng = loc.coords.longitude;
        }
      } catch {
        // GPS optional fallback
      }

      const found = stockists.find((s) => String(s.id) === selectedStockistId);
      await createStockistVisit({
        stockistId: found?.id ? Number(found.id) : undefined,
        stockistCode: found?.code,
        stockistName: stockistName.trim(),
        stockistType,
        stockistClass,
        businessPotential,
        location: locationText.trim(),
        mobile: mobile.trim(),
        visitType,
        productsDiscussed: productsDiscussed.trim(),
        samplesGiven: Number(samplesGiven || 0) || 0,
        remarks: remarks.trim(),
        status: 'Completed',
        latitude: lat,
        longitude: lng,
      });

      customAlert('Success', 'Stockist visit recorded successfully.');
      setSelectedStockistId('');
      setStockistName('');
      setLocationText('');
      setMobile('');
      setProductsDiscussed('');
      setSamplesGiven('0');
      setRemarks('');
      await loadData();
    } catch (e: any) {
      customAlert('Error', e?.response?.data?.message || e?.message || 'Failed to save stockist visit.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkImport = async (rows: any[]) => {
    const normalized = rows.map((r) => ({ ...r, partyType: 'STOCKIST' }));
    await bulkImportChemistVisits(normalized);
    customAlert('Success', `Imported ${rows.length} stockist visit(s).`);
    await loadData();
  };

  const handleExport = async () => {
    if (visits.length === 0) {
      customAlert('No Data', 'No stockist visits to export.');
      return;
    }
    const mapped = visits.map((v) => ({
      stockistName: v.stockist?.name || v.stockistName || v.chemistName || '',
      stockistType: v.stockistType || 'Wholesale Distributor',
      location: v.stockist?.address || v.location || '',
      mobile: v.stockist?.mobile || v.mobile || '',
      visitDate: v.visitDate ? String(v.visitDate).split('T')[0] : '',
      visitTime: v.visitTime || '10:00',
      visitType: v.visitType || 'Routine Visit',
      stockistClass: v.stockistClass || 'B',
      productsDiscussed: v.productsDiscussed || '',
      samplesGiven: v.samplesGiven || 0,
      businessPotential: v.businessPotential || 'Medium',
      remarks: v.remarks || '',
      status: v.status || 'Completed',
    }));
    await exportVisitsToExcel(
      'stockist',
      mapped,
      `stockist_visits_${new Date().toISOString().split('T')[0]}.xlsx`,
      false
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>🏢 Stockist Visit Entry</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={styles.excelBtn} onPress={handleExport}>
              <Ionicons name="download-outline" size={16} color="#0F172A" />
              <Text style={styles.excelBtnText}>Export</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.importBtn} onPress={() => setIsImportOpen(true)}>
              <Ionicons name="cloud-upload-outline" size={16} color="#FFF" />
              <Text style={styles.importBtnText}>Excel</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Select Registered Stockist / Distributor</Text>
          <View style={styles.pickerBox}>
            <Picker selectedValue={selectedStockistId} onValueChange={handleSelectStockist}>
              <Picker.Item label="-- Select or type below --" value="" />
              {stockists.map((s) => (
                <Picker.Item key={s.id} label={`${s.name}${s.code ? ` (${s.code})` : ''}`} value={String(s.id)} />
              ))}
            </Picker>
          </View>

          <Text style={styles.label}>Stockist Name *</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Metro Pharma Distributors"
            value={stockistName}
            onChangeText={setStockistName}
          />

          <Text style={styles.label}>Firm / Location</Text>
          <TextInput
            style={styles.input}
            placeholder="Area / Address"
            value={locationText}
            onChangeText={setLocationText}
          />

          <Text style={styles.label}>Mobile</Text>
          <TextInput
            style={styles.input}
            placeholder="10-digit mobile"
            keyboardType="phone-pad"
            maxLength={10}
            value={mobile}
            onChangeText={setMobile}
          />

          <Text style={styles.label}>Stockist Type</Text>
          <View style={styles.pickerBox}>
            <Picker selectedValue={stockistType} onValueChange={setStockistType}>
              <Picker.Item label="Wholesale Distributor" value="Wholesale Distributor" />
              <Picker.Item label="Super Stockist" value="Super Stockist" />
              <Picker.Item label="C&F Agent" value="C&F Agent" />
            </Picker>
          </View>

          <Text style={styles.label}>Visit Type</Text>
          <View style={styles.pickerBox}>
            <Picker selectedValue={visitType} onValueChange={setVisitType}>
              <Picker.Item label="Routine Visit" value="Routine Visit" />
              <Picker.Item label="Stock & Order Review" value="Stock & Order Review" />
              <Picker.Item label="Payment Collection" value="Payment Collection" />
              <Picker.Item label="Follow Up" value="Follow Up" />
            </Picker>
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Grade</Text>
              <View style={styles.pickerBox}>
                <Picker selectedValue={stockistClass} onValueChange={setStockistClass}>
                  <Picker.Item label="Class A" value="A" />
                  <Picker.Item label="Class B" value="B" />
                  <Picker.Item label="Class C" value="C" />
                </Picker>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Potential</Text>
              <View style={styles.pickerBox}>
                <Picker selectedValue={businessPotential} onValueChange={setBusinessPotential}>
                  <Picker.Item label="High" value="High" />
                  <Picker.Item label="Medium" value="Medium" />
                  <Picker.Item label="Low" value="Low" />
                </Picker>
              </View>
            </View>
          </View>

          <Text style={styles.label}>Products Discussed</Text>
          <TouchableOpacity
            style={[styles.input, { justifyContent: 'center' }]}
            onPress={() => setIsProductsModalOpen(true)}
          >
            <Text style={{ color: productsDiscussed ? '#0F172A' : '#94A3B8', fontSize: 14 }}>
              {productsDiscussed || 'Tap to select products...'}
            </Text>
          </TouchableOpacity>

          <Text style={styles.label}>Samples / Kits Given</Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={samplesGiven}
            onChangeText={(t) => setSamplesGiven(t.replace(/[^0-9]/g, ''))}
          />

          <Text style={styles.label}>Remarks</Text>
          <TextInput
            style={[styles.input, { height: 75, textAlignVertical: 'top' }]}
            multiline
            placeholder="Discussion notes..."
            value={remarks}
            onChangeText={setRemarks}
          />

          <TouchableOpacity
            style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
            onPress={handleSubmit}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Text style={styles.submitBtnText}>Save Stockist Visit</Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>Recent Stockist Visits ({visits.length})</Text>
        {loading ? (
          <ActivityIndicator size="small" color="#4F46E5" style={{ marginTop: 12 }} />
        ) : visits.length === 0 ? (
          <Text style={styles.emptyText}>No stockist visits recorded yet.</Text>
        ) : (
          visits.map((v, idx) => (
            <View key={v.id || idx} style={styles.visitCard}>
              <Text style={styles.visitName}>{v.stockist?.name || v.stockistName || 'Stockist'}</Text>
              <Text style={styles.visitMeta}>
                {v.visitDate ? String(v.visitDate).split('T')[0] : '-'} • {v.visitType || 'Routine Visit'}
              </Text>
              {v.productsDiscussed ? (
                <Text style={styles.visitMeta}>Products: {v.productsDiscussed}</Text>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>

      <VisitExcelImportModal
        visible={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        type="stockist"
        includeMrColumn={false}
        onImport={handleBulkImport}
      />

      <ProductMultiSelectModal
        visible={isProductsModalOpen}
        selectedValue={productsDiscussed}
        onClose={() => setIsProductsModalOpen(false)}
        onConfirm={setProductsDiscussed}
      />
    </KeyboardAvoidingView>
  );
};

export default StockistVisitScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  excelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  excelBtnText: { fontSize: 12, fontWeight: '600', color: '#0F172A' },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  importBtnText: { fontSize: 12, fontWeight: '700', color: '#FFF' },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginBottom: 5, marginTop: 10 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#FFF',
  },
  pickerBox: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#FFF',
  },
  submitBtn: {
    marginTop: 18,
    backgroundColor: '#4F46E5',
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: 'center',
  },
  submitBtnText: { color: '#FFF', fontWeight: '700', fontSize: 15 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A', marginBottom: 10 },
  emptyText: { color: '#64748B', fontSize: 13, textAlign: 'center', marginTop: 12 },
  visitCard: {
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  visitName: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  visitMeta: { fontSize: 12, color: '#64748B', marginTop: 3 },
});
