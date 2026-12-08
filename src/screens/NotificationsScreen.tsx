import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationApi, type NotificationItem } from '../services/api';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { formatDateTime } from '../utils/format';

type NotificationFilter = 'ALL' | 'UNREAD' | 'ORDER' | 'MESSAGE';

// Trang Thông báo cá nhân trên Mobile có bộ lọc nhóm giống bản Web
export default function NotificationsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<NotificationFilter>('ALL');

  const notifQuery = useQuery({
    queryKey: ['notifications', 'PERSONAL'],
    queryFn: async () => (await notificationApi.getNotifications(0, 40)).data?.content ?? [],
  });

  const markReadMutation = useMutation({
    mutationFn: (id: number) => notificationApi.markAsRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-unread'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => notificationApi.markAllAsRead(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-unread'] });
    },
  });

  const items = notifQuery.data ?? [];
  const unreadCount = useMemo(() => items.filter((i) => !i.isRead).length, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'UNREAD') return !item.isRead;
      if (filter === 'ORDER') return item.type?.includes('ORDER');
      if (filter === 'MESSAGE') return item.type?.includes('MESSAGE');
      return true;
    });
  }, [items, filter]);

  const handlePress = (item: NotificationItem) => {
    if (!item.isRead) {
      markReadMutation.mutate(item.id);
    }
    const url = item.targetUrl ?? '';
    if (url.includes('/orders') || url.includes('tab=orders')) {
      navigation.navigate('Orders');
    } else if (url.includes('/community/thread/')) {
      const postId = url.split('/community/thread/')[1]?.split('?')[0];
      if (postId) navigation.navigate('CommunityThread', { postId });
    } else if (url.includes('/chat')) {
      navigation.navigate('ChatList');
    } else if (url.includes('/listings/')) {
      const id = url.split('/listings/')[1]?.split('?')[0];
      if (id) navigation.navigate('ListingDetail', { listingId: id });
    }
  };

  const filters: Array<{ key: NotificationFilter; label: string }> = [
    { key: 'ALL', label: `Tất cả (${items.length})` },
    { key: 'UNREAD', label: `Chưa đọc${unreadCount > 0 ? ` (${unreadCount})` : ''}` },
    { key: 'ORDER', label: 'Đơn hàng' },
    { key: 'MESSAGE', label: 'Tin nhắn & Cộng đồng' },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Thông báo</Text>
        {unreadCount > 0 ? (
          <TouchableOpacity onPress={() => markAllMutation.mutate()}>
            <Text style={styles.readAllText}>Đọc tất cả</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 58 }} />
        )}
      </View>

      {/* Dải lọc trạng thái & loại thông báo */}
      <View style={styles.filterWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {filters.map((f) => {
            const active = filter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setFilter(f.key)}
              >
                <Text style={[styles.filterText, active && { color: '#fff' }]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {notifQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList<NotificationItem>
          data={filteredItems}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={notifQuery.isRefetching}
              onRefresh={() => void notifQuery.refetch()}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="notifications-off-outline" size={44} color={colors.mutedLight} />
              <Text style={styles.emptyText}>
                {filter === 'UNREAD'
                  ? 'Bạn đã đọc hết tất cả thông báo.'
                  : 'Chưa có thông báo nào.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.card, !item.isRead && styles.unreadCard]}
              onPress={() => handlePress(item)}
            >
              <View style={[styles.iconBox, !item.isRead && { backgroundColor: colors.lavenderBg }]}>
                <Ionicons
                  name={
                    item.type?.includes('ORDER')
                      ? 'bag-handle-outline'
                      : item.type?.includes('MESSAGE')
                        ? 'chatbubble-outline'
                        : 'notifications-outline'
                  }
                  size={18}
                  color={!item.isRead ? colors.lavenderText : colors.muted}
                />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.titleRow}>
                  <Text style={styles.title} numberOfLines={2}>
                    {item.title}
                  </Text>
                  {!item.isRead && <View style={styles.dot} />}
                </View>
                <Text style={styles.message}>{item.message}</Text>
                <Text style={styles.time}>{formatDateTime(item.createdAt)}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  readAllText: { fontSize: 12, fontWeight: '700', color: colors.lavenderText },
  filterWrap: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  filterRow: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  filterPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10 },
  emptyText: { fontSize: 14, color: colors.muted },
  list: { padding: 14, gap: 10 },
  card: {
    flexDirection: 'row',
    gap: 12,
    padding: 13,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  unreadCard: {
    borderColor: colors.lavenderBorder,
    backgroundColor: '#faf8fe',
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flex: 1, fontSize: 13, fontWeight: '800', color: colors.ink },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
  message: { fontSize: 12, color: colors.inkSoft, lineHeight: 18 },
  time: { fontSize: 11, color: colors.mutedLight },
});
