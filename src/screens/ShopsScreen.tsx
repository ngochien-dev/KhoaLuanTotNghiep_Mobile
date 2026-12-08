import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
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
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { shopApi, type ShopData } from '../services/api';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';

const SHOPS_PAGE_SIZE = 20;

// Định dạng tháng/năm hoạt động ngắn gọn cho thẻ cửa hàng
function formatJoinedMonth(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `Từ ${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export default function ShopsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(0);

  // Quay về trang 1 khi thay đổi từ khóa tìm kiếm cửa hàng
  useEffect(() => {
    setPage(0);
  }, [keyword]);

  const shopsQuery = useQuery({
    queryKey: ['shops-list', keyword, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await shopApi.getShops(keyword.trim(), page, SHOPS_PAGE_SIZE);
      const data = res.data;
      return {
        content: data?.content ?? [],
        totalElements: Number(data?.totalElements ?? data?.content?.length ?? 0),
        totalPages: Number(data?.totalPages ?? 0),
      };
    },
  });

  const shops = shopsQuery.data?.content ?? [];
  const totalElements = shopsQuery.data?.totalElements ?? shops.length;
  const totalPages = shopsQuery.data?.totalPages ?? 0;

  // Hiển thị thông tin thẻ gian hàng sinh động với đánh giá, số sản phẩm & liên hệ
  const renderShopCard = ({ item }: { item: ShopData }) => {
    const desc = (item.description || item.bio || '').trim();
    const phone = item.contactPhone || item.phone;
    const productCount = item.activeListingCount ?? item.totalProducts;
    const reviewCount = item.reviewCount ?? item.totalReviews ?? 0;
    const avgRating = item.averageRating ?? 0;
    const joinedLabel = formatJoinedMonth(item.createdAt);

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.86}
        onPress={() => navigation.navigate('ShopDetail', { shopId: item.id })}
      >
        <View style={styles.cardAccentStrip} />

        <View style={styles.cardBody}>
          {/* Header: Avatar + tên cửa hàng + huy hiệu đã duyệt */}
          <View style={styles.cardTopRow}>
            {item.avatarUrl ? (
              <Image source={{ uri: item.avatarUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarText}>
                  {(item.shopName || 'S').charAt(0).toUpperCase()}
                </Text>
              </View>
            )}

            <View style={styles.cardTitleCol}>
              <Text style={styles.shopName} numberOfLines={1}>
                {item.shopName}
              </Text>

              <View style={styles.badgeRow}>
                <View style={styles.verifiedBadge}>
                  <Ionicons name="shield-checkmark" size={11} color={colors.sageText} />
                  <Text style={styles.verifiedText}>Cửa hàng đã duyệt</Text>
                </View>
                {joinedLabel ? <Text style={styles.joinedText}>{joinedLabel}</Text> : null}
              </View>

              {item.ownerFullName ? (
                <Text style={styles.ownerText} numberOfLines={1}>
                  Chủ gian hàng: {item.ownerFullName}
                </Text>
              ) : null}
            </View>
          </View>

          {/* Mô tả ngắn */}
          {desc ? (
            <Text style={styles.desc} numberOfLines={2}>
              {desc}
            </Text>
          ) : null}

          {/* Các chỉ số uy tín: Đánh giá & Sản phẩm đang bán */}
          <View style={styles.metricsRow}>
            <View style={styles.metricPill}>
              <Ionicons name="star" size={13} color={colors.warning} />
              <Text style={styles.metricValue}>
                {reviewCount > 0 ? avgRating.toFixed(1) : 'Mới'}
              </Text>
              <Text style={styles.metricLabel}>
                {reviewCount > 0 ? `(${reviewCount} đánh giá)` : 'Chưa có đánh giá'}
              </Text>
            </View>

            {typeof productCount === 'number' ? (
              <View style={styles.metricPill}>
                <Ionicons name="cube-outline" size={13} color={colors.lavenderText} />
                <Text style={styles.metricValue}>{productCount}</Text>
                <Text style={styles.metricLabel}>sản phẩm</Text>
              </View>
            ) : null}
          </View>

          {/* Thông tin liên hệ & địa chỉ */}
          {(phone || item.addressDetail) && (
            <View style={styles.contactBox}>
              {phone ? (
                <View style={styles.contactRow}>
                  <Ionicons name="call-outline" size={14} color={colors.inkSoft} />
                  <Text style={styles.contactText} numberOfLines={1}>
                    {phone}
                  </Text>
                </View>
              ) : null}
              {item.addressDetail ? (
                <View style={styles.contactRow}>
                  <Ionicons name="location-outline" size={14} color={colors.inkSoft} />
                  <Text style={styles.contactText} numberOfLines={1}>
                    {item.addressDetail}
                  </Text>
                </View>
              ) : null}
            </View>
          )}

          {/* Footer CTA */}
          <View style={styles.cardFooter}>
            <Text style={styles.cardFooterHint}>Xem sản phẩm & đánh giá gian hàng</Text>
            <View style={styles.visitPill}>
              <Text style={styles.visitPillText}>Xem gian hàng</Text>
              <Ionicons name="arrow-forward" size={12} color="#fff" />
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <View style={styles.topTitleWrap}>
          <Text style={styles.topTitle}>Cửa hàng TechMarket</Text>
          <Text style={styles.topSub}>
            {totalElements > 0 ? `${totalElements} gian hàng đối tác` : 'Gian hàng uy tín'}
          </Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      {/* Thanh tìm kiếm */}
      <View style={styles.searchSection}>
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={17} color={colors.muted} />
          <TextInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="Tìm tên cửa hàng, khu vực..."
            placeholderTextColor={colors.mutedLight}
            style={styles.searchInput}
          />
          {keyword.length > 0 && (
            <TouchableOpacity onPress={() => setKeyword('')}>
              <Ionicons name="close-circle" size={18} color={colors.mutedLight} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {shopsQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.emptyText}>Đang tải danh sách cửa hàng...</Text>
        </View>
      ) : (
        <FlatList<ShopData>
          data={shops}
          keyExtractor={(s) => s.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.bannerCard}>
              <View style={styles.bannerIcon}>
                <Ionicons name="storefront" size={18} color={colors.lavenderText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.bannerTitle}>Đối tác bán linh kiện đã kiểm duyệt</Text>
                <Text style={styles.bannerSub}>
                  Ghé gian hàng để xem đầy đủ sản phẩm đang bán, bảo hành và đánh giá thực tế.
                </Text>
              </View>
            </View>
          }
          ListFooterComponent={
            totalPages > 1 ? (
              <View style={styles.pagerRow}>
                <TouchableOpacity
                  style={[styles.pagerBtn, page === 0 && styles.pagerBtnDisabled]}
                  disabled={page === 0}
                  onPress={() => setPage((p) => Math.max(0, p - 1))}
                >
                  <Ionicons name="chevron-back" size={16} color={colors.ink} />
                  <Text style={styles.pagerBtnText}>Trang trước</Text>
                </TouchableOpacity>
                <Text style={styles.pagerInfo}>
                  Trang {page + 1}/{totalPages}
                </Text>
                <TouchableOpacity
                  style={[styles.pagerBtn, page >= totalPages - 1 && styles.pagerBtnDisabled]}
                  disabled={page >= totalPages - 1}
                  onPress={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                >
                  <Text style={styles.pagerBtnText}>Trang sau</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.ink} />
                </TouchableOpacity>
              </View>
            ) : undefined
          }
          refreshControl={
            <RefreshControl
              refreshing={shopsQuery.isRefetching}
              onRefresh={() => void shopsQuery.refetch()}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <View style={styles.emptyIcon}>
                <Ionicons name="storefront-outline" size={32} color={colors.mutedLight} />
              </View>
              <Text style={styles.emptyTitle}>Không tìm thấy cửa hàng nào</Text>
              <Text style={styles.emptyText}>
                {keyword
                  ? `Không có gian hàng khớp với "${keyword}". Thử từ khóa khác nhé.`
                  : 'Hiện chưa có gian hàng nào được kích hoạt.'}
              </Text>
            </View>
          }
          renderItem={renderShopCard}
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
  topTitleWrap: { alignItems: 'center' },
  topTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  topSub: { fontSize: 11, color: colors.muted, marginTop: 1 },
  searchSection: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.ink },
  list: { padding: 14, paddingTop: 8, gap: 12, paddingBottom: 32 },
  bannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 2,
  },
  bannerIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTitle: { fontSize: 13, fontWeight: '800', color: colors.lavenderText },
  bannerSub: { fontSize: 11, color: colors.lavenderText, opacity: 0.85, marginTop: 2, lineHeight: 16 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    elevation: 1,
  },
  cardAccentStrip: {
    height: 6,
    backgroundColor: colors.lavenderBorder,
  },
  cardBody: {
    padding: 14,
    gap: 10,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatarFallback: {
    backgroundColor: colors.lavenderBg,
    borderColor: colors.lavenderBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 22, fontWeight: '800', color: colors.lavenderText },
  cardTitleCol: { flex: 1, gap: 3 },
  shopName: { fontSize: 16, fontWeight: '800', color: colors.ink },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.sageBg,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  verifiedText: { fontSize: 10, fontWeight: '700', color: colors.sageText },
  joinedText: { fontSize: 11, color: colors.muted },
  ownerText: { fontSize: 11, color: colors.muted },
  desc: {
    fontSize: 13,
    color: colors.inkSoft,
    lineHeight: 18,
  },
  metricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metricValue: { fontSize: 12, fontWeight: '800', color: colors.ink },
  metricLabel: { fontSize: 11, color: colors.muted },
  contactBox: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 5,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  contactText: {
    flex: 1,
    fontSize: 12,
    color: colors.inkSoft,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  cardFooterHint: { fontSize: 11, color: colors.muted, flex: 1 },
  visitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  visitPillText: { fontSize: 11, fontWeight: '700', color: '#fff' },
  pagerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    padding: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pagerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  pagerBtnDisabled: { opacity: 0.45 },
  pagerBtnText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  pagerInfo: { fontSize: 12, fontWeight: '700', color: colors.muted },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
});
