import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { listingApi, reviewApi, shopApi, type ListingSummary } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import ListingCard from '../components/ListingCard';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { formatDateTime } from '../utils/format';

export default function ShopDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'ShopDetail'>>();
  const { shopId } = route.params;
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isOwnShop = Boolean(user?.id && user.id === shopId);

  const [tab, setTab] = useState<'listings' | 'reviews'>('listings');

  const shopQuery = useQuery({
    queryKey: ['shop-detail', shopId],
    queryFn: async () => (await shopApi.getShop(shopId)).data,
  });

  const listingsQuery = useQuery({
    queryKey: ['shop-listings', shopId],
    queryFn: async () =>
      (
        await listingApi.getListings({
          sellerId: shopId,
          listingScope: 'SHOP',
          page: 0,
          size: 30,
        })
      ).data?.content ?? [],
  });

  const ratingQuery = useQuery({
    queryKey: ['shop-rating', shopId],
    queryFn: async () => (await reviewApi.getSellerRating(shopId, 'SHOP')).data,
  });

  const reviewsQuery = useQuery({
    queryKey: ['shop-reviews', shopId],
    enabled: tab === 'reviews',
    queryFn: async () => (await reviewApi.getSellerReviews(shopId, 'SHOP')).data?.content ?? [],
  });

  const shop = shopQuery.data;
  const rawListings = listingsQuery.data ?? [];
  const gridListings = useMemo(() => {
    if (rawListings.length % 2 === 1) {
      return [...rawListings, { id: '__spacer__' } as ListingSummary];
    }
    return rawListings;
  }, [rawListings]);

  const avgRating = ratingQuery.data?.averageRating ?? ratingQuery.data?.average ?? 0;
  const totalReviews = ratingQuery.data?.totalReviews ?? ratingQuery.data?.count ?? 0;
  const phone = shop?.contactPhone || shop?.phone;

  const renderHeader = () => {
    if (!shop) return null;
    return (
      <View style={styles.headerWrap}>
        {/* Clean card with top lavender accent strip */}
        <View style={styles.heroCard}>
          <View style={styles.accentStrip} />
          <View style={styles.heroBody}>
            <View style={styles.shopTopRow}>
              {shop.avatarUrl ? (
                <Image source={{ uri: shop.avatarUrl }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Text style={styles.avatarText}>
                    {(shop.shopName || 'S').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.shopName}>{shop.shopName}</Text>
                <View style={styles.badgeRow}>
                  <View style={styles.verifiedBadge}>
                    <Ionicons name="shield-checkmark" size={11} color={colors.sageText} />
                    <Text style={styles.verifiedText}>Cửa hàng đã duyệt</Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Stats */}
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>
                  {totalReviews > 0 ? `${avgRating.toFixed(1)} ★` : 'Chưa có'}
                </Text>
                <Text style={styles.statLabel}>{totalReviews} đánh giá</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{rawListings.length}</Text>
                <Text style={styles.statLabel}>Sản phẩm đang bán</Text>
              </View>
            </View>

            {/* Contact Info */}
            {(phone || shop.addressDetail) && (
              <View style={styles.infoBox}>
                {phone ? (
                  <TouchableOpacity
                    style={styles.infoRow}
                    onPress={() => void Linking.openURL(`tel:${phone}`)}
                  >
                    <Ionicons name="call-outline" size={15} color={colors.inkSoft} />
                    <Text style={styles.infoText}>{phone}</Text>
                  </TouchableOpacity>
                ) : null}
                {shop.addressDetail ? (
                  <View style={styles.infoRow}>
                    <Ionicons name="location-outline" size={15} color={colors.inkSoft} />
                    <Text style={styles.infoText}>{shop.addressDetail}</Text>
                  </View>
                ) : null}
              </View>
            )}

            {shop.description || shop.bio ? (
              <Text style={styles.bioText}>{shop.description || shop.bio}</Text>
            ) : null}

            {/* Action buttons */}
            <View style={styles.actionRow}>
              {isOwnShop ? (
                <>
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => navigation.navigate('CreateListing', { defaultScope: 'SHOP' })}
                  >
                    <Ionicons name="add" size={16} color="#fff" />
                    <Text style={styles.primaryBtnText}>Đăng sản phẩm</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.lavenderBtn}
                    onPress={() => navigation.navigate('SellerCenter')}
                  >
                    <Ionicons name="storefront-outline" size={15} color={colors.lavenderText} />
                    <Text style={styles.lavenderBtnText}>Kênh Cửa hàng</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => {
                    if (!isAuthenticated) {
                      navigation.navigate('Auth', { initialMode: 'login' });
                      return;
                    }
                    navigation.navigate('ChatRoom', {
                      partnerId: shop.id,
                      partnerScope: 'SHOP',
                      partnerName: shop.shopName,
                    });
                  }}
                >
                  <Ionicons name="chatbubble-ellipses-outline" size={16} color="#fff" />
                  <Text style={styles.primaryBtnText}>Nhắn tin cho cửa hàng</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        {/* Tabs */}
        <View style={styles.tabsRow}>
          <TouchableOpacity
            style={[styles.tabBtn, tab === 'listings' && styles.tabBtnActive]}
            onPress={() => setTab('listings')}
          >
            <Text style={[styles.tabText, tab === 'listings' && styles.tabTextActive]}>
              Sản phẩm ({rawListings.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, tab === 'reviews' && styles.tabBtnActive]}
            onPress={() => setTab('reviews')}
          >
            <Text style={[styles.tabText, tab === 'reviews' && styles.tabTextActive]}>
              Đánh giá ({totalReviews})
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle} numberOfLines={1}>
          {shop?.shopName || 'Gian hàng'}
        </Text>
        <View style={{ width: 36 }} />
      </View>

      {shopQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : tab === 'listings' ? (
        <FlatList<ListingSummary>
          key="shop-listings-grid"
          data={gridListings}
          keyExtractor={(i) => i.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={
            <Text style={styles.emptyText}>Cửa hàng hiện chưa có sản phẩm nào đang bán.</Text>
          }
          renderItem={({ item }) =>
            item.id === '__spacer__' ? (
              <View style={{ flex: 1 }} />
            ) : (
              <ListingCard
                item={item}
                onPress={() => navigation.navigate('ListingDetail', { listingId: item.id })}
              />
            )
          }
        />
      ) : (
        <FlatList
          key="shop-reviews-list"
          data={reviewsQuery.data ?? []}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={
            <Text style={styles.emptyText}>Cửa hàng chưa có đánh giá nào.</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.reviewCard}>
              <View style={styles.reviewTop}>
                <Text style={styles.reviewerName}>
                  {item.reviewerFullName || item.reviewerName || 'Người mua'}
                </Text>
                <Text style={styles.reviewStars}>{'★'.repeat(Math.max(1, item.rating))}</Text>
              </View>
              {item.comment ? <Text style={styles.reviewComment}>{item.comment}</Text> : null}
              <Text style={styles.reviewDate}>{formatDateTime(item.createdAt)}</Text>
            </View>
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
  topTitle: { fontSize: 15, fontWeight: '800', color: colors.ink, flex: 1, textAlign: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingBottom: 28 },
  headerWrap: { padding: 14, gap: 12 },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  accentStrip: { height: 6, backgroundColor: colors.lavenderText },
  heroBody: { padding: 16, gap: 12 },
  shopTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 58, height: 58, borderRadius: 16 },
  avatarFallback: {
    backgroundColor: colors.lavenderBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 22, fontWeight: '800', color: colors.lavenderText },
  shopName: { fontSize: 18, fontWeight: '800', color: colors.ink },
  badgeRow: { flexDirection: 'row', marginTop: 4 },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.sageBg,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  verifiedText: { fontSize: 11, fontWeight: '700', color: colors.sageText },
  statsRow: { flexDirection: 'row', gap: 10 },
  statBox: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
  },
  statVal: { fontSize: 15, fontWeight: '800', color: colors.ink },
  statLabel: { fontSize: 11, color: colors.muted, marginTop: 2 },
  infoBox: { gap: 6 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  infoText: { fontSize: 13, color: colors.inkSoft, flex: 1 },
  bioText: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  actionRow: { flexDirection: 'row', gap: 8 },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 11,
  },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  lavenderBtn: {
    flex: 1,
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
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  tabBtn: { flex: 1, paddingVertical: 10, alignItems: 'center' },
  tabBtnActive: { borderBottomWidth: 2, borderColor: colors.primary },
  tabText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  tabTextActive: { color: colors.ink, fontWeight: '800' },
  gridRow: { paddingHorizontal: 14, gap: 10, marginBottom: 10 },
  emptyText: { textAlign: 'center', color: colors.muted, paddingVertical: 28, fontSize: 13 },
  reviewCard: {
    marginHorizontal: 14,
    marginBottom: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 13,
    gap: 5,
  },
  reviewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewerName: { fontSize: 13, fontWeight: '700', color: colors.ink },
  reviewStars: { fontSize: 13, color: colors.warning },
  reviewComment: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  reviewDate: { fontSize: 11, color: colors.mutedLight },
});
