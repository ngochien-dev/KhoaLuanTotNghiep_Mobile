import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cartApi, favoriteApi, listingApi, offerApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useCompareStore } from '../stores/compareStore';
import { usePcBuilderStore } from '../stores/pcBuilderStore';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import {
  conditionLabel,
  extractErrorMessage,
  formatPrice,
  resolvePcBuilderSlot,
} from '../utils/format';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function ListingDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'ListingDetail'>>();
  const { listingId } = route.params;
  const queryClient = useQueryClient();

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const setPart = usePcBuilderStore((s) => s.setPart);
  const compareItems = useCompareStore((s) => s.items);
  const toggleCompare = useCompareStore((s) => s.addOrToggle);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [offerPriceInput, setOfferPriceInput] = useState('');

  const detailQuery = useQuery({
    queryKey: ['listing-detail', listingId],
    queryFn: async () => {
      const res = await listingApi.getListing(listingId);
      return res.data;
    },
  });

  const currentOfferQuery = useQuery({
    queryKey: ['listing-offer', listingId, user?.id ?? 'guest'],
    enabled: isAuthenticated,
    queryFn: async () => (await offerApi.getCurrent(listingId)).data ?? null,
  });

  const createOfferMutation = useMutation({
    mutationFn: (price: number) => offerApi.create(listingId, price),
    onSuccess: () => {
      setOfferModalOpen(false);
      setOfferPriceInput('');
      void queryClient.invalidateQueries({ queryKey: ['listing-offer', listingId] });
      Alert.alert('Đã gửi trả giá', 'Đề nghị giá của bạn đã được gửi vào khung Chat với người bán.');
    },
    onError: (err) => Alert.alert('Không thể trả giá', extractErrorMessage(err)),
  });

  const favIdsQuery = useQuery({
    queryKey: ['favorite-ids', user?.id ?? 'guest'],
    enabled: isAuthenticated,
    queryFn: async () => (await favoriteApi.getIds()).data ?? [],
  });

  const listing = detailQuery.data;
  const isOwner = Boolean(user?.id && listing?.seller?.id && user.id === listing.seller.id);
  const isAvailable = listing?.status === 'ACTIVE' && (listing.quantity ?? 1) > 0;
  const isFavorite = (favIdsQuery.data ?? []).includes(listingId);

  const images = useMemo(() => {
    if (!listing) return [];
    if (listing.images && listing.images.length > 0) {
      return listing.images.map((i) => i.url);
    }
    return listing.primaryImageUrl ? [listing.primaryImageUrl] : [];
  }, [listing]);

  const pcSlot = resolvePcBuilderSlot(listing?.category?.slug ?? listing?.categorySlug);

  const addCartMutation = useMutation({
    mutationFn: () => cartApi.addItem(listingId, 1),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] });
    },
  });

  const toggleFavMutation = useMutation({
    mutationFn: async () => {
      if (isFavorite) await favoriteApi.remove(listingId);
      else await favoriteApi.add(listingId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['favorite-ids'] });
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
  });

  const requireLogin = () => {
    if (!isAuthenticated) {
      navigation.navigate('Auth', { initialMode: 'login' });
      return false;
    }
    return true;
  };

  const handleAddToCart = async (goToCart: boolean) => {
    if (!requireLogin()) return;
    try {
      await addCartMutation.mutateAsync();
      if (goToCart) {
        navigation.navigate('Cart');
      } else {
        Alert.alert('Thành công', 'Đã thêm sản phẩm vào giỏ hàng!');
      }
    } catch (err) {
      Alert.alert('Không thể thêm vào giỏ', extractErrorMessage(err));
    }
  };

  const handleAddToPcBuilder = async () => {
    if (!listing || !pcSlot) return;
    await setPart(pcSlot, {
      id: listing.id,
      title: listing.title,
      price: Number(listing.price || 0),
      primaryImageUrl: images[0] ?? null,
      categoryName: listing.category?.name ?? listing.categoryName,
      categorySlug: pcSlot,
      itemCondition: listing.itemCondition,
      city: listing.city,
      sellerName: listing.shop?.shopName ?? listing.seller?.fullName ?? listing.sellerName,
      specifications: listing.specifications,
      quantity: listing.quantity,
      buildQuantity: 1,
    });
    Alert.alert('Đã thêm vào Tự Build PC', 'Bạn có muốn mở trang Tự Build PC ngay không?', [
      { text: 'Để sau', style: 'cancel' },
      {
        text: 'Mở Tự Build PC',
        onPress: () => navigation.navigate('MainTabs', { screen: 'PcBuilderTab' }),
      },
    ]);
  };

  const handleAskAiAboutItem = () => {
    if (!listing) return;
    navigation.navigate('MainTabs', {
      screen: 'AiTab',
      params: {
        initialPrompt: `Đánh giá giúp mình sản phẩm "${listing.title}" giá ${formatPrice(listing.price)} này có đáng mua không?`,
        viewedListingId: listing.id,
      },
    });
  };

  if (detailQuery.isPending) {
    return (
      <SafeAreaView style={styles.centerSafe}>
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  if (detailQuery.isError || !listing) {
    return (
      <SafeAreaView style={styles.centerSafe}>
        <Text style={styles.errorText}>{extractErrorMessage(detailQuery.error, 'Không tìm thấy sản phẩm.')}</Text>
        <TouchableOpacity style={styles.backBtnLarge} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnLargeText}>Quay lại</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const isShop = listing.listingScope === 'SHOP';
  const sellerDisplayName =
    (isShop && listing.shop?.shopName) || listing.seller?.fullName || listing.sellerName || 'Người bán';
  const specEntries = Object.entries(listing.specifications ?? {}).filter(
    ([, val]) => val !== null && val !== undefined && String(val).trim() !== '',
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.topIcon} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle} numberOfLines={1}>
          Chi tiết sản phẩm
        </Text>
        <TouchableOpacity
          style={styles.topIcon}
          onPress={() => {
            if (!requireLogin()) return;
            toggleFavMutation.mutate();
          }}
        >
          <Ionicons
            name={isFavorite ? 'heart' : 'heart-outline'}
            size={20}
            color={isFavorite ? colors.danger : colors.ink}
          />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Image Carousel */}
        <View style={styles.carouselWrap}>
          {images.length > 0 ? (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => {
                const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
                setActiveImageIdx(idx);
              }}
            >
              {images.map((uri, idx) => (
                <Image
                  key={`${uri}-${idx}`}
                  source={{ uri }}
                  style={styles.carouselImg}
                  resizeMode="cover"
                />
              ))}
            </ScrollView>
          ) : (
            <View style={[styles.carouselImg, styles.placeholder]}>
              <Ionicons name="image-outline" size={44} color={colors.mutedLight} />
            </View>
          )}
          {images.length > 1 && (
            <View style={styles.imgCounter}>
              <Text style={styles.imgCounterText}>
                {activeImageIdx + 1} / {images.length}
              </Text>
            </View>
          )}
        </View>

        {/* Main Price & Title Card */}
        <View style={styles.card}>
          <View style={styles.badgeRow}>
            <View style={[styles.badge, isShop ? styles.shopBadge : styles.neutralBadge]}>
              <Text style={[styles.badgeText, isShop && { color: colors.lavenderText }]}>
                {isShop ? 'Cửa hàng' : 'Người bán cá nhân'}
              </Text>
            </View>
            {listing.category?.name && (
              <View style={[styles.badge, styles.neutralBadge]}>
                <Text style={styles.badgeText}>{listing.category.name}</Text>
              </View>
            )}
            <View style={[styles.badge, styles.neutralBadge]}>
              <Text style={styles.badgeText}>{conditionLabel(listing.itemCondition)}</Text>
            </View>
          </View>

          <Text style={styles.price}>{formatPrice(listing.price)}</Text>
          <Text style={styles.title}>{listing.title}</Text>

          <View style={styles.metaList}>
            {listing.city && (
              <View style={styles.metaItem}>
                <Ionicons name="location-outline" size={14} color={colors.muted} />
                <Text style={styles.metaItemText}>{listing.city}</Text>
              </View>
            )}
            <View style={styles.metaItem}>
              <Ionicons name="cube-outline" size={14} color={colors.muted} />
              <Text style={styles.metaItemText}>
                {isAvailable ? `Còn ${listing.quantity ?? 1} sản phẩm` : 'Hết hàng / Ngừng bán'}
              </Text>
            </View>
          </View>

          {/* AI Quick Ask, Compare & PC Builder Shortcut */}
          <View style={styles.quickToolsRow}>
            <TouchableOpacity style={styles.aiAskBtn} onPress={handleAskAiAboutItem}>
              <Ionicons name="sparkles" size={14} color={colors.lavenderText} />
              <Text style={styles.aiAskText}>Hỏi AI</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.builderAddBtn,
                compareItems.some((c) => c.id === listing.id) && {
                  borderColor: colors.primary,
                  backgroundColor: colors.cyanBg,
                },
              ]}
              onPress={() => {
                const res = toggleCompare(listing);
                if (!res.ok) {
                  Alert.alert('So sánh sản phẩm', res.message);
                } else if (res.action === 'added') {
                  Alert.alert('Đã thêm vào So sánh', 'Bạn có muốn mở bảng so sánh ngay không?', [
                    { text: 'Ở lại', style: 'cancel' },
                    { text: 'Xem so sánh', onPress: () => navigation.navigate('Compare') },
                  ]);
                }
              }}
            >
              <Ionicons name="git-compare-outline" size={14} color={colors.ink} />
              <Text style={styles.builderAddText}>
                {compareItems.some((c) => c.id === listing.id) ? 'Đang so sánh' : 'So sánh'}
              </Text>
            </TouchableOpacity>

            {pcSlot && isAvailable && (
              <TouchableOpacity style={styles.builderAddBtn} onPress={handleAddToPcBuilder}>
                <Ionicons name="hardware-chip-outline" size={14} color={colors.ink} />
                <Text style={styles.builderAddText}>Build PC</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Offer / Chat row for buyers */}
          {!isOwner && isAvailable && (
            <View style={styles.quickToolsRow}>
              <TouchableOpacity
                style={styles.offerBtn}
                onPress={() => {
                  if (!requireLogin()) return;
                  setOfferPriceInput(String(Math.round(Number(listing.price || 0) * 0.9)));
                  setOfferModalOpen(true);
                }}
              >
                <Ionicons name="pricetag-outline" size={15} color={colors.warning} />
                <Text style={styles.offerBtnText}>
                  {currentOfferQuery.data?.status === 'PENDING'
                    ? `Đã trả ${formatPrice(currentOfferQuery.data.price)}`
                    : 'Trả giá'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.chatSellerBtn}
                onPress={() => {
                  if (!requireLogin()) return;
                  navigation.navigate('ChatRoom', {
                    listingId: listing.id,
                    partnerName: sellerDisplayName,
                  });
                }}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={15} color={colors.ink} />
                <Text style={styles.builderAddText}>Chat người bán</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Seller / Shop Card — Clickable to ShopDetail or UserProfile */}
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.8}
          onPress={() => {
            const targetId = isShop ? listing.shop?.id || listing.seller?.id : listing.seller?.id;
            if (!targetId) return;
            if (isShop) {
              navigation.navigate('ShopDetail', { shopId: targetId });
            } else {
              navigation.navigate('UserProfile', { userId: targetId });
            }
          }}
        >
          <View style={styles.sellerRow}>
            <View style={[styles.sellerAvatar, isShop && { backgroundColor: colors.lavenderBg }]}>
              <Ionicons
                name={isShop ? 'storefront' : 'person'}
                size={20}
                color={isShop ? colors.lavenderText : colors.ink}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sellerName}>{sellerDisplayName}</Text>
              <Text style={styles.sellerSub}>
                {isShop
                  ? listing.shop?.contactPhone || 'Xem gian hàng & sản phẩm khác'
                  : listing.seller?.phone || 'Xem trang cá nhân người bán'}
              </Text>
            </View>
            <View style={styles.viewShopPill}>
              <Text style={styles.viewShopText}>{isShop ? 'Xem shop' : 'Xem trang'}</Text>
              <Ionicons name="chevron-forward" size={14} color={colors.inkSoft} />
            </View>
          </View>
        </TouchableOpacity>

        {/* Specifications */}
        {specEntries.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.sectionHeading}>Thông số kỹ thuật</Text>
            <View style={styles.specTable}>
              {specEntries.map(([key, val]) => (
                <View key={key} style={styles.specRow}>
                  <Text style={styles.specKey}>{key.replace(/_/g, ' ')}</Text>
                  <Text style={styles.specVal}>{String(val)}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Description */}
        {listing.description ? (
          <View style={styles.card}>
            <Text style={styles.sectionHeading}>Mô tả chi tiết</Text>
            <Text style={styles.descText}>{listing.description}</Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom Sticky Action Bar */}
      {!isOwner && (
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[styles.cartOutlineBtn, (!isAvailable || addCartMutation.isPending) && styles.disabled]}
            disabled={!isAvailable || addCartMutation.isPending}
            onPress={() => void handleAddToCart(false)}
          >
            <Ionicons name="cart-outline" size={18} color={colors.ink} />
            <Text style={styles.cartOutlineText}>Thêm giỏ</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.buyNowBtn, (!isAvailable || addCartMutation.isPending) && styles.disabled]}
            disabled={!isAvailable || addCartMutation.isPending}
            onPress={() => void handleAddToCart(true)}
          >
            {addCartMutation.isPending ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="bag-check-outline" size={18} color="#fff" />
                <Text style={styles.buyNowText}>
                  {isAvailable ? 'Mua ngay qua Giỏ hàng' : 'Sản phẩm hết hàng'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* Offer (Trả giá) Modal */}
      <Modal
        visible={offerModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOfferModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.offerModalCard}>
            <Text style={styles.offerModalTitle}>Gửi đề nghị trả giá</Text>
            <Text style={styles.offerModalSub}>
              Giá niêm yết: {formatPrice(listing.price)}. Nhập mức giá bạn muốn đề nghị cho người bán:
            </Text>
            <TextInput
              value={offerPriceInput}
              onChangeText={(t) => setOfferPriceInput(t.replace(/[^\d]/g, ''))}
              keyboardType="number-pad"
              placeholder="Nhập giá đề nghị (VNĐ)"
              placeholderTextColor={colors.mutedLight}
              style={styles.offerInput}
            />
            <View style={styles.offerModalActions}>
              <TouchableOpacity
                style={styles.offerCancelBtn}
                onPress={() => setOfferModalOpen(false)}
              >
                <Text style={styles.offerCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.offerOkBtn}
                disabled={createOfferMutation.isPending}
                onPress={() => {
                  const num = Number(offerPriceInput);
                  if (!num || num <= 0) {
                    Alert.alert('Giá không hợp lệ', 'Vui lòng nhập số tiền lớn hơn 0.');
                    return;
                  }
                  createOfferMutation.mutate(num);
                }}
              >
                <Text style={styles.offerOkText}>
                  {createOfferMutation.isPending ? 'Đang gửi...' : 'Gửi trả giá'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
    padding: 24,
    gap: 14,
  },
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
  topIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
    marginHorizontal: 10,
  },
  scrollContent: { paddingBottom: 24, gap: 10 },
  carouselWrap: { position: 'relative', backgroundColor: colors.surfaceMuted },
  carouselImg: { width: SCREEN_WIDTH, height: SCREEN_WIDTH * 0.8 },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  imgCounter: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    backgroundColor: 'rgba(15,23,42,0.72)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  imgCounterText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    padding: 16,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.full },
  shopBadge: { backgroundColor: colors.lavenderBg },
  neutralBadge: { backgroundColor: colors.surfaceMuted },
  badgeText: { fontSize: 11, fontWeight: '700', color: colors.inkSoft },
  price: { fontSize: 22, fontWeight: '800', color: colors.danger },
  title: { fontSize: 16, fontWeight: '700', color: colors.ink, lineHeight: 22 },
  metaList: { gap: 5 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaItemText: { fontSize: 13, color: colors.muted },
  quickToolsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  aiAskBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    paddingVertical: 10,
  },
  aiAskText: { fontSize: 12, fontWeight: '700', color: colors.lavenderText },
  builderAddBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 10,
  },
  builderAddText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  sellerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sellerAvatar: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  sellerSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  sectionHeading: { fontSize: 15, fontWeight: '800', color: colors.ink },
  specTable: { gap: 8 },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  specKey: { fontSize: 13, color: colors.muted, textTransform: 'capitalize' },
  specVal: { fontSize: 13, fontWeight: '600', color: colors.ink, flexShrink: 1, textAlign: 'right' },
  descText: { fontSize: 14, color: colors.inkSoft, lineHeight: 21 },
  bottomBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  cartOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.surface,
  },
  cartOutlineText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  buyNowBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
  },
  buyNowText: { fontSize: 14, fontWeight: '700', color: '#fff' },
  disabled: { opacity: 0.45 },
  errorText: { fontSize: 14, color: colors.danger, textAlign: 'center' },
  backBtnLarge: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  backBtnLargeText: { color: '#fff', fontWeight: '700' },
  offerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: radius.md,
    paddingVertical: 10,
  },
  offerBtnText: { fontSize: 12, fontWeight: '700', color: colors.warning },
  chatSellerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingVertical: 10,
  },
  viewShopPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  viewShopText: { fontSize: 11, fontWeight: '700', color: colors.inkSoft },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  offerModalCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 18,
    gap: 12,
  },
  offerModalTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  offerModalSub: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  offerInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  offerModalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  offerCancelBtn: { paddingHorizontal: 14, paddingVertical: 9 },
  offerCancelText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  offerOkBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  offerOkText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
