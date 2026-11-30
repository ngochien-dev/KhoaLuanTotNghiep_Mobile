import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  RefreshControl,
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
import { addressApi, authApi, cartApi, orderApi, type CartItemDto } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatPrice } from '../utils/format';

type CartNav = NativeStackNavigationProp<RootStackParamList>;

function makeIdempotencyKey() {
  return `mob-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function CartScreen() {
  const navigation = useNavigation<CartNav>();
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [shippingMethod, setShippingMethod] = useState<'DELIVERY' | 'IN_PERSON'>('DELIVERY');
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'VNPAY'>('COD');
  const [buyerNote, setBuyerNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey);

  const cartQuery = useQuery({
    queryKey: ['cart', user?.id ?? 'guest'],
    enabled: isAuthenticated,
    queryFn: async () => (await cartApi.getCart()).data,
  });

  const addressesQuery = useQuery({
    queryKey: ['addresses', user?.id ?? 'guest'],
    enabled: isAuthenticated,
    queryFn: async () => (await addressApi.list()).data ?? [],
  });

  const profileQuery = useQuery({
    queryKey: ['my-profile', user?.id ?? 'guest'],
    enabled: isAuthenticated,
    queryFn: async () => (await authApi.getProfile()).data,
  });

  const cart = cartQuery.data;
  const addresses = addressesQuery.data ?? [];
  const defaultAddress = addresses.find((a) => a.defaultAddress) ?? addresses[0];
  const selectedAddress = addresses.find((a) => a.id === selectedAddressId) ?? defaultAddress;
  const phoneMissing = Boolean(isAuthenticated && !profileQuery.isPending && !profileQuery.data?.phone?.trim());

  const allItems = useMemo(() => (cart?.groups ?? []).flatMap((g) => g.items), [cart?.groups]);
  const availableItems = useMemo(() => allItems.filter((i) => i.available), [allItems]);

  useEffect(() => {
    if (!cart) return;
    const valid = new Set(availableItems.map((i) => i.id));
    if (!initialized) {
      setSelectedIds(availableItems.map((i) => i.id));
      setInitialized(true);
      return;
    }
    setSelectedIds((prev) => prev.filter((id) => valid.has(id)));
  }, [availableItems, cart, initialized]);

  const selectedObjects = useMemo(() => {
    const set = new Set(selectedIds);
    return availableItems.filter((i) => set.has(i.id));
  }, [availableItems, selectedIds]);

  const subtotal = useMemo(
    () => selectedObjects.reduce((sum, i) => sum + Number(i.subtotal || 0), 0),
    [selectedObjects],
  );

  const delivery = shippingMethod === 'DELIVERY';

  const quoteQuery = useQuery({
    queryKey: ['cart-quote', [...selectedIds].sort().join(','), shippingMethod, selectedAddress?.id ?? 'none'],
    enabled:
      isAuthenticated &&
      delivery &&
      selectedIds.length > 0 &&
      !phoneMissing &&
      Boolean(selectedAddress?.id),
    retry: false,
    queryFn: async () =>
      (
        await cartApi.quoteShipping({
          cartItemIds: selectedIds,
          addressId: selectedAddress?.id,
          shippingMethod,
        })
      ).data,
  });

  const shippingFee = delivery ? Number(quoteQuery.data?.totalShippingFee ?? 0) : 0;
  const grandTotal = subtotal + shippingFee;

  const updateQtyMutation = useMutation({
    mutationFn: ({ itemId, qty }: { itemId: string; qty: number }) =>
      cartApi.updateQuantity(itemId, qty),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] });
    },
    onError: (err) => Alert.alert('Lỗi', extractErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: (itemId: string) => cartApi.removeItem(itemId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] });
    },
  });

  const removeUnavailMutation = useMutation({
    mutationFn: () => cartApi.removeUnavailable(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] });
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: () =>
      cartApi.checkout(
        {
          cartItemIds: selectedIds,
          addressId: delivery ? selectedAddress?.id : undefined,
          shippingMethod,
          paymentMethod,
          buyerNote: buyerNote.trim() || undefined,
        },
        idempotencyKey,
      ),
  });

  const toggleItem = (item: CartItemDto) => {
    if (!item.available) return;
    setSelectedIds((prev) =>
      prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id],
    );
  };

  const handleCheckout = async () => {
    if (selectedIds.length === 0) {
      Alert.alert('Chưa chọn sản phẩm', 'Vui lòng chọn ít nhất một sản phẩm trong giỏ.');
      return;
    }
    if (phoneMissing) {
      Alert.alert(
        'Thiếu số điện thoại',
        'Vui lòng cập nhật số điện thoại trong mục Tài khoản trước khi đặt hàng.',
        [
          { text: 'Đóng', style: 'cancel' },
          { text: 'Mở Tài khoản', onPress: () => navigation.navigate('MainTabs', { screen: 'AccountTab' }) },
        ],
      );
      return;
    }
    if (delivery && !selectedAddress?.id) {
      Alert.alert('Thiếu địa chỉ giao hàng', 'Hãy thêm địa chỉ nhận hàng trước khi đặt mua.', [
        { text: 'Đóng', style: 'cancel' },
        { text: 'Thêm địa chỉ', onPress: () => navigation.navigate('Addresses') },
      ]);
      return;
    }

    try {
      const res = await checkoutMutation.mutateAsync();
      const result = res.data;
      setIdempotencyKey(makeIdempotencyKey());
      setSelectedIds([]);
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });

      if (paymentMethod === 'VNPAY' && result.orders.length === 1) {
        try {
          const payRes = await orderApi.createVnPayUrl(result.orders[0].id);
          await Linking.openURL(payRes.data.paymentUrl);
        } catch {
          Alert.alert('Đã tạo đơn', 'Bạn có thể thanh toán VNPay tại mục Đơn mua.');
        }
        navigation.navigate('Orders');
        return;
      }

      Alert.alert(
        'Đặt hàng thành công!',
        paymentMethod === 'VNPAY' && result.orders.length > 1
          ? `Đã tạo ${result.orderCount} đơn hàng. Vui lòng thanh toán VNPay cho từng đơn tại mục Đơn mua.`
          : `Đã tạo thành công ${result.orderCount} đơn hàng với tổng ${formatPrice(result.grandTotal)}.`,
        [{ text: 'Xem Đơn mua', onPress: () => navigation.navigate('Orders') }],
      );
    } catch (err) {
      Alert.alert('Đặt hàng thất bại', extractErrorMessage(err));
    }
  };

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.centerSafe}>
        <Ionicons name="cart-outline" size={50} color={colors.mutedLight} />
        <Text style={styles.emptyTitle}>Đăng nhập để xem Giỏ hàng</Text>
        <Text style={styles.emptyDesc}>
          Giỏ hàng của bạn được đồng bộ trực tiếp giữa bản Web và App Mobile.
        </Text>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => navigation.navigate('Auth', { initialMode: 'login' })}
        >
          <Text style={styles.primaryBtnText}>Đăng nhập ngay</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {navigation.canGoBack() && (
            <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
              <Ionicons name="arrow-back" size={20} color={colors.ink} />
            </TouchableOpacity>
          )}
          <Text style={styles.headerTitle}>
            Giỏ hàng {cart?.totalQuantity ? `(${cart.totalQuantity})` : ''}
          </Text>
        </View>
        {(cart?.unavailableItems ?? 0) > 0 && (
          <TouchableOpacity onPress={() => removeUnavailMutation.mutate()}>
            <Text style={styles.cleanLink}>Dọn món hết hàng</Text>
          </TouchableOpacity>
        )}
      </View>

      {cartQuery.isPending ? (
        <View style={styles.centerSafe}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : allItems.length === 0 ? (
        <View style={styles.centerSafe}>
          <Ionicons name="cart-outline" size={50} color={colors.mutedLight} />
          <Text style={styles.emptyTitle}>Giỏ hàng đang trống</Text>
          <Text style={styles.emptyDesc}>
            Thêm linh kiện từ sàn hoặc chọn cả bộ PC từ Trợ lý AI / Tự Build PC.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => navigation.navigate('MainTabs', { screen: 'HomeTab' })}
          >
            <Text style={styles.primaryBtnText}>Khám phá sản phẩm</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={cartQuery.isRefetching}
              onRefresh={() => {
                void cartQuery.refetch();
                void addressesQuery.refetch();
              }}
            />
          }
        >
          {/* Seller Groups */}
          {(cart?.groups ?? []).map((group) => {
            const isShop = group.listingScope === 'SHOP';
            return (
              <View key={group.groupKey} style={styles.groupCard}>
                <View style={styles.groupHeader}>
                  <View style={[styles.scopeTag, isShop && { backgroundColor: colors.lavenderBg }]}>
                    <Ionicons
                      name={isShop ? 'storefront-outline' : 'person-outline'}
                      size={11}
                      color={isShop ? colors.lavenderText : colors.inkSoft}
                    />
                    <Text
                      style={[
                        styles.scopeTagText,
                        isShop && { color: colors.lavenderText },
                      ]}
                    >
                      {isShop ? 'Cửa hàng' : 'Cá nhân'}
                    </Text>
                  </View>
                  <Text style={styles.groupName} numberOfLines={1}>
                    {group.displayName}
                  </Text>
                </View>

                {group.items.map((item) => {
                  const checked = selectedIds.includes(item.id);
                  return (
                    <View
                      key={item.id}
                      style={[styles.itemRow, !item.available && { opacity: 0.6 }]}
                    >
                      <TouchableOpacity
                        disabled={!item.available}
                        onPress={() => toggleItem(item)}
                        style={styles.checkboxWrap}
                      >
                        <Ionicons
                          name={checked ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={checked ? colors.primary : colors.mutedLight}
                        />
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => navigation.navigate('ListingDetail', { listingId: item.listingId })}
                      >
                        {item.primaryImageUrl ? (
                          <Image source={{ uri: item.primaryImageUrl }} style={styles.itemImg} />
                        ) : (
                          <View style={[styles.itemImg, styles.imgFallback]}>
                            <Ionicons name="image-outline" size={20} color={colors.mutedLight} />
                          </View>
                        )}
                      </TouchableOpacity>

                      <View style={{ flex: 1, gap: 4 }}>
                        <TouchableOpacity
                          onPress={() => navigation.navigate('ListingDetail', { listingId: item.listingId })}
                        >
                          <Text style={styles.itemTitle} numberOfLines={2}>
                            {item.title}
                          </Text>
                        </TouchableOpacity>
                        <Text style={styles.itemPrice}>{formatPrice(item.subtotal)}</Text>
                        {!item.available && item.unavailableReason ? (
                          <Text style={styles.unavailText}>{item.unavailableReason}</Text>
                        ) : (
                          <View style={styles.qtyRow}>
                            <View style={styles.stepper}>
                              <TouchableOpacity
                                style={styles.stepBtn}
                                disabled={item.quantity <= 1 || updateQtyMutation.isPending}
                                onPress={() =>
                                  updateQtyMutation.mutate({ itemId: item.id, qty: item.quantity - 1 })
                                }
                              >
                                <Ionicons name="remove" size={14} color={colors.ink} />
                              </TouchableOpacity>
                              <Text style={styles.stepVal}>{item.quantity}</Text>
                              <TouchableOpacity
                                style={styles.stepBtn}
                                disabled={
                                  item.quantity >= item.availableStock || updateQtyMutation.isPending
                                }
                                onPress={() =>
                                  updateQtyMutation.mutate({ itemId: item.id, qty: item.quantity + 1 })
                                }
                              >
                                <Ionicons name="add" size={14} color={colors.ink} />
                              </TouchableOpacity>
                            </View>
                            <TouchableOpacity onPress={() => removeMutation.mutate(item.id)}>
                              <Ionicons name="trash-outline" size={18} color={colors.danger} />
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            );
          })}

          {/* Checkout Options Card */}
          <View style={styles.checkoutCard}>
            <Text style={styles.sectionTitle}>Thông tin đặt hàng</Text>

            {phoneMissing && (
              <TouchableOpacity
                style={styles.warnBox}
                onPress={() => navigation.navigate('MainTabs', { screen: 'AccountTab' })}
              >
                <Ionicons name="alert-circle" size={17} color={colors.danger} />
                <Text style={styles.warnText}>
                  Chưa có số điện thoại trong hồ sơ. Bấm để cập nhật ngay.
                </Text>
              </TouchableOpacity>
            )}

            {/* Shipping Method */}
            <Text style={styles.fieldLabel}>Hình thức nhận hàng</Text>
            <View style={styles.toggleRow}>
              <TouchableOpacity
                style={[styles.toggleBtn, delivery && styles.toggleBtnActive]}
                onPress={() => setShippingMethod('DELIVERY')}
              >
                <Ionicons name="car-outline" size={15} color={delivery ? '#fff' : colors.inkSoft} />
                <Text style={[styles.toggleText, delivery && { color: '#fff' }]}>Giao tận nơi</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.toggleBtn, !delivery && styles.toggleBtnActive]}
                onPress={() => setShippingMethod('IN_PERSON')}
              >
                <Ionicons
                  name="storefront-outline"
                  size={15}
                  color={!delivery ? '#fff' : colors.inkSoft}
                />
                <Text style={[styles.toggleText, !delivery && { color: '#fff' }]}>Gặp trực tiếp</Text>
              </TouchableOpacity>
            </View>

            {/* Address Picker */}
            {delivery && (
              <View style={{ gap: 6 }}>
                <View style={styles.addrHeader}>
                  <Text style={styles.fieldLabel}>Địa chỉ giao hàng</Text>
                  <TouchableOpacity onPress={() => navigation.navigate('Addresses')}>
                    <Text style={styles.manageAddrLink}>Quản lý địa chỉ</Text>
                  </TouchableOpacity>
                </View>
                {addresses.length === 0 ? (
                  <TouchableOpacity
                    style={styles.addAddrBox}
                    onPress={() => navigation.navigate('Addresses')}
                  >
                    <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
                    <Text style={styles.addAddrText}>Thêm địa chỉ nhận hàng</Text>
                  </TouchableOpacity>
                ) : (
                  addresses.map((addr) => {
                    const active = selectedAddress?.id === addr.id;
                    return (
                      <TouchableOpacity
                        key={addr.id}
                        style={[styles.addrOption, active && styles.addrOptionActive]}
                        onPress={() => setSelectedAddressId(addr.id)}
                      >
                        <Ionicons
                          name={active ? 'radio-button-on' : 'radio-button-off'}
                          size={18}
                          color={active ? colors.primary : colors.muted}
                        />
                        <Text style={styles.addrText} numberOfLines={2}>
                          {[addr.addressDetail, addr.ward, addr.city].filter(Boolean).join(', ')}
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            )}

            {/* Payment Method */}
            <Text style={styles.fieldLabel}>Thanh toán</Text>
            <View style={styles.toggleRow}>
              <TouchableOpacity
                style={[styles.toggleBtn, paymentMethod === 'COD' && styles.toggleBtnActive]}
                onPress={() => setPaymentMethod('COD')}
              >
                <Ionicons
                  name="cash-outline"
                  size={15}
                  color={paymentMethod === 'COD' ? '#fff' : colors.inkSoft}
                />
                <Text style={[styles.toggleText, paymentMethod === 'COD' && { color: '#fff' }]}>
                  COD (Khi nhận)
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.toggleBtn, paymentMethod === 'VNPAY' && styles.toggleBtnActive]}
                onPress={() => setPaymentMethod('VNPAY')}
              >
                <Ionicons
                  name="card-outline"
                  size={15}
                  color={paymentMethod === 'VNPAY' ? '#fff' : colors.inkSoft}
                />
                <Text style={[styles.toggleText, paymentMethod === 'VNPAY' && { color: '#fff' }]}>
                  VNPay
                </Text>
              </TouchableOpacity>
            </View>

            {/* Buyer Note */}
            <Text style={styles.fieldLabel}>Ghi chú cho người bán</Text>
            <TextInput
              value={buyerNote}
              onChangeText={setBuyerNote}
              placeholder="VD: Giao giờ hành chính..."
              placeholderTextColor={colors.mutedLight}
              style={styles.noteInput}
            />

            {/* Totals */}
            <View style={styles.summaryBox}>
              <View style={styles.sumRow}>
                <Text style={styles.sumLabel}>Tạm tính ({selectedIds.length} món)</Text>
                <Text style={styles.sumVal}>{formatPrice(subtotal)}</Text>
              </View>
              <View style={styles.sumRow}>
                <Text style={styles.sumLabel}>Phí vận chuyển</Text>
                <Text style={styles.sumVal}>
                  {!delivery
                    ? 'Miễn phí'
                    : quoteQuery.isFetching
                      ? 'Đang tính...'
                      : formatPrice(shippingFee)}
                </Text>
              </View>
              <View style={[styles.sumRow, styles.sumTotalRow]}>
                <Text style={styles.sumTotalLabel}>Tổng thanh toán</Text>
                <Text style={styles.sumTotalVal}>{formatPrice(grandTotal)}</Text>
              </View>
            </View>

            <TouchableOpacity
              style={[
                styles.checkoutBtn,
                (selectedIds.length === 0 || checkoutMutation.isPending) && { opacity: 0.45 },
              ]}
              disabled={selectedIds.length === 0 || checkoutMutation.isPending}
              onPress={() => void handleCheckout()}
            >
              {checkoutMutation.isPending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.checkoutBtnText}>
                  Đặt hàng ngay ({selectedIds.length} sản phẩm)
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  centerSafe: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cleanLink: { fontSize: 12, fontWeight: '700', color: colors.warning },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, marginTop: 4 },
  emptyDesc: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  primaryBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  scroll: { padding: 14, gap: 12, paddingBottom: 36 },
  groupCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: colors.bg,
    borderBottomWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  scopeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  scopeTagText: { fontSize: 10, fontWeight: '700', color: colors.inkSoft },
  groupName: { flex: 1, fontSize: 13, fontWeight: '700', color: colors.ink },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  checkboxWrap: { padding: 2 },
  itemImg: { width: 64, height: 64, borderRadius: 10, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontSize: 13, fontWeight: '700', color: colors.ink, lineHeight: 18 },
  itemPrice: { fontSize: 14, fontWeight: '800', color: colors.danger },
  unavailText: { fontSize: 11, fontWeight: '700', color: colors.warning },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  stepBtn: { width: 28, height: 26, alignItems: 'center', justifyContent: 'center' },
  stepVal: { minWidth: 26, textAlign: 'center', fontSize: 12, fontWeight: '700', color: colors.ink },
  checkoutCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: radius.sm,
    padding: 10,
  },
  warnText: { flex: 1, fontSize: 12, color: colors.danger, fontWeight: '600' },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  toggleRow: { flexDirection: 'row', gap: 8 },
  toggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingVertical: 10,
  },
  toggleBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  toggleText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  addrHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  manageAddrLink: { fontSize: 12, fontWeight: '700', color: colors.lavenderText },
  addAddrBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingVertical: 12,
  },
  addAddrText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  addrOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 10,
  },
  addrOptionActive: { borderColor: colors.primary, backgroundColor: colors.bg },
  addrText: { flex: 1, fontSize: 12, color: colors.ink, lineHeight: 17 },
  noteInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  summaryBox: {
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
    paddingTop: 12,
    gap: 6,
  },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumLabel: { fontSize: 13, color: colors.muted },
  sumVal: { fontSize: 13, fontWeight: '700', color: colors.ink },
  sumTotalRow: { marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderColor: colors.surfaceMuted },
  sumTotalLabel: { fontSize: 15, fontWeight: '800', color: colors.ink },
  sumTotalVal: { fontSize: 18, fontWeight: '800', color: colors.danger },
  checkoutBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  checkoutBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
});
