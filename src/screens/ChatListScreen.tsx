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
import { useQuery } from '@tanstack/react-query';
import { chatApi, type ChatConversationDto } from '../services/api';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { formatDateTime } from '../utils/format';

// Danh sách hội thoại tin nhắn cá nhân (Mobile chỉ hỗ trợ vai trò người dùng cá nhân)
export default function ChatListScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const convQuery = useQuery({
    queryKey: ['chat-conversations', 'PERSONAL'],
    refetchInterval: 8000,
    queryFn: async () => (await chatApi.getConversations()).data?.content ?? [],
  });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Tin nhắn</Text>
        <View style={{ width: 36 }} />
      </View>

      {convQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList<ChatConversationDto>
          data={convQuery.data ?? []}
          keyExtractor={(c) => c.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={convQuery.isRefetching}
              onRefresh={() => void convQuery.refetch()}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="chatbubble-ellipses-outline" size={44} color={colors.mutedLight} />
              <Text style={styles.emptyText}>
                Chưa có cuộc trò chuyện nào trong hộp thư của bạn.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const partnerIsShop = item.partner?.role === 'SHOP';
            return (
              <TouchableOpacity
                style={styles.convRow}
                onPress={() =>
                  navigation.navigate('ChatRoom', {
                    conversationId: item.id,
                    partnerName: item.partner?.fullName,
                  })
                }
              >
                <View
                  style={[
                    styles.avatar,
                    partnerIsShop && { backgroundColor: colors.lavenderBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.avatarText,
                      partnerIsShop && { color: colors.lavenderText },
                    ]}
                  >
                    {(item.partner?.fullName || 'U').charAt(0).toUpperCase()}
                  </Text>
                </View>

                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.partnerName} numberOfLines={1}>
                      {item.partner?.fullName || 'Người dùng'}
                    </Text>
                    {partnerIsShop && (
                      <View style={styles.shopPill}>
                        <Text style={styles.shopPillText}>Cửa hàng</Text>
                      </View>
                    )}
                    <Text style={styles.timeText}>{formatDateTime(item.lastMessageAt)}</Text>
                  </View>

                  {item.listing?.title ? (
                    <Text style={styles.listingRef} numberOfLines={1}>
                      SP: {item.listing.title}
                    </Text>
                  ) : null}

                  <View style={styles.previewRow}>
                    <Text style={styles.previewText} numberOfLines={1}>
                      {item.lastMessage?.preview || 'Bắt đầu trao đổi...'}
                    </Text>
                    {item.unreadCount > 0 && (
                      <View style={styles.unreadPill}>
                        <Text style={styles.unreadPillText}>{item.unreadCount}</Text>
                      </View>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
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
  scopeTabs: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  scopeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  scopeTabActive: { backgroundColor: colors.primary },
  scopeTabShopActive: {
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
  },
  scopeTabText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  tabBadge: {
    backgroundColor: colors.danger,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  tabBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10 },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  list: { padding: 12, gap: 8 },
  convRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '800', color: '#fff' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  partnerName: { fontSize: 14, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  shopPill: {
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  shopPillText: { fontSize: 10, fontWeight: '700', color: colors.lavenderText },
  timeText: { marginLeft: 'auto', fontSize: 10, color: colors.mutedLight },
  listingRef: { fontSize: 11, fontWeight: '600', color: colors.cyan },
  previewRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  previewText: { flex: 1, fontSize: 12, color: colors.muted },
  unreadPill: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  unreadPillText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
