import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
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
import { orderApi, type OrderItemData } from '../services/api';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatDateTime, formatPrice, orderStatusMeta } from '../utils/format';

const STATUS_TABS = [
  { key: '', label: 'Tất cả' },
  { key: 'AWAITING_PAYMENT', label: 'Chờ thanh toán' },
  { key: 'PENDING', label: 'Chờ xác nhận' },
  { key: 'CONFIRMED', label: 'Đã xác nhận' },
  { key: 'SHIPPING', label: 'Đang giao' },
  { key: 'COMPLETED', label: 'Hoàn thành' },
  { key: 'CANCELLED', label: 'Đã hủy' },
];

export default function OrdersScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');

  const ordersQuery = useQuery({
    queryKey: ['orders', statusFilter],
    queryFn: async () => {
      const res = await orderApi.getBoughtOrders({
        page: 0,
        size: 30,
        status: statusFilter || undefined,
      });
      return res.data?.content ?? [];
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (orderId: number) => orderApi.cancelOrder(orderId, 'Người mua hủy đơn trên ứng dụng'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      Alert.alert('Đã hủy đơn hàng');
    },
    onError: (err) => Alert.alert('Không thể hủy đơn', extractErrorMessage(err)),
  });

  const handlePayVnPay = async (orderId: number) => {
    try {
      const res = await orderApi.createVnPayUrl(orderId);
      await Linking.openURL(res.data.paymentUrl);
    } catch (err) {
      Alert.alert('Lỗi thanh toán', extractErrorMessage(err));
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Đơn mua của tôi</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.tabsWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow}>
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key || 'all'}
                style={[styles.tabPill, active && styles.tabPillActive]}
                onPress={() => setStatusFilter(tab.key)}
              >
                <Text style={[styles.tabText, active && { color: '#fff' }]}>{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {ordersQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList<OrderItemData>
          data={ordersQuery.data ?? []}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={ordersQuery.isRefetching}
              onRefresh={() => void ordersQuery.refetch()}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="receipt-outline" size={44} color={colors.mutedLight} />
              <Text style={styles.emptyText}>Chưa có đơn hàng nào.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const meta = orderStatusMeta(item.status);
            const canPay = item.status === 'AWAITING_PAYMENT' && item.paymentMethod === 'VNPAY';
            const canCancel = item.status === 'AWAITING_PAYMENT' || item.status === 'PENDING';

            return (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.orderCode}>#{item.orderCode}</Text>
                  <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
                    <Text style={[styles.statusText, { color: meta.text }]}>{meta.label}</Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.itemRow}
                  onPress={() => navigation.navigate('ListingDetail', { listingId: item.listing.id })}
                >
                  {item.listing.primaryImageUrl ? (
                    <Image source={{ uri: item.listing.primaryImageUrl }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, styles.thumbPlaceholder]}>
                      <Ionicons name="image-outline" size={20} color={colors.mutedLight} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {item.listing.title}
                    </Text>
                    <Text style={styles.itemMeta}>
                      SL: {item.quantity} · {item.paymentMethod} ·{' '}
                      {item.shippingMethod === 'DELIVERY' ? 'Giao tận nơi' : 'Gặp trực tiếp'}
                    </Text>
                    <Text style={styles.itemDate}>{formatDateTime(item.createdAt)}</Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.cardFooter}>
                  <View>
                    <Text style={styles.totalLabel}>Tổng thanh toán</Text>
                    <Text style={styles.totalVal}>{formatPrice(item.totalAmount)}</Text>
                  </View>
                  <View style={styles.footerActions}>
                    {canCancel && (
                      <TouchableOpacity
                        style={styles.cancelBtn}
                        onPress={() =>
                          Alert.alert('Hủy đơn hàng?', `Bạn muốn hủy đơn #${item.orderCode}?`, [
                            { text: 'Không', style: 'cancel' },
                            {
                              text: 'Hủy đơn',
                              style: 'destructive',
                              onPress: () => cancelMutation.mutate(item.id),
                            },
                          ])
                        }
                      >
                        <Text style={styles.cancelBtnText}>Hủy đơn</Text>
                      </TouchableOpacity>
                    )}
                    {canPay && (
                      <TouchableOpacity
                        style={styles.payBtn}
                        onPress={() => void handlePayVnPay(item.id)}
                      >
                        <Text style={styles.payBtnText}>Thanh toán VNPay</Text>
                      </TouchableOpacity>
                    )}
                  </View>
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
  topTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  tabsWrap: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  tabsRow: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  tabPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  tabPillActive: { backgroundColor: colors.primary },
  tabText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10 },
  emptyText: { fontSize: 14, color: colors.muted },
  list: { padding: 14, gap: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderCode: { fontSize: 13, fontWeight: '800', color: colors.ink },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.full },
  statusText: { fontSize: 11, fontWeight: '700' },
  itemRow: { flexDirection: 'row', gap: 10 },
  thumb: { width: 60, height: 60, borderRadius: 10, backgroundColor: colors.surfaceMuted },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  itemMeta: { fontSize: 11, color: colors.muted, marginTop: 3 },
  itemDate: { fontSize: 11, color: colors.mutedLight, marginTop: 2 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
    paddingTop: 10,
  },
  totalLabel: { fontSize: 11, color: colors.muted },
  totalVal: { fontSize: 15, fontWeight: '800', color: colors.danger },
  footerActions: { flexDirection: 'row', gap: 8 },
  cancelBtn: {
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerBg,
    borderRadius: radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  cancelBtnText: { fontSize: 12, fontWeight: '700', color: colors.danger },
  payBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  payBtnText: { fontSize: 12, fontWeight: '700', color: '#fff' },
});
