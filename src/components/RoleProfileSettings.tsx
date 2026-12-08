import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { api } from '../services/api';
import { getMe, updateProfile } from '../services/authService';
import { clearUserSessionStorage } from '../services/attendanceService';

interface RoleProfileSettingsProps {
  roleLabel: string;
  accentColor?: string;
  accentSoftColor?: string;
}

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).{8,}$/;
const EXTENDED_META_KEY = '@profile_extended_meta';

const showNotice = (title: string, message: string) => {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
};

const RoleProfileSettings: React.FC<RoleProfileSettingsProps> = ({
  roleLabel,
  accentColor = '#4F46E5',
  accentSoftColor = '#EEF2FF',
}) => {
  const navigation = useNavigation<any>();
  const [activeTab, setActiveTab] = useState<'Profile' | 'Business' | 'Password'>('Profile');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Core identity & employment fields (mirrors Web MyProfile + ProfileSettings)
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [employeeCode, setEmployeeCode] = useState('—');
  const [designation, setDesignation] = useState(roleLabel);
  const [department, setDepartment] = useState('Sales & Field Operations');
  const [headquarters, setHeadquarters] = useState('—');
  const [region, setRegion] = useState('—');
  const [joiningDate, setJoiningDate] = useState('—');
  const [statusLabel, setStatusLabel] = useState('Active');
  const [profileImage, setProfileImage] = useState<string | null>(null);

  // Extended compliance & payment fields (mirrors Web ProfileSettings)
  const [address, setAddress] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [upiId, setUpiId] = useState('');

  // Security fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const loadProfileData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    try {
      const [userRaw, metaRaw, meRes] = await Promise.all([
        AsyncStorage.getItem('@user'),
        AsyncStorage.getItem(EXTENDED_META_KEY),
        getMe().catch(() => null),
      ]);

      const storedUser = userRaw ? JSON.parse(userRaw) : {};
      const extMeta = metaRaw ? JSON.parse(metaRaw) : {};
      const me = meRes?.data || storedUser || {};
      const emp = me.employee || {};
      const mr = me.mr || {};

      setName(me.name || me.fullName || mr.name || storedUser.fullName || '');
      setEmail(me.email || mr.email || storedUser.email || '');
      setMobile(me.mobile || emp.contactNumber || mr.mobile || extMeta.mobile || '');
      setEmployeeCode(
        emp.employeeCode || me.employeeCode || mr.employeeCode || extMeta.empId || '—'
      );
      setDesignation(emp.designation || me.role || roleLabel);
      setDepartment(emp.department || me.department || 'Sales & Field Operations');
      setHeadquarters(emp.headquarters || mr.headquarters || '—');
      setRegion(
        (Array.isArray(emp.states) && emp.states.length > 0 ? emp.states.join(', ') : '') ||
          emp.zone ||
          mr.territory ||
          emp.headquarters ||
          '—'
      );
      const rawJoin = emp.joiningDate || me.createdAt;
      if (rawJoin) {
        const d = new Date(rawJoin);
        setJoiningDate(
          Number.isNaN(d.getTime())
            ? String(rawJoin)
            : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
        );
      }
      setStatusLabel(me.isActive === false ? 'Inactive' : 'Active');
      setProfileImage(me.profileImage || storedUser.profileImage || null);

      setAddress(me.address || emp.address || mr.address || extMeta.address || '');
      setGstNumber(me.gstNumber || extMeta.gstNumber || '');
      setLicenseNumber(me.licenseNumber || extMeta.licenseNumber || '');
      setUpiId(me.upiId || extMeta.upiId || '');
    } catch (error) {
      console.log('Error loading profile settings:', error);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [roleLabel]);

  useFocusEffect(
    useCallback(() => {
      loadProfileData(true);
    }, [loadProfileData])
  );

  const handlePickPhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showNotice('Permission Needed', 'Please allow photo library access to update your avatar.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
        base64: true,
      });
      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        if (asset.base64) {
          setProfileImage(`data:image/jpeg;base64,${asset.base64}`);
        } else if (asset.uri) {
          setProfileImage(asset.uri);
        }
      }
    } catch (e) {
      console.log('Photo picker error:', e);
    }
  };

  const handleSaveProfile = async () => {
    if (!name.trim()) {
      showNotice('Validation', 'Full Name is required.');
      return;
    }
    if (mobile && !/^\+?[0-9\s\-]{10,15}$/.test(mobile.trim())) {
      showNotice('Validation', 'Please enter a valid mobile number (10-15 digits).');
      return;
    }

    setIsSaving(true);
    try {
      const res = await updateProfile({
        name: name.trim(),
        email: email.trim(),
        mobile: mobile.trim(),
        address: address.trim(),
        profileImage,
        gstNumber: gstNumber.trim(),
        licenseNumber: licenseNumber.trim(),
        upiId: upiId.trim(),
      });

      const userRaw = await AsyncStorage.getItem('@user');
      const prevUser = userRaw ? JSON.parse(userRaw) : {};
      const updatedUser = {
        ...prevUser,
        name: res?.data?.name || name.trim(),
        fullName: res?.data?.name || name.trim(),
        email: res?.data?.email || email.trim(),
        mobile: res?.data?.mobile || mobile.trim(),
        profileImage: res?.data?.profileImage || profileImage,
        address: address.trim(),
        gstNumber: gstNumber.trim(),
        licenseNumber: licenseNumber.trim(),
        upiId: upiId.trim(),
      };

      await AsyncStorage.setItem('@user', JSON.stringify(updatedUser));
      await AsyncStorage.setItem('@user_name', updatedUser.fullName);
      await AsyncStorage.setItem(
        EXTENDED_META_KEY,
        JSON.stringify({
          mobile: mobile.trim(),
          address: address.trim(),
          gstNumber: gstNumber.trim(),
          licenseNumber: licenseNumber.trim(),
          upiId: upiId.trim(),
          empId: employeeCode,
        })
      );

      showNotice('Profile Saved', 'Your profile and business details have been updated.');
    } catch (error: any) {
      showNotice(
        'Update Failed',
        error?.response?.data?.message || 'Could not save profile changes.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      showNotice('Input Required', 'Please fill in all password fields.');
      return;
    }
    if (!PASSWORD_REGEX.test(newPassword)) {
      showNotice(
        'Weak Password',
        'Password must be at least 8 characters with uppercase, lowercase, number, and special character (@$!%*?&).'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      showNotice('Password Mismatch', 'New Password and Confirm Password do not match.');
      return;
    }

    setIsSaving(true);
    try {
      const token = await AsyncStorage.getItem('@token');
      const response = await api.put(
        '/auth/change-password',
        { currentPassword, newPassword },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data?.success) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        showNotice('Success', 'Your password has been updated.');
      } else {
        showNotice('Error', response.data?.message || 'Failed to update password.');
      }
    } catch (error: any) {
      showNotice('Error', error?.response?.data?.message || 'Failed to connect to the server.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogoutConfirm = () => {
    const performLogout = async () => {
      await clearUserSessionStorage();
      const rootNav = navigation.getParent() || navigation;
      rootNav.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    };

    if (Platform.OS === 'web') {
      if (window.confirm('Are you sure you want to log out?')) performLogout();
    } else {
      Alert.alert('Logout Confirmation', 'Are you sure you want to log out?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Logout', style: 'destructive', onPress: performLogout },
      ]);
    }
  };

  const initials = (name || roleLabel)
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Bar */}
      <View style={styles.topHeader}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>Profile & Settings</Text>
          <Text style={styles.headerSub}>{roleLabel} Account & Compliance</Text>
        </View>
        <TouchableOpacity onPress={handleLogoutConfirm} style={styles.logoutIconBtn}>
          <Ionicons name="log-out-outline" size={20} color="#DC2626" />
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={accentColor} />
          <Text style={styles.loadingText}>Loading profile details...</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => {
                setIsRefreshing(true);
                loadProfileData(false);
              }}
              colors={[accentColor]}
            />
          }
        >
          {/* Identity Summary Hero Card (mirrors Web MyProfile left column) */}
          <View style={styles.heroCard}>
            <TouchableOpacity onPress={handlePickPhoto} style={styles.avatarWrap}>
              {profileImage ? (
                <Image source={{ uri: profileImage }} style={styles.avatarImage} />
              ) : (
                <View style={[styles.avatarFallback, { backgroundColor: accentSoftColor }]}>
                  <Text style={[styles.avatarInitials, { color: accentColor }]}>{initials}</Text>
                </View>
              )}
              <View style={[styles.cameraBadge, { backgroundColor: accentColor }]}>
                <Ionicons name="camera" size={12} color="#FFFFFF" />
              </View>
            </TouchableOpacity>

            <Text style={styles.heroName}>{name || `${roleLabel} User`}</Text>
            <Text style={[styles.heroRole, { color: accentColor }]}>{designation}</Text>
            <Text style={styles.heroEmail}>{email}</Text>

            <View style={styles.badgeRow}>
              <View style={styles.statusBadge}>
                <Ionicons name="checkmark-circle" size={13} color="#059669" />
                <Text style={styles.statusText}>{statusLabel}</Text>
              </View>
              <View style={styles.codeBadge}>
                <Text style={styles.codeText}>{employeeCode}</Text>
              </View>
            </View>

            {/* Quick Summary Grid */}
            <View style={styles.metaGrid}>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>Department</Text>
                <Text style={styles.metaValue} numberOfLines={1}>
                  {department}
                </Text>
              </View>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>Headquarters</Text>
                <Text style={styles.metaValue} numberOfLines={1}>
                  {headquarters}
                </Text>
              </View>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>Region / Territory</Text>
                <Text style={styles.metaValue} numberOfLines={1}>
                  {region}
                </Text>
              </View>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>Joined On</Text>
                <Text style={styles.metaValue} numberOfLines={1}>
                  {joiningDate}
                </Text>
              </View>
            </View>
          </View>

          {/* Tabs */}
          <View style={styles.tabRow}>
            {(['Profile', 'Business', 'Password'] as const).map((tab) => {
              const active = activeTab === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  style={[styles.tabBtn, active && { backgroundColor: accentColor }]}
                  onPress={() => setActiveTab(tab)}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {tab === 'Profile'
                      ? 'Personal Info'
                      : tab === 'Business'
                      ? 'Business & Tax'
                      : 'Security'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {activeTab === 'Profile' && (
            <View style={styles.formCard}>
              <Text style={styles.sectionTitle}>Personal & Contact Information</Text>

              <Text style={styles.label}>Employee Code</Text>
              <TextInput
                style={[styles.input, styles.disabledInput]}
                value={employeeCode}
                editable={false}
              />

              <Text style={styles.label}>Full Name</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Enter full name"
              />

              <Text style={styles.label}>Email Address</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="Enter email"
              />

              <Text style={styles.label}>Mobile Number</Text>
              <TextInput
                style={styles.input}
                value={mobile}
                onChangeText={setMobile}
                keyboardType="phone-pad"
                placeholder="+91 9876543210"
              />

              <Text style={styles.label}>Designation</Text>
              <TextInput
                style={[styles.input, styles.disabledInput]}
                value={designation}
                editable={false}
              />

              <Text style={styles.label}>Assigned Territory / Region</Text>
              <TextInput
                style={[styles.input, styles.disabledInput]}
                value={region}
                editable={false}
              />

              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: accentColor }]}
                onPress={handleSaveProfile}
                disabled={isSaving}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Save Profile Changes</Text>
                )}
              </TouchableOpacity>
            </View>
          )}

          {activeTab === 'Business' && (
            <View style={styles.formCard}>
              <Text style={styles.sectionTitle}>Address, Compliance & Payment Info</Text>

              <Text style={styles.label}>Office / Correspondence Address</Text>
              <TextInput
                style={[styles.input, { minHeight: 74, textAlignVertical: 'top' }]}
                value={address}
                onChangeText={setAddress}
                multiline
                placeholder="Enter full address"
              />

              <Text style={styles.label}>GSTIN Number</Text>
              <TextInput
                style={styles.input}
                value={gstNumber}
                onChangeText={setGstNumber}
                autoCapitalize="characters"
                placeholder="e.g. 27ABCDE1234F1Z5"
              />

              <Text style={styles.label}>Drug License Number</Text>
              <TextInput
                style={styles.input}
                value={licenseNumber}
                onChangeText={setLicenseNumber}
                autoCapitalize="characters"
                placeholder="e.g. DL-MH-123456"
              />

              <Text style={styles.label}>UPI ID</Text>
              <TextInput
                style={styles.input}
                value={upiId}
                onChangeText={setUpiId}
                autoCapitalize="none"
                placeholder="e.g. name@upi"
              />

              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: accentColor }]}
                onPress={handleSaveProfile}
                disabled={isSaving}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Save Business Details</Text>
                )}
              </TouchableOpacity>
            </View>
          )}

          {activeTab === 'Password' && (
            <View style={styles.formCard}>
              <Text style={styles.sectionTitle}>Change Security Password</Text>

              <Text style={styles.label}>Current Password</Text>
              <TextInput
                style={styles.input}
                value={currentPassword}
                onChangeText={setCurrentPassword}
                secureTextEntry
                placeholder="Enter current password"
              />

              <Text style={styles.label}>New Password</Text>
              <TextInput
                style={styles.input}
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
                placeholder="Min 8 chars, upper, lower, digit, symbol"
              />

              <Text style={styles.label}>Confirm New Password</Text>
              <TextInput
                style={styles.input}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                placeholder="Re-enter new password"
              />

              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: '#0F172A' }]}
                onPress={handleChangePassword}
                disabled={isSaving}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Update Password</Text>
                )}
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity style={styles.logoutFullBtn} onPress={handleLogoutConfirm}>
            <Ionicons name="log-out-outline" size={18} color="#DC2626" />
            <Text style={styles.logoutFullText}>Logout from {roleLabel} Portal</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

export default RoleProfileSettings;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoutIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  headerSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  loadingText: { marginTop: 12, fontSize: 14, color: '#64748B' },
  scrollContent: { padding: 16, paddingBottom: 36 },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    alignItems: 'center',
    marginBottom: 14,
  },
  avatarWrap: { position: 'relative', marginBottom: 12 },
  avatarImage: { width: 84, height: 84, borderRadius: 42 },
  avatarFallback: {
    width: 84,
    height: 84,
    borderRadius: 42,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitials: { fontSize: 26, fontWeight: '800' },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroName: { fontSize: 19, fontWeight: '800', color: '#0F172A' },
  heroRole: { fontSize: 13, fontWeight: '700', marginTop: 2 },
  heroEmail: { fontSize: 12, color: '#64748B', marginTop: 3 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: { fontSize: 11, fontWeight: '700', color: '#059669' },
  codeBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  codeText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  metaGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  metaCell: {
    width: '48%',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
  },
  metaLabel: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  metaValue: { fontSize: 13, color: '#0F172A', fontWeight: '700', marginTop: 3 },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    padding: 4,
    marginBottom: 14,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  tabText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  tabTextActive: { color: '#FFFFFF' },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 16,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A', marginBottom: 10 },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 10, marginBottom: 5 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
  },
  disabledInput: { backgroundColor: '#F8FAFC', color: '#64748B' },
  saveBtn: {
    marginTop: 18,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  logoutFullBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingVertical: 13,
  },
  logoutFullText: { color: '#DC2626', fontSize: 14, fontWeight: '700' },
});
