import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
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

export default function NotificationsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();

  const notifQuery = useQuery({
    queryKey: ['notifications'],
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

  const handlePress = (item: NotificationItem) => {
    if (!item.isRead) {
      markReadMutation.mutate(item.id);
    }
    const url = item.targetUrl ?? '';
    if (url.includes('/orders') || url.includes('tab=orders')) {
      navigation.navigate('Orders');
    } else if (url.includes('/chat')) {
      navigation.navigate('ChatList');
    } else if (url.includes('/listings/')) {
      const id = url.split('/listings/')[1]?.split('?')[0];
      if (id) navigation.navigate('ListingDetail', { listingId: id });
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Thông báo</Text>
        <TouchableOpacity onPress={() => markAllMutation.mutate()}>
          <Text style={styles.readAllText}>Đọc tất cả</Text>
        </TouchableOpacity>
      </View>

      {notifQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList<NotificationItem>
          data={notifQuery.data ?? []}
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
              <Text style={styles.emptyText}>Chưa có thông báo nào.</Text>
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
