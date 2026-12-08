import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { api } from '../services/api';
import { getAllNotifications, markAsRead } from '../services/notificationService';
import { getLocalDateStr } from '../services/attendanceService';

interface RoleNotificationsInboxProps {
  roleLabel: string;
  accentColor?: string;
  accentSoftColor?: string;
}

type DateGroup = 'Today' | 'Yesterday' | 'Earlier';
type FilterMode = 'all' | 'unread';

interface NormalizedNotification {
  id: number | string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
  dateGroup: DateGroup;
  timeLabel: string;
  raw: any;
}

const getTypeVisual = (typeRaw: string, accentColor: string, accentSoftColor: string) => {
  const t = String(typeRaw || '').toLowerCase();
  if (t.includes('target')) {
    return { icon: 'disc-outline' as const, color: '#4F46E5', bg: '#EEF2FF', label: 'Target' };
  }
  if (t.includes('attend') || t.includes('check')) {
    return { icon: 'time-outline' as const, color: '#0284C7', bg: '#E0F2FE', label: 'Attendance' };
  }
  if (t.includes('perform') || t.includes('achiev')) {
    return { icon: 'trophy-outline' as const, color: '#D97706', bg: '#FEF3C7', label: 'Performance' };
  }
  if (t.includes('order') || t.includes('stock')) {
    return { icon: 'cube-outline' as const, color: '#0D9488', bg: '#CCFBF1', label: 'Order' };
  }
  if (t.includes('alert') || t.includes('warn') || t.includes('expir')) {
    return { icon: 'alert-circle-outline' as const, color: '#DC2626', bg: '#FEE2E2', label: 'Alert' };
  }
  return { icon: 'notifications-outline' as const, color: accentColor, bg: accentSoftColor, label: 'Update' };
};

const computeDateMeta = (rawDate?: string | null): { dateGroup: DateGroup; timeLabel: string } => {
  if (!rawDate) return { dateGroup: 'Earlier', timeLabel: '' };
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) return { dateGroup: 'Earlier', timeLabel: '' };

  const todayStr = getLocalDateStr(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = getLocalDateStr(yesterday);
  const itemStr = getLocalDateStr(date);

  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  if (itemStr === todayStr) {
    return { dateGroup: 'Today', timeLabel: timeStr };
  }
  if (itemStr === yesterdayStr) {
    return { dateGroup: 'Yesterday', timeLabel: timeStr };
  }
  const shortDate = date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  return { dateGroup: 'Earlier', timeLabel: shortDate };
};

const getNotificationTargetRoute = (
  roleLabel: string,
  item: NormalizedNotification
): string | null => {
  const role = roleLabel.trim().toUpperCase();
  const haystack = `${item.type} ${item.title} ${item.message}`.toLowerCase();

  if (haystack.includes('target')) {
    if (role === 'RSM') return 'RSMTargetAllocation';
    if (role === 'ASM') return 'ASMTargetAllocation';
    if (role === 'NSM') return 'NSMTargetPlanning';
  }
  if (haystack.includes('attend') || haystack.includes('check-in') || haystack.includes('check in')) {
    if (role === 'RSM') return 'RSMAttendance';
    if (role === 'ASM') return 'ASMAttendance';
    if (role === 'NSM') return 'NSMAttendanceMonitoring';
  }
  if (haystack.includes('perform') || haystack.includes('achiev')) {
    if (role === 'RSM') return 'RSMTeamPerformance';
    if (role === 'ASM') return 'ASMTargetAchievement';
    if (role === 'NSM') return 'NSMTeamPerformance';
  }
  if (haystack.includes('visit') || haystack.includes('dcr') || haystack.includes('doctor') || haystack.includes('chemist') || haystack.includes('stockist')) {
    if (role === 'RSM') return 'RSMTeamVisits';
    if (role === 'ASM') return 'ASMDailyActivities';
    if (role === 'NSM') return 'NSMTeamVisits';
  }
  if (haystack.includes('order') || haystack.includes('sales') || haystack.includes('dist')) {
    if (role === 'RSM') return 'RSMDistributorManagement';
    if (role === 'ASM') return 'ASMDailyActivities';
    if (role === 'NSM') return 'NSMSalesOperations';
  }
  if (haystack.includes('tour') || haystack.includes('plan')) {
    if (role === 'ASM') return 'ASMTourPlanning';
  }
  return null;
};

const RoleNotificationsInbox: React.FC<RoleNotificationsInboxProps> = ({
  roleLabel,
  accentColor = '#4F46E5',
  accentSoftColor = '#EEF2FF',
}) => {
  const navigation = useNavigation<any>();
  const [notifications, setNotifications] = useState<NormalizedNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');

  const fetchNotifications = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    try {
      let rawList: any[] = [];
      try {
        const res = await getAllNotifications();
        rawList = Array.isArray(res) ? res : [];
      } catch {
        const mrId = await AsyncStorage.getItem('@mrId');
        if (mrId) {
          const mrRes = await api.get(`/notifications/mr/${mrId}`);
          rawList = Array.isArray(mrRes.data?.data) ? mrRes.data.data : [];
        }
      }

      const normalized: NormalizedNotification[] = rawList
        .map((n: any) => {
          const rawCreated = n.createdAt || n.updatedAt || n.date || '';
          const meta = computeDateMeta(rawCreated);
          return {
            id: n.id,
            title: n.title || 'System Notification',
            message: n.message || '',
            type: n.type || 'SYSTEM',
            isRead: Boolean(n.isRead ?? n.read),
            createdAt: rawCreated,
            dateGroup: meta.dateGroup,
            timeLabel: meta.timeLabel,
            raw: n,
          };
        })
        .sort((a, b) => {
          const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return tB - tA;
        });

      setNotifications(normalized);
    } catch (error) {
      console.log('Error fetching notifications:', error);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchNotifications(notifications.length === 0);
    }, [fetchNotifications])
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const visibleNotifications = useMemo(
    () => (filterMode === 'unread' ? notifications.filter((n) => !n.isRead) : notifications),
    [notifications, filterMode]
  );

  const handleTapNotification = async (item: NormalizedNotification) => {
    if (!item.isRead) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      try {
        await markAsRead(Number(item.id));
      } catch (e) {
        console.log('Failed to mark notification as read:', e);
      }
    }

    const targetRoute = getNotificationTargetRoute(roleLabel, item);
    if (targetRoute) {
      navigation.navigate(targetRoute);
    }
  };

  const handleDeleteOne = async (id: number | string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    try {
      await api.delete(`/notifications/${id}`);
    } catch (e) {
      console.log('Failed to delete notification:', e);
    }
  };

  const handleMarkAllRead = async () => {
    const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
    if (unreadIds.length === 0) {
      Alert.alert('All Caught Up', 'All notifications are already marked as read.');
      return;
    }

    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await Promise.all(unreadIds.map((id) => markAsRead(Number(id))));
    } catch {
      Alert.alert('Error', 'Some notifications could not be marked as read.');
      fetchNotifications(false);
    }
  };

  const handleClearAll = () => {
    if (notifications.length === 0) return;
    Alert.alert('Clear Inbox', 'Delete all notifications from your inbox?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete All',
        style: 'destructive',
        onPress: async () => {
          const snapshot = [...notifications];
          setNotifications([]);
          try {
            await Promise.all(snapshot.map((n) => api.delete(`/notifications/${n.id}`)));
          } catch {
            Alert.alert('Error', 'Could not delete all notifications.');
            fetchNotifications(false);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Navigation Header */}
      <View style={styles.topHeader}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.iconActionBtn}
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={20} color="#0F172A" />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <View style={styles.titleRow}>
            <Text style={styles.headerTitle}>Notifications</Text>
            {unreadCount > 0 && (
              <View style={[styles.unreadPill, { backgroundColor: accentColor }]}>
                <Text style={styles.unreadPillText}>{unreadCount}</Text>
              </View>
            )}
          </View>
          <Text style={styles.headerSubtitle}>{roleLabel} Inbox & Team Alerts</Text>
        </View>

        <TouchableOpacity
          onPress={() => {
            setIsRefreshing(true);
            fetchNotifications(false);
          }}
          style={styles.iconActionBtn}
          accessibilityLabel="Refresh notifications"
        >
          <Ionicons name="refresh" size={19} color="#334155" />
        </TouchableOpacity>
      </View>

      {/* Filter & Bulk Action Bar */}
      <View style={styles.toolbar}>
        <View style={styles.filterGroup}>
          <TouchableOpacity
            style={[
              styles.filterChip,
              filterMode === 'all' && { backgroundColor: accentColor, borderColor: accentColor },
            ]}
            onPress={() => setFilterMode('all')}
          >
            <Text style={[styles.filterChipText, filterMode === 'all' && styles.filterChipTextActive]}>
              All ({notifications.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.filterChip,
              filterMode === 'unread' && { backgroundColor: accentColor, borderColor: accentColor },
            ]}
            onPress={() => setFilterMode('unread')}
          >
            <Text style={[styles.filterChipText, filterMode === 'unread' && styles.filterChipTextActive]}>
              Unread ({unreadCount})
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.bulkActions}>
          <TouchableOpacity
            style={[styles.bulkBtn, { backgroundColor: accentSoftColor }]}
            onPress={handleMarkAllRead}
          >
            <Ionicons name="checkmark-done-outline" size={15} color={accentColor} />
            <Text style={[styles.bulkBtnText, { color: accentColor }]}>Read All</Text>
          </TouchableOpacity>

          {notifications.length > 0 && (
            <TouchableOpacity style={styles.clearBtn} onPress={handleClearAll}>
              <Ionicons name="trash-outline" size={15} color="#DC2626" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={accentColor} />
          <Text style={styles.centerStateText}>Loading notifications...</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => {
                setIsRefreshing(true);
                fetchNotifications(false);
              }}
              colors={[accentColor]}
            />
          }
        >
          {(['Today', 'Yesterday', 'Earlier'] as DateGroup[]).map((group) => {
            const groupItems = visibleNotifications.filter((n) => n.dateGroup === group);
            if (groupItems.length === 0) return null;

            return (
              <View key={group} style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionHeader}>{group}</Text>
                  <Text style={styles.sectionCount}>{groupItems.length}</Text>
                </View>

                <View style={styles.card}>
                  {groupItems.map((item, idx) => {
                    const visual = getTypeVisual(item.type, accentColor, accentSoftColor);
                    const isLast = idx === groupItems.length - 1;
                    const targetRoute = getNotificationTargetRoute(roleLabel, item);
                    return (
                      <TouchableOpacity
                        key={String(item.id)}
                        activeOpacity={0.75}
                        onPress={() => handleTapNotification(item)}
                        style={[
                          styles.notifRow,
                          !isLast && styles.notifRowBorder,
                          !item.isRead && { backgroundColor: '#F8FAFF' },
                        ]}
                      >
                        {!item.isRead && (
                          <View style={[styles.unreadBar, { backgroundColor: accentColor }]} />
                        )}

                        <View style={[styles.iconBox, { backgroundColor: visual.bg }]}>
                          <Ionicons name={visual.icon} size={20} color={visual.color} />
                        </View>

                        <View style={styles.notifBody}>
                          <View style={styles.notifTopLine}>
                            <Text
                              style={[styles.notifTitle, !item.isRead && styles.notifTitleUnread]}
                              numberOfLines={1}
                            >
                              {item.title}
                            </Text>
                            {!!item.timeLabel && (
                              <Text style={styles.notifTime}>{item.timeLabel}</Text>
                            )}
                          </View>

                          {!!item.message && (
                            <Text style={styles.notifMsg} numberOfLines={3}>
                              {item.message}
                            </Text>
                          )}

                          <View style={styles.notifFooter}>
                            <View style={[styles.typeBadge, { backgroundColor: visual.bg }]}>
                              <Text style={[styles.typeBadgeText, { color: visual.color }]}>
                                {visual.label}
                              </Text>
                            </View>

                            <View style={styles.rowActions}>
                              {targetRoute && (
                                <Ionicons name="chevron-forward" size={14} color="#94A3B8" />
                              )}
                              {!item.isRead && (
                                <View style={[styles.unreadDot, { backgroundColor: accentColor }]} />
                              )}
                              <TouchableOpacity
                                onPress={() => handleDeleteOne(item.id)}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                style={styles.deleteOneBtn}
                              >
                                <Ionicons name="close-circle-outline" size={16} color="#94A3B8" />
                              </TouchableOpacity>
                            </View>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            );
          })}

          {visibleNotifications.length === 0 && (
            <View style={styles.emptyCard}>
              <View style={[styles.emptyIconCircle, { backgroundColor: accentSoftColor }]}>
                <Ionicons name="notifications-off-outline" size={34} color={accentColor} />
              </View>
              <Text style={styles.emptyTitle}>
                {filterMode === 'unread' ? 'No unread notifications' : "You're all caught up"}
              </Text>
              <Text style={styles.emptySub}>
                {filterMode === 'unread'
                  ? 'Switch to All to view your previous notifications.'
                  : 'New alerts, target updates, and team activity will appear here.'}
              </Text>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

export default RoleNotificationsInbox;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  iconActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    flex: 1,
    marginHorizontal: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  unreadPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  unreadPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  filterGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  bulkActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bulkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  bulkBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  clearBtn: {
    width: 32,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  sectionBlock: {
    marginBottom: 18,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionCount: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    position: 'relative',
  },
  notifRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  unreadBar: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifBody: {
    flex: 1,
    marginLeft: 12,
  },
  notifTopLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  notifTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  notifTitleUnread: {
    fontWeight: '700',
    color: '#0F172A',
  },
  notifTime: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '500',
  },
  notifMsg: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 18,
    marginTop: 4,
  },
  notifFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  deleteOneBtn: {
    padding: 2,
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  centerStateText: {
    marginTop: 12,
    fontSize: 14,
    color: '#64748B',
    fontWeight: '500',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 36,
    alignItems: 'center',
    marginTop: 24,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
});
