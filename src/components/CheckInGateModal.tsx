import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface CheckInGateModalProps {
  visible: boolean;
  isCheckedOut: boolean;
  onGoToCheckIn: () => void;
  onViewAttendance: () => void;
  onLogout?: () => void;
}

const CheckInGateModal: React.FC<CheckInGateModalProps> = ({
  visible,
  isCheckedOut,
  onGoToCheckIn,
  onViewAttendance,
  onLogout,
}) => {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        // Non-dismissible until Check-In is completed, matching web MainLayout gate
      }}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="navigate" size={32} color="#163c78" />
          </View>

          <Text style={styles.title}>
            {isCheckedOut ? 'Shift Completed' : 'Check-In Required'}
          </Text>

          <Text style={styles.message}>
            {isCheckedOut
              ? 'Your work shift for today has already ended (Checked-Out). Field operations are locked until your next shift.'
              : 'Before performing any operational activities or accessing CRM features, you must record your starting attendance for the day.'}
          </Text>

          <View style={styles.actions}>
            {!isCheckedOut && (
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={onGoToCheckIn}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>Go to Check-In Now</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={onViewAttendance}
              activeOpacity={0.85}
            >
              <Text style={styles.secondaryBtnText}>View Attendance Log</Text>
            </TouchableOpacity>

            {onLogout && (
              <TouchableOpacity
                style={styles.logoutBtn}
                onPress={onLogout}
                activeOpacity={0.75}
              >
                <Ionicons name="log-out-outline" size={16} color="#DC2626" />
                <Text style={styles.logoutBtnText}>Sign Out</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

export default CheckInGateModal;

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#F1F5F9',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 12,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(22, 60, 120, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 22,
  },
  actions: {
    width: '100%',
    gap: 10,
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: '#163c78',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryBtn: {
    width: '100%',
    backgroundColor: '#F1F5F9',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: '#334155',
    fontSize: 14,
    fontWeight: '600',
  },
  logoutBtn: {
    marginTop: 4,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  logoutBtnText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '600',
  },
});
