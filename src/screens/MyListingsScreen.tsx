import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listingApi, type ListingSummary } from '../services/api';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatPrice } from '../utils/format';

const STATUS_FILTERS = [
  { key: '', label: 'Tất cả' },
  { key: 'ACTIVE', label: 'Đang bán' },
  { key: 'MODERATION', label: 'Chờ duyệt' },
  { key: 'HIDDEN', label: 'Đã ẩn' },
  { key: 'SOLD', label: 'Đã bán' },
];

export default function MyListingsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'MyListings'>>();
  const queryClient = useQueryClient();
  const scope = route.params?.scope ?? 'PERSONAL';
  const [status, setStatus] = useState('');

  const listingsQuery = useQuery({
    queryKey: ['my-listings', scope, status],
    queryFn: async () => {
      const res = await listingApi.getMyListings(
        { listingScope: scope, page: 0, size: 30, ...(status ? { status } : {}) },
        scope,
      );
      return res.data?.content ?? [];
    },
  });

  const actionMutation = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'hide' | 'restore' | 'sold' }) => {
      if (action === 'hide') await listingApi.hideListing(id, scope);
      else if (action === 'restore') await listingApi.restoreListing(id, scope);
      else await listingApi.markSold(id, scope);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-listings'] });
      void queryClient.invalidateQueries({ queryKey: ['listings'] });
    },
    onError: (err) => Alert.alert('Lỗi', extractErrorMessage(err)),
  });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>
          {scope === 'SHOP' ? 'Sản phẩm cửa hàng' : 'Tin đăng cá nhân'}
        </Text>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => navigation.navigate('CreateListing', { defaultScope: scope })}
        >
          <Ionicons name="add" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      <View style={styles.tabsRow}>
        {STATUS_FILTERS.map((f) => {
          const active = status === f.key;
          return (
            <TouchableOpacity
              key={f.key || 'all'}
              style={[styles.tabPill, active && styles.tabPillActive]}
              onPress={() => setStatus(f.key)}
            >
              <Text style={[styles.tabText, active && { color: '#fff' }]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {listingsQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList<ListingSummary>
          data={listingsQuery.data ?? []}
          keyExtractor={(i) => i.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={listingsQuery.isRefetching}
              onRefresh={() => void listingsQuery.refetch()}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="cube-outline" size={44} color={colors.mutedLight} />
              <Text style={styles.emptyText}>Chưa có tin đăng nào.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const img = item.primaryImageUrl || item.images?.[0]?.url;
            return (
              <View style={styles.card}>
                <TouchableOpacity
                  style={styles.row}
                  onPress={() => navigation.navigate('ListingDetail', { listingId: item.id })}
                >
                  {img ? (
                    <Image source={{ uri: img }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, styles.imgFallback]}>
                      <Ionicons name="image-outline" size={20} color={colors.mutedLight} />
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.title} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.price}>{formatPrice(item.price)}</Text>
                    <Text style={styles.meta}>
                      Trạng thái: {item.status} · SL: {item.quantity ?? 1}
                    </Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.actions}>
                  {item.status === 'ACTIVE' && (
                    <>
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => actionMutation.mutate({ id: item.id, action: 'hide' })}
                      >
                        <Text style={styles.actionText}>Ẩn tin</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => actionMutation.mutate({ id: item.id, action: 'sold' })}
                      >
                        <Text style={styles.actionText}>Đã bán</Text>
                      </TouchableOpacity>
                    </>
                  )}
                  {item.status === 'HIDDEN' && (
                    <TouchableOpacity
                      style={styles.actionPrimary}
                      onPress={() => actionMutation.mutate({ id: item.id, action: 'restore' })}
                    >
                      <Text style={styles.actionPrimaryText}>Hiện lại</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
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
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  tabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  tabPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  tabPillActive: { backgroundColor: colors.primary },
  tabText: { fontSize: 11, fontWeight: '700', color: colors.inkSoft },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10 },
  emptyText: { fontSize: 14, color: colors.muted },
  list: { padding: 14, gap: 10 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 10,
  },
  row: { flexDirection: 'row', gap: 10 },
  thumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 13, fontWeight: '700', color: colors.ink },
  price: { fontSize: 14, fontWeight: '800', color: colors.danger },
  meta: { fontSize: 11, color: colors.muted },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  actionBtn: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  actionPrimary: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  actionPrimaryText: { fontSize: 12, fontWeight: '700', color: '#fff' },
});
