import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getProducts } from '../services/productService';

interface ProductMultiSelectModalProps {
  visible: boolean;
  selectedValue: string;
  onClose: () => void;
  onConfirm: (commaSeparatedNames: string) => void;
}

const ProductMultiSelectModal: React.FC<ProductMultiSelectModalProps> = ({
  visible,
  selectedValue,
  onClose,
  onConfirm,
}) => {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedNames, setSelectedNames] = useState<string[]>([]);

  useEffect(() => {
    if (!visible) return;
    const initial = selectedValue
      ? selectedValue
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    setSelectedNames(initial);

    if (products.length === 0) {
      setLoading(true);
      getProducts()
        .then((res) => setProducts(Array.isArray(res) ? res : []))
        .catch(() => setProducts([]))
        .finally(() => setLoading(false));
    }
  }, [visible, selectedValue]);

  const toggleProduct = (name: string) => {
    setSelectedNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const filtered = products.filter((p) =>
    String(p.name || p.productName || '')
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>Select Products Discussed</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={16} color="#94A3B8" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search products..."
              value={search}
              onChangeText={setSearch}
            />
          </View>

          {loading ? (
            <ActivityIndicator size="small" color="#4F46E5" style={{ marginVertical: 24 }} />
          ) : (
            <ScrollView style={{ maxHeight: 280 }}>
              {filtered.map((p: any, idx: number) => {
                const name = p.name || p.productName || `Product ${idx + 1}`;
                const checked = selectedNames.includes(name);
                return (
                  <TouchableOpacity
                    key={p.id || idx}
                    style={[styles.row, checked && styles.rowActive]}
                    onPress={() => toggleProduct(name)}
                  >
                    <Ionicons
                      name={checked ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={checked ? '#4F46E5' : '#94A3B8'}
                    />
                    <Text style={styles.rowText}>{name}</Text>
                  </TouchableOpacity>
                );
              })}
              {filtered.length === 0 && (
                <Text style={styles.emptyText}>No products found.</Text>
              )}
            </ScrollView>
          )}

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.doneBtn}
              onPress={() => {
                onConfirm(selectedNames.join(', '));
                onClose();
              }}
            >
              <Text style={styles.doneText}>Done ({selectedNames.length})</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export default ProductMultiSelectModal;

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 13, color: '#0F172A', padding: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 8,
    gap: 10,
  },
  rowActive: { backgroundColor: '#EEF2FF' },
  rowText: { fontSize: 13, color: '#1E293B', flex: 1 },
  emptyText: { textAlign: 'center', color: '#94A3B8', paddingVertical: 20, fontSize: 13 },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 12 },
  cancelBtn: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 8, backgroundColor: '#F1F5F9' },
  cancelText: { fontSize: 13, color: '#475569', fontWeight: '600' },
  doneBtn: { paddingVertical: 9, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#4F46E5' },
  doneText: { fontSize: 13, color: '#FFF', fontWeight: '700' },
});
