import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  ScrollView,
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
import { cartApi, favoriteApi, listingApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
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
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  const detailQuery = useQuery({
    queryKey: ['listing-detail', listingId],
    queryFn: async () => {
      const res = await listingApi.getListing(listingId);
      return res.data;
    },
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

          {/* AI Quick Ask & PC Builder Shortcut */}
          <View style={styles.quickToolsRow}>
            <TouchableOpacity style={styles.aiAskBtn} onPress={handleAskAiAboutItem}>
              <Ionicons name="sparkles" size={15} color={colors.lavenderText} />
              <Text style={styles.aiAskText}>Hỏi AI về món này</Text>
            </TouchableOpacity>

            {pcSlot && isAvailable && (
              <TouchableOpacity style={styles.builderAddBtn} onPress={handleAddToPcBuilder}>
                <Ionicons name="hardware-chip-outline" size={15} color={colors.ink} />
                <Text style={styles.builderAddText}>Thêm vào Build PC</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Seller Card */}
        <View style={styles.card}>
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
                  ? listing.shop?.contactPhone || 'Gian hàng đã xác minh'
                  : listing.seller?.phone || 'Người bán cá nhân trên TechMarket'}
              </Text>
            </View>
          </View>
        </View>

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
});
