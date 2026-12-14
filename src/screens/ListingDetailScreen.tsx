import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Linking,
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
import {
  aiApi,
  cartApi,
  favoriteApi,
  listingApi,
  offerApi,
  type ListingFactCheckData,
} from '../services/api';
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

function verdictConfig(verdict: ListingFactCheckData['verdict']) {
  switch (verdict) {
    case 'VERIFIED':
      return {
        label: 'Thông tin đáng tin cậy',
        bg: '#ecfdf5',
        border: '#a7f3d0',
        color: '#047857',
        icon: 'shield-checkmark' as const,
      };
    case 'WARNING':
      return {
        label: 'Cần lưu ý một số điểm',
        bg: '#fffbeb',
        border: '#fde68a',
        color: '#b45309',
        icon: 'warning' as const,
      };
    case 'HIGH_RISK':
      return {
        label: 'Cảnh báo rủi ro cao',
        bg: '#fff1f2',
        border: '#fecdd3',
        color: '#be123c',
        icon: 'alert-circle' as const,
      };
    default:
      return {
        label: 'Chưa đủ dữ liệu kiểm chứng',
        bg: '#f1f5f9',
        border: '#cbd5e1',
        color: '#475569',
        icon: 'help-circle' as const,
      };
  }
}

function priceVerdictMeta(verdict?: string) {
  switch (verdict) {
    case 'FAIR':
      return { label: 'Giá hợp lý', bg: '#ecfdf5', color: '#047857' };
    case 'SUSPICIOUSLY_LOW':
      return { label: 'Thấp bất thường', bg: '#fff1f2', color: '#be123c' };
    case 'HIGH':
      return { label: 'Cao hơn thị trường', bg: '#fffbeb', color: '#b45309' };
    default:
      return { label: 'Chưa rõ mức giá', bg: '#f1f5f9', color: '#475569' };
  }
}

function specStatusMeta(status: string) {
  switch (status) {
    case 'MATCH':
      return { label: 'Khớp', color: '#047857', bg: '#ecfdf5', icon: 'checkmark-circle' as const };
    case 'MISMATCH':
      return { label: 'Lệch chuẩn', color: '#be123c', bg: '#fff1f2', icon: 'close-circle' as const };
    case 'SUSPICIOUS':
      return { label: 'Đáng ngờ', color: '#b45309', bg: '#fffbeb', icon: 'warning' as const };
    default:
      return { label: 'Chưa rõ', color: '#64748b', bg: '#f1f5f9', icon: 'help-circle' as const };
  }
}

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

  // Trạng thái AI Kiểm chứng thông số & giá
  const [factCheckModalOpen, setFactCheckModalOpen] = useState(false);
  const [factCheckData, setFactCheckData] = useState<ListingFactCheckData | null>(null);
  const [factCheckError, setFactCheckError] = useState<string | null>(null);

  const factCheckMutation = useMutation({
    mutationFn: async (refresh: boolean) => {
      const res = await aiApi.factCheckListing(listingId, refresh);
      return res.data;
    },
    onSuccess: (data) => {
      setFactCheckData(data);
      setFactCheckError(null);
    },
    onError: (err) => {
      setFactCheckError(extractErrorMessage(err, 'Không thể kiểm chứng lúc này. Vui lòng thử lại.'));
    },
  });

  const handleOpenFactCheck = (forceRefresh = false) => {
    setFactCheckModalOpen(true);
    if (!factCheckData || forceRefresh) {
      setFactCheckError(null);
      factCheckMutation.mutate(forceRefresh);
    }
  };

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
    navigation.navigate('AiAssistant', {
      initialPrompt: `Đánh giá giúp mình sản phẩm "${listing.title}" giá ${formatPrice(listing.price)} này có đáng mua không?`,
      viewedListingId: listing.id,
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
        <Text style={styles.errorText}>
          {extractErrorMessage(detailQuery.error, 'Không tìm thấy sản phẩm.')}
        </Text>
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
  const verdict = factCheckData ? verdictConfig(factCheckData.verdict) : null;
  const priceMeta = factCheckData ? priceVerdictMeta(factCheckData.priceAssessment?.verdict) : null;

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

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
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

        {/* Thông số sản phẩm + Nút AI Kiểm chứng thông số & giá (đồng bộ với bản Web) */}
        <View style={styles.card}>
          <View style={styles.specHeaderRow}>
            <Text style={styles.sectionHeading}>Thông số sản phẩm</Text>
            <TouchableOpacity
              style={styles.factCheckBtn}
              activeOpacity={0.84}
              onPress={() => handleOpenFactCheck(false)}
            >
              <Ionicons name="sparkles" size={13} color={colors.lavenderText} />
              <Text style={styles.factCheckBtnText}>AI Kiểm chứng thông số & giá</Text>
            </TouchableOpacity>
          </View>

          {/* Tóm tắt nhanh kết quả nếu người dùng vừa kiểm chứng */}
          {factCheckData && verdict ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => setFactCheckModalOpen(true)}
              style={[
                styles.factPreviewStrip,
                { backgroundColor: verdict.bg, borderColor: verdict.border },
              ]}
            >
              <Ionicons name={verdict.icon} size={17} color={verdict.color} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.factPreviewTitle, { color: verdict.color }]}>
                  {verdict.label} · {factCheckData.trustScore}/100 điểm
                </Text>
                <Text style={styles.factPreviewSub} numberOfLines={2}>
                  {factCheckData.summary}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={15} color={verdict.color} />
            </TouchableOpacity>
          ) : null}

          {specEntries.length > 0 ? (
            <View style={styles.specTable}>
              {specEntries.map(([key, val]) => (
                <View key={key} style={styles.specRow}>
                  <Text style={styles.specKey}>{key.replace(/_/g, ' ')}</Text>
                  <Text style={styles.specVal}>{String(val)}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.noSpecsNote}>
              Người bán chưa nhập bảng thông số riêng. Bạn vẫn có thể bấm "AI Kiểm chứng thông số & giá" để đối chiếu tiêu đề, mô tả và mức giá với thị trường.
            </Text>
          )}
        </View>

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

      {/* Modal kết quả AI Kiểm chứng thông số & giá */}
      <Modal
        visible={factCheckModalOpen}
        animationType="slide"
        onRequestClose={() => setFactCheckModalOpen(false)}
      >
        <SafeAreaView style={styles.factModalSafe} edges={['top', 'bottom']}>
          <View style={styles.factModalHeader}>
            <TouchableOpacity
              style={styles.factModalClose}
              onPress={() => setFactCheckModalOpen(false)}
            >
              <Ionicons name="close" size={19} color="#fff" />
            </TouchableOpacity>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={styles.factModalTitle}>AI Kiểm chứng thông số & giá</Text>
              <Text style={styles.factModalSub} numberOfLines={1}>
                Đối chiếu chuẩn hãng & thị trường Google
              </Text>
            </View>
            <TouchableOpacity
              style={styles.factModalClose}
              disabled={factCheckMutation.isPending}
              onPress={() => handleOpenFactCheck(true)}
            >
              <Ionicons name="refresh" size={18} color="#fff" />
            </TouchableOpacity>
          </View>

          {factCheckMutation.isPending ? (
            <View style={styles.factCenter}>
              <ActivityIndicator size="large" color="#4f46e5" />
              <Text style={styles.factLoadingTitle}>AI đang kiểm chứng sản phẩm...</Text>
              <Text style={styles.factLoadingSub}>
                Đang đối chiếu thông số kỹ thuật chuẩn nhà sản xuất và mặt bằng giá thị trường.
              </Text>
            </View>
          ) : factCheckError ? (
            <View style={styles.factCenter}>
              <Ionicons name="cloud-offline-outline" size={40} color={colors.danger} />
              <Text style={styles.factErrorText}>{factCheckError}</Text>
              <TouchableOpacity
                style={styles.factRetryBtn}
                onPress={() => handleOpenFactCheck(true)}
              >
                <Text style={styles.factRetryText}>Thử kiểm chứng lại</Text>
              </TouchableOpacity>
            </View>
          ) : factCheckData && verdict ? (
            <ScrollView contentContainerStyle={styles.factBody} showsVerticalScrollIndicator={false}>
              {/* Verdict & Trust Score Card */}
              <View
                style={[
                  styles.verdictCard,
                  { backgroundColor: verdict.bg, borderColor: verdict.border },
                ]}
              >
                <View style={styles.verdictTop}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <Ionicons name={verdict.icon} size={22} color={verdict.color} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.verdictTitle, { color: verdict.color }]}>
                        {verdict.label}
                      </Text>
                      {factCheckData.groundedWithGoogle ? (
                        <Text style={styles.groundedTag}>✓ Đã đối chiếu tìm kiếm Google</Text>
                      ) : null}
                    </View>
                  </View>
                  <View style={[styles.scoreBadge, { borderColor: verdict.border }]}>
                    <Text style={[styles.scoreNumber, { color: verdict.color }]}>
                      {factCheckData.trustScore}
                    </Text>
                    <Text style={styles.scoreDenom}>/100</Text>
                  </View>
                </View>
                <Text style={styles.verdictSummary}>{factCheckData.summary}</Text>
              </View>

              {/* Price Assessment Card */}
              {factCheckData.priceAssessment && priceMeta ? (
                <View style={styles.factSectionCard}>
                  <View style={styles.factSectionHeader}>
                    <Ionicons name="pricetag" size={16} color="#4f46e5" />
                    <Text style={styles.factSectionTitle}>Đánh giá mức giá</Text>
                    <View style={[styles.pricePill, { backgroundColor: priceMeta.bg }]}>
                      <Text style={[styles.pricePillText, { color: priceMeta.color }]}>
                        {priceMeta.label}
                      </Text>
                    </View>
                  </View>

                  {factCheckData.priceAssessment.marketMinVnd &&
                  factCheckData.priceAssessment.marketMaxVnd ? (
                    <View style={styles.marketRangeBox}>
                      <Text style={styles.marketRangeLabel}>Khoảng giá thị trường tham khảo:</Text>
                      <Text style={styles.marketRangeValue}>
                        {formatPrice(factCheckData.priceAssessment.marketMinVnd)} –{' '}
                        {formatPrice(factCheckData.priceAssessment.marketMaxVnd)}
                      </Text>
                    </View>
                  ) : null}
                  {factCheckData.priceAssessment.comment ? (
                    <Text style={styles.factParagraph}>
                      {factCheckData.priceAssessment.comment}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {/* Spec Checks Card */}
              {factCheckData.specChecks && factCheckData.specChecks.length > 0 ? (
                <View style={styles.factSectionCard}>
                  <View style={styles.factSectionHeader}>
                    <Ionicons name="list-circle" size={17} color="#0284c7" />
                    <Text style={styles.factSectionTitle}>
                      Đối chiếu thông số ({factCheckData.specChecks.length})
                    </Text>
                  </View>
                  <View style={{ gap: 10 }}>
                    {factCheckData.specChecks.map((row, idx) => {
                      const sm = specStatusMeta(row.status);
                      return (
                        <View key={`${row.fieldLabel}-${idx}`} style={styles.specCheckRow}>
                          <View style={styles.specCheckTop}>
                            <Text style={styles.specCheckLabel}>{row.fieldLabel}</Text>
                            <View style={[styles.specStatusPill, { backgroundColor: sm.bg }]}>
                              <Ionicons name={sm.icon} size={12} color={sm.color} />
                              <Text style={[styles.specStatusText, { color: sm.color }]}>
                                {sm.label}
                              </Text>
                            </View>
                          </View>
                          <View style={styles.specCompareCols}>
                            <View style={styles.specCompareBox}>
                              <Text style={styles.specCompareCap}>Người bán ghi</Text>
                              <Text style={styles.specCompareVal}>{row.sellerValue || '—'}</Text>
                            </View>
                            <View style={styles.specCompareBox}>
                              <Text style={styles.specCompareCap}>Chuẩn hãng</Text>
                              <Text style={styles.specCompareVal}>{row.officialValue || '—'}</Text>
                            </View>
                          </View>
                          {row.note ? <Text style={styles.specCheckNote}>{row.note}</Text> : null}
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* Red Flags */}
              {factCheckData.redFlags && factCheckData.redFlags.length > 0 ? (
                <View style={[styles.factSectionCard, styles.redFlagCard]}>
                  <View style={styles.factSectionHeader}>
                    <Ionicons name="warning" size={16} color="#be123c" />
                    <Text style={[styles.factSectionTitle, { color: '#be123c' }]}>
                      Điểm cần cảnh giác
                    </Text>
                  </View>
                  {factCheckData.redFlags.map((flag, i) => (
                    <Text key={i} style={styles.bulletDanger}>
                      • {flag}
                    </Text>
                  ))}
                </View>
              ) : null}

              {/* Buyer Tips */}
              {factCheckData.buyerTips && factCheckData.buyerTips.length > 0 ? (
                <View style={[styles.factSectionCard, styles.tipsCard]}>
                  <View style={styles.factSectionHeader}>
                    <Ionicons name="bulb" size={16} color="#4f46e5" />
                    <Text style={[styles.factSectionTitle, { color: '#3730a3' }]}>
                      Lời khuyên khi giao dịch
                    </Text>
                  </View>
                  {factCheckData.buyerTips.map((tip, i) => (
                    <Text key={i} style={styles.bulletTip}>
                      • {tip}
                    </Text>
                  ))}
                </View>
              ) : null}

              {/* Reference Sources & Google Links */}
              {((factCheckData.sources?.length ?? 0) > 0 ||
                factCheckData.googleSearchSpecsUrl ||
                factCheckData.googleSearchPriceUrl) ? (
                <View style={styles.factSectionCard}>
                  <View style={styles.factSectionHeader}>
                    <Ionicons name="globe-outline" size={16} color={colors.inkSoft} />
                    <Text style={styles.factSectionTitle}>Nguồn tham khảo & Tự tra cứu</Text>
                  </View>
                  {factCheckData.sources?.map((src, i) => (
                    <TouchableOpacity
                      key={`${src.url}-${i}`}
                      style={styles.sourceLinkRow}
                      onPress={() => void Linking.openURL(src.url)}
                    >
                      <Ionicons name="open-outline" size={14} color="#4f46e5" />
                      <Text style={styles.sourceLinkText} numberOfLines={1}>
                        {src.title || src.url}
                      </Text>
                    </TouchableOpacity>
                  ))}
                  <View style={styles.googleLinksRow}>
                    {factCheckData.googleSearchSpecsUrl ? (
                      <TouchableOpacity
                        style={styles.googleBtn}
                        onPress={() => void Linking.openURL(factCheckData.googleSearchSpecsUrl!)}
                      >
                        <Ionicons name="logo-google" size={13} color={colors.ink} />
                        <Text style={styles.googleBtnText}>Tra thông số</Text>
                      </TouchableOpacity>
                    ) : null}
                    {factCheckData.googleSearchPriceUrl ? (
                      <TouchableOpacity
                        style={styles.googleBtn}
                        onPress={() => void Linking.openURL(factCheckData.googleSearchPriceUrl!)}
                      >
                        <Ionicons name="logo-google" size={13} color={colors.ink} />
                        <Text style={styles.googleBtnText}>Tra giá thị trường</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              ) : null}
            </ScrollView>
          ) : null}
        </SafeAreaView>
      </Modal>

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
  scrollContent: { paddingBottom: 28, gap: 10 },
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
    marginHorizontal: 12,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
    elevation: 1,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.full },
  shopBadge: { backgroundColor: colors.lavenderBg },
  neutralBadge: { backgroundColor: colors.surfaceMuted },
  badgeText: { fontSize: 11, fontWeight: '700', color: colors.inkSoft },
  price: { fontSize: 23, fontWeight: '900', color: colors.danger, letterSpacing: -0.3 },
  title: { fontSize: 16, fontWeight: '800', color: colors.ink, lineHeight: 22 },
  metaList: { gap: 5 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaItemText: { fontSize: 13, color: colors.muted },
  quickToolsRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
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
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerName: { fontSize: 15, fontWeight: '800', color: colors.ink },
  sellerSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  specHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionHeading: { fontSize: 15, fontWeight: '800', color: colors.ink },
  factCheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.full,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  factCheckBtnText: { fontSize: 11.5, fontWeight: '800', color: colors.lavenderText },
  factPreviewStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  factPreviewTitle: { fontSize: 12.5, fontWeight: '800' },
  factPreviewSub: { fontSize: 11.5, color: colors.inkSoft, marginTop: 2, lineHeight: 16 },
  noSpecsNote: { fontSize: 12.5, color: colors.muted, lineHeight: 18 },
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
  specVal: { fontSize: 13, fontWeight: '700', color: colors.ink, flexShrink: 1, textAlign: 'right' },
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

  // Styles cho Modal AI Kiểm chứng thông số & giá
  factModalSafe: { flex: 1, backgroundColor: colors.bg },
  factModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#0f172a',
  },
  factModalClose: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  factModalTitle: { fontSize: 15, fontWeight: '800', color: '#fff' },
  factModalSub: { fontSize: 11, color: '#94a3b8', marginTop: 1 },
  factCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 10,
  },
  factLoadingTitle: { fontSize: 15.5, fontWeight: '800', color: colors.ink, marginTop: 6 },
  factLoadingSub: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
  factErrorText: { fontSize: 13.5, color: colors.danger, textAlign: 'center', lineHeight: 20 },
  factRetryBtn: {
    marginTop: 6,
    backgroundColor: '#0f172a',
    borderRadius: radius.md,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  factRetryText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  factBody: { padding: 14, gap: 12, paddingBottom: 32 },
  verdictCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  verdictTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  verdictTitle: { fontSize: 15.5, fontWeight: '900' },
  groundedTag: { fontSize: 11, fontWeight: '700', color: '#047857', marginTop: 2 },
  scoreBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  scoreNumber: { fontSize: 18, fontWeight: '900' },
  scoreDenom: { fontSize: 11, fontWeight: '700', color: colors.muted },
  verdictSummary: { fontSize: 13.5, color: colors.ink, lineHeight: 20 },
  factSectionCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
    gap: 9,
  },
  factSectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  factSectionTitle: { fontSize: 14, fontWeight: '800', color: colors.ink, flex: 1 },
  pricePill: { paddingHorizontal: 9, paddingVertical: 3.5, borderRadius: radius.full },
  pricePillText: { fontSize: 11, fontWeight: '800' },
  marketRangeBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  marketRangeLabel: { fontSize: 11.5, color: colors.muted, fontWeight: '600' },
  marketRangeValue: { fontSize: 14.5, fontWeight: '900', color: colors.ink },
  factParagraph: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  specCheckRow: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 10,
    gap: 7,
    backgroundColor: colors.bg,
  },
  specCheckTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  specCheckLabel: { fontSize: 13, fontWeight: '800', color: colors.ink, flex: 1 },
  specStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  specStatusText: { fontSize: 11, fontWeight: '800' },
  specCompareCols: { flexDirection: 'row', gap: 8 },
  specCompareBox: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  specCompareCap: { fontSize: 10, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  specCompareVal: { fontSize: 12.5, fontWeight: '700', color: colors.ink, marginTop: 2 },
  specCheckNote: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  redFlagCard: { backgroundColor: '#fff1f2', borderColor: '#fecdd3' },
  tipsCard: { backgroundColor: '#eef2ff', borderColor: '#c7d2fe' },
  bulletDanger: { fontSize: 13, color: '#9f1239', lineHeight: 19 },
  bulletTip: { fontSize: 13, color: '#312e81', lineHeight: 19 },
  sourceLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  sourceLinkText: { flex: 1, fontSize: 12.5, color: '#4f46e5', fontWeight: '600' },
  googleLinksRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  googleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    paddingVertical: 8,
    backgroundColor: colors.bg,
  },
  googleBtnText: { fontSize: 12, fontWeight: '700', color: colors.ink },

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
