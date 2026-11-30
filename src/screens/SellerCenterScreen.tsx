import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listingApi, orderApi, shopApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatPrice, orderStatusMeta } from '../utils/format';

type SellerTab = 'overview' | 'listings' | 'orders' | 'profile';

export default function SellerCenterScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const setScope = useAuthStore((s) => s.setScope);

  const [tab, setTab] = useState<SellerTab>('overview');
  const [shopName, setShopName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [description, setDescription] = useState('');
  const [addressDetail, setAddressDetail] = useState('');

  const myShopQuery = useQuery({
    queryKey: ['my-shop'],
    queryFn: async () => (await shopApi.getMyShop()).data,
  });

  const dashboardQuery = useQuery({
    queryKey: ['seller-dashboard-shop'],
    enabled: tab === 'overview',
    queryFn: async () => (await orderApi.getSellerDashboard('SHOP', 30)).data,
  });

  const shopListingsQuery = useQuery({
    queryKey: ['my-listings', 'SHOP', ''],
    enabled: tab === 'listings',
    queryFn: async () =>
      (await listingApi.getMyListings({ listingScope: 'SHOP', page: 0, size: 30 }, 'SHOP')).data
        ?.content ?? [],
  });

  const soldOrdersQuery = useQuery({
    queryKey: ['sold-orders', 'SHOP'],
    enabled: tab === 'orders',
    queryFn: async () => (await orderApi.getSoldOrders('SHOP')).data?.content ?? [],
  });

  const shop = myShopQuery.data;

  useEffect(() => {
    if (!shop) return;
    setShopName(shop.shopName || '');
    setContactPhone(shop.contactPhone || shop.phone || '');
    setDescription(shop.description || shop.bio || '');
    setAddressDetail(shop.addressDetail || '');
  }, [shop]);

  const updateOrderMutation = useMutation({
    mutationFn: ({ orderId, status }: { orderId: number; status: string }) =>
      orderApi.updateOrderStatus(orderId, status, 'SHOP'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sold-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['seller-dashboard-shop'] });
    },
    onError: (err) => Alert.alert('Lỗi cập nhật đơn', extractErrorMessage(err)),
  });

  const listingActionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'hide' | 'restore' | 'sold' }) =>
      action === 'hide'
        ? listingApi.hideListing(id, 'SHOP')
        : action === 'restore'
          ? listingApi.restoreListing(id, 'SHOP')
          : listingApi.markSold(id, 'SHOP'),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-listings'] }),
    onError: (err) => Alert.alert('Lỗi', extractErrorMessage(err)),
  });

  const saveShopMutation = useMutation({
    mutationFn: () => {
      if (!shop) throw new Error('Không tìm thấy cửa hàng');
      return shopApi.updateMyShop({
        shopName: shopName.trim(),
        contactPhone: contactPhone.trim(),
        description: description.trim(),
        addressDetail: addressDetail.trim(),
        provinceCode: shop.provinceCode || '79',
        districtCode: shop.districtCode || '',
        wardCode: shop.wardCode || '26734',
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-shop'] });
      Alert.alert('Đã lưu', 'Thông tin cửa hàng đã được cập nhật.');
    },
    onError: (err) => Alert.alert('Lỗi lưu cửa hàng', extractErrorMessage(err)),
  });

  const dash = dashboardQuery.data;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.topTitle}>Kênh Cửa hàng</Text>
          <Text style={styles.topSub} numberOfLines={1}>
            {shop?.shopName || 'Quản lý gian hàng'}
          </Text>
        </View>
        {user?.id && (
          <TouchableOpacity
            style={styles.storefrontPill}
            onPress={() => navigation.navigate('ShopDetail', { shopId: user.id })}
          >
            <Ionicons name="open-outline" size={14} color={colors.lavenderText} />
            <Text style={styles.storefrontPillText}>Gian hàng</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 4 Compact Seller Tabs */}
      <View style={styles.tabsRow}>
        {(
          [
            { key: 'overview', label: 'Tổng quan' },
            { key: 'listings', label: 'Sản phẩm' },
            { key: 'orders', label: 'Đơn bán' },
            { key: 'profile', label: 'Hồ sơ shop' },
          ] as const
        ).map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
              onPress={() => setTab(t.key)}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {tab === 'overview' && (
          <View style={{ gap: 12 }}>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>Doanh thu (30 ngày)</Text>
                <Text style={styles.kpiValue}>
                  {formatPrice(dash?.completed?.amount ?? 0)}
                </Text>
                <Text style={styles.kpiSub}>{dash?.completed?.count ?? 0} đơn hoàn thành</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>Đơn đang xử lý</Text>
                <Text style={styles.kpiValue}>{dash?.processing?.count ?? 0}</Text>
                <Text style={styles.kpiSub}>{formatPrice(dash?.processing?.amount ?? 0)}</Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Lối tắt nhanh</Text>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => navigation.navigate('CreateListing', { defaultScope: 'SHOP' })}
              >
                <Ionicons name="add-circle-outline" size={17} color="#fff" />
                <Text style={styles.primaryBtnText}>Đăng sản phẩm cửa hàng</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.lavenderBtn}
                onPress={async () => {
                  await setScope('SHOP');
                  navigation.navigate('ChatList');
                }}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.lavenderText} />
                <Text style={styles.lavenderBtnText}>Mở hộp thư Cửa hàng</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {tab === 'listings' && (
          <View style={{ gap: 10 }}>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => navigation.navigate('CreateListing', { defaultScope: 'SHOP' })}
            >
              <Ionicons name="add" size={16} color="#fff" />
              <Text style={styles.primaryBtnText}>Đăng sản phẩm mới</Text>
            </TouchableOpacity>
            {shopListingsQuery.isPending ? (
              <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} />
            ) : (shopListingsQuery.data ?? []).length === 0 ? (
              <Text style={styles.emptyText}>Cửa hàng chưa có sản phẩm nào.</Text>
            ) : (
              (shopListingsQuery.data ?? []).map((item) => (
                <View key={item.id} style={styles.itemCard}>
                  <TouchableOpacity
                    onPress={() => navigation.navigate('ListingDetail', { listingId: item.id })}
                  >
                    <Text style={styles.itemTitle}>{item.title}</Text>
                    <Text style={styles.itemPrice}>
                      {formatPrice(item.price)} · {item.status} · SL: {item.quantity ?? 1}
                    </Text>
                  </TouchableOpacity>
                  <View style={styles.rowActions}>
                    {item.status === 'ACTIVE' && (
                      <>
                        <TouchableOpacity
                          style={styles.outlineBtn}
                          onPress={() =>
                            listingActionMutation.mutate({ id: item.id, action: 'hide' })
                          }
                        >
                          <Text style={styles.outlineBtnText}>Ẩn</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.outlineBtn}
                          onPress={() =>
                            listingActionMutation.mutate({ id: item.id, action: 'sold' })
                          }
                        >
                          <Text style={styles.outlineBtnText}>Hết hàng</Text>
                        </TouchableOpacity>
                      </>
                    )}
                    {item.status === 'HIDDEN' && (
                      <TouchableOpacity
                        style={styles.smallPrimaryBtn}
                        onPress={() =>
                          listingActionMutation.mutate({ id: item.id, action: 'restore' })
                        }
                      >
                        <Text style={styles.smallPrimaryText}>Hiện lại</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {tab === 'orders' && (
          <View style={{ gap: 10 }}>
            {soldOrdersQuery.isPending ? (
              <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} />
            ) : (soldOrdersQuery.data ?? []).length === 0 ? (
              <Text style={styles.emptyText}>Chưa có đơn bán cửa hàng nào.</Text>
            ) : (
              (soldOrdersQuery.data ?? []).map((order) => {
                const meta = orderStatusMeta(order.status);
                return (
                  <View key={order.id} style={styles.itemCard}>
                    <View style={styles.orderHeader}>
                      <Text style={styles.orderCode}>#{order.orderCode}</Text>
                      <View style={[styles.badge, { backgroundColor: meta.bg }]}>
                        <Text style={[styles.badgeText, { color: meta.text }]}>{meta.label}</Text>
                      </View>
                    </View>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {order.listing.title}
                    </Text>
                    <Text style={styles.itemPrice}>
                      SL: {order.quantity} · {formatPrice(order.totalAmount)} ({order.paymentMethod})
                    </Text>
                    {order.status === 'PENDING' && (
                      <View style={styles.rowActions}>
                        <TouchableOpacity
                          style={styles.smallPrimaryBtn}
                          onPress={() =>
                            updateOrderMutation.mutate({ orderId: order.id, status: 'CONFIRMED' })
                          }
                        >
                          <Text style={styles.smallPrimaryText}>Xác nhận đơn</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.outlineBtn}
                          onPress={() =>
                            updateOrderMutation.mutate({ orderId: order.id, status: 'CANCELLED' })
                          }
                        >
                          <Text style={[styles.outlineBtnText, { color: colors.danger }]}>Hủy</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </View>
        )}

        {tab === 'profile' && (
          <View style={styles.card}>
            <Text style={styles.fieldLabel}>Tên cửa hàng</Text>
            <TextInput value={shopName} onChangeText={setShopName} style={styles.input} />
            <Text style={styles.fieldLabel}>Số điện thoại liên hệ</Text>
            <TextInput
              value={contactPhone}
              onChangeText={setContactPhone}
              keyboardType="phone-pad"
              style={styles.input}
            />
            <Text style={styles.fieldLabel}>Địa chỉ chi tiết</Text>
            <TextInput value={addressDetail} onChangeText={setAddressDetail} style={styles.input} />
            <Text style={styles.fieldLabel}>Giới thiệu gian hàng</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              multiline
              style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
            />
            <TouchableOpacity
              style={[styles.primaryBtn, saveShopMutation.isPending && { opacity: 0.5 }]}
              disabled={saveShopMutation.isPending}
              onPress={() => saveShopMutation.mutate()}
            >
              <Text style={styles.primaryBtnText}>
                {saveShopMutation.isPending ? 'Đang lưu...' : 'Lưu thông tin cửa hàng'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  topTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  topSub: { fontSize: 11, color: colors.muted },
  storefrontPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  storefrontPillText: { fontSize: 11, fontWeight: '700', color: colors.lavenderText },
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  tabBtn: { flex: 1, paddingVertical: 11, alignItems: 'center' },
  tabBtnActive: { borderBottomWidth: 2, borderColor: colors.lavenderText },
  tabText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  tabTextActive: { color: colors.lavenderText, fontWeight: '800' },
  scroll: { padding: 14, paddingBottom: 32 },
  kpiGrid: { flexDirection: 'row', gap: 10 },
  kpiCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 4,
  },
  kpiLabel: { fontSize: 11, fontWeight: '600', color: colors.muted },
  kpiValue: { fontSize: 17, fontWeight: '800', color: colors.ink },
  kpiSub: { fontSize: 11, color: colors.muted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  cardTitle: { fontSize: 14, fontWeight: '800', color: colors.ink },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
  },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  lavenderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    paddingVertical: 11,
  },
  lavenderBtnText: { color: colors.lavenderText, fontSize: 13, fontWeight: '700' },
  emptyText: { textAlign: 'center', color: colors.muted, paddingVertical: 30, fontSize: 13 },
  itemCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 13,
    gap: 6,
  },
  itemTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  itemPrice: { fontSize: 12, fontWeight: '700', color: colors.danger },
  orderHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderCode: { fontSize: 12, fontWeight: '800', color: colors.ink },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full },
  badgeText: { fontSize: 10, fontWeight: '700' },
  rowActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  outlineBtn: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  outlineBtnText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  smallPrimaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  smallPrimaryText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
});
