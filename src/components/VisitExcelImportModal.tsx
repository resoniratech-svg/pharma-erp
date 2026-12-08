import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import {
  downloadVisitTemplate,
  parseVisitExcelUri,
  type VisitImportType,
} from '../utils/visitExcelUtils';

interface VisitExcelImportModalProps {
  visible: boolean;
  onClose: () => void;
  type: VisitImportType;
  includeMrColumn?: boolean;
  onImport: (rows: any[]) => Promise<void>;
}

const VisitExcelImportModal: React.FC<VisitExcelImportModalProps> = ({
  visible,
  onClose,
  type,
  includeMrColumn = false,
  onImport,
}) => {
  const [fileName, setFileName] = useState('');
  const [validRows, setValidRows] = useState<any[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);

  const reset = () => {
    setFileName('');
    setValidRows([]);
    setErrors([]);
  };

  const handleClose = () => {
    if (importing) return;
    reset();
    onClose();
  };

  const handlePickFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
          'text/csv',
        ],
        copyToCacheDirectory: true,
      });

      if (res.canceled || !res.assets || res.assets.length === 0) return;

      const asset = res.assets[0];
      setFileName(asset.name || 'selected.xlsx');
      const parsed = await parseVisitExcelUri(
        asset.uri,
        type,
        includeMrColumn,
        Platform.OS === 'web' ? (asset as any).file : undefined
      );
      setValidRows(parsed.validRows);
      setErrors(parsed.errors);
    } catch (e: any) {
      Alert.alert('Read Error', e?.message || 'Could not read the selected Excel file.');
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await downloadVisitTemplate(type, includeMrColumn);
    } catch (e: any) {
      Alert.alert('Download Error', e?.message || 'Failed to generate Excel template.');
    }
  };

  const handleConfirmImport = async () => {
    if (validRows.length === 0 || importing) return;
    try {
      setImporting(true);
      await onImport(validRows);
      reset();
      onClose();
    } catch (e: any) {
      Alert.alert('Import Failed', e?.response?.data?.message || e?.message || 'Failed to import Excel rows.');
    } finally {
      setImporting(false);
    }
  };

  const label = type === 'doctor' ? 'Doctor' : type === 'stockist' ? 'Stockist' : 'Chemist';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Bulk Import {label} Visits</Text>
              <Text style={styles.subtitle}>Upload an .xlsx, .xls, or .csv sheet</Text>
            </View>
            <TouchableOpacity onPress={handleClose} disabled={importing}>
              <Ionicons name="close" size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.templateBtn} onPress={handleDownloadTemplate}>
            <Ionicons name="document-text-outline" size={18} color="#059669" />
            <Text style={styles.templateBtnText}>Download Sample {label} Template</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.pickBtn} onPress={handlePickFile} disabled={importing}>
            <Ionicons name="cloud-upload-outline" size={24} color="#4F46E5" />
            <Text style={styles.pickBtnTitle}>{fileName ? fileName : 'Tap to Choose Excel File'}</Text>
            <Text style={styles.pickBtnSub}>Supports .xlsx, .xls, .csv</Text>
          </TouchableOpacity>

          {fileName !== '' && (
            <View style={styles.summaryBox}>
              <Text style={styles.validText}>Valid rows ready: {validRows.length}</Text>
              {errors.length > 0 && (
                <ScrollView style={{ maxHeight: 110, marginTop: 6 }}>
                  {errors.slice(0, 15).map((err, i) => (
                    <Text key={i} style={styles.errorText}>
                      • {err}
                    </Text>
                  ))}
                </ScrollView>
              )}
            </View>
          )}

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={handleClose} disabled={importing}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.importBtn, (validRows.length === 0 || importing) && { opacity: 0.5 }]}
              onPress={handleConfirmImport}
              disabled={validRows.length === 0 || importing}
            >
              {importing ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <Text style={styles.importText}>Import {validRows.length > 0 ? `(${validRows.length})` : ''}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export default VisitExcelImportModal;

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 12, color: '#64748B', marginTop: 2 },
  templateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    marginBottom: 12,
  },
  templateBtnText: { fontSize: 13, fontWeight: '600', color: '#047857' },
  pickBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#818CF8',
    backgroundColor: '#EEF2FF',
    marginBottom: 12,
  },
  pickBtnTitle: { fontSize: 14, fontWeight: '600', color: '#312E81', marginTop: 6 },
  pickBtnSub: { fontSize: 11, color: '#6366F1', marginTop: 2 },
  summaryBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  validText: { fontSize: 13, fontWeight: '600', color: '#059669' },
  errorText: { fontSize: 11, color: '#DC2626', marginTop: 2 },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  cancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  cancelText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  importBtn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: '#4F46E5',
    minWidth: 110,
    alignItems: 'center',
  },
  importText: { fontSize: 13, fontWeight: '700', color: '#FFF' },
});
