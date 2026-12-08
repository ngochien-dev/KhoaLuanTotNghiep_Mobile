import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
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
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cartApi,
  chatApi,
  favoriteApi,
  listingApi,
  notificationApi,
  type CategoryItem,
  type ListingSummary,
} from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useCompareStore } from '../stores/compareStore';
import ListingCard from '../components/ListingCard';
import ServerUrlModal from '../components/ServerUrlModal';
import type { MainTabParamList, RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage } from '../utils/format';

type HomeNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'HomeTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

const SORT_OPTIONS = [
  { key: 'newest', label: 'Mới nhất' },
  { key: 'price_asc', label: 'Giá tăng dần' },
  { key: 'price_desc', label: 'Giá giảm dần' },
];

const CONDITION_FILTERS = [
  { key: '', label: 'Tất cả tình trạng' },
  { key: 'NEW', label: 'Mới 100%' },
  { key: 'LIKE_NEW', label: 'Như mới' },
  { key: 'GOOD', label: 'Tốt' },
];

function flattenCategories(tree: CategoryItem[]): CategoryItem[] {
  const result: CategoryItem[] = [];
  for (const cat of tree) {
    result.push(cat);
    if (cat.children?.length) {
      for (const child of cat.children) {
        result.push(child);
      }
    }
  }
  return result;
}

const PAGE_SIZE = 20;

// Tính danh sách số trang hiển thị gọn (kèm dấu "..." nếu có nhiều trang)
function getVisiblePages(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const pages: Array<number | 'ellipsis'> = [0];
  const start = Math.max(1, currentPage - 1);
  const end = Math.min(totalPages - 2, currentPage + 1);
  if (start > 1) pages.push('ellipsis');
  for (let i = start; i <= end; i += 1) {
    pages.push(i);
  }
  if (end < totalPages - 2) pages.push('ellipsis');
  pages.push(totalPages - 1);
  return pages;
}

export default function HomeScreen() {
  const navigation = useNavigation<HomeNav>();
  const queryClient = useQueryClient();
  const flatListRef = useRef<FlatList<ListingSummary>>(null);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  const [searchInput, setSearchInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedCondition, setSelectedCondition] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('newest');
  const [page, setPage] = useState<number>(0);
  const [serverModalVisible, setServerModalVisible] = useState(false);

  // Quay về trang 1 khi người dùng đổi bộ lọc, từ khóa hoặc thứ tự sắp xếp
  useEffect(() => {
    setPage(0);
  }, [keyword, selectedCategory, selectedCondition, sortBy]);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await listingApi.getCategories();
      return flattenCategories(res.data ?? []);
    },
  });

  const listingsQuery = useQuery({
    queryKey: ['listings', keyword, selectedCategory, selectedCondition, sortBy, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const sortMapping =
        sortBy === 'price_asc'
          ? { sortBy: 'price', sortDirection: 'ASC' }
          : sortBy === 'price_desc'
            ? { sortBy: 'price', sortDirection: 'DESC' }
            : { sortBy: 'createdAt', sortDirection: 'DESC' };

      const params: Record<string, string | number | undefined> = {
        page,
        size: PAGE_SIZE,
        ...sortMapping,
      };
      if (keyword.trim()) params.search = keyword.trim();
      if (selectedCategory) params.categorySlug = selectedCategory;
      if (selectedCondition) params.conditions = selectedCondition;
      const res = await listingApi.getListings(params);
      const data = res.data;
      return {
        content: data?.content ?? [],
        totalElements: Number(data?.totalElements ?? data?.content?.length ?? 0),
        totalPages: Number(data?.totalPages ?? 0),
      };
    },
  });

  const cartCountQuery = useQuery({
    queryKey: ['cart-count', user?.id ?? 'guest'],
    enabled: isAuthenticated,
    staleTime: 20_000,
    queryFn: async () => Number((await cartApi.getCount()).data ?? 0),
  });
  const cartCount = cartCountQuery.data ?? 0;

  const notifUnreadQuery = useQuery({
    queryKey: ['notifications-unread', user?.id ?? 'guest'],
    enabled: isAuthenticated,
    staleTime: 25_000,
    queryFn: async () => Number((await notificationApi.getUnreadCount()).data?.unreadCount ?? 0),
  });
  const notifUnread = notifUnreadQuery.data ?? 0;

  const chatUnreadQuery = useQuery({
    queryKey: ['chat-unread', 'PERSONAL', user?.id ?? 'guest'],
    enabled: isAuthenticated,
    staleTime: 20_000,
    queryFn: async () => Number((await chatApi.getUnreadCount()).data ?? 0),
  });
  const chatUnread = chatUnreadQuery.data ?? 0;

  const compareItems = useCompareStore((s) => s.items);

  const favIdsQuery = useQuery({
    queryKey: ['favorite-ids', user?.id ?? 'guest'],
    enabled: isAuthenticated,
    queryFn: async () => {
      const res = await favoriteApi.getIds();
      return res.data ?? [];
    },
  });

  const favoriteSet = useMemo(() => new Set(favIdsQuery.data ?? []), [favIdsQuery.data]);

  const toggleFavMutation = useMutation({
    mutationFn: async (listingId: string) => {
      if (favoriteSet.has(listingId)) {
        await favoriteApi.remove(listingId);
      } else {
        await favoriteApi.add(listingId);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['favorite-ids'] });
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
    onError: (err) => {
      Alert.alert('Lỗi', extractErrorMessage(err));
    },
  });

  const handleToggleFavorite = (listingId: string) => {
    if (!isAuthenticated) {
      navigation.navigate('Auth', { initialMode: 'login' });
      return;
    }
    toggleFavMutation.mutate(listingId);
  };

  const categories = categoriesQuery.data ?? [];
  const listings = listingsQuery.data?.content ?? [];
  const totalElements = listingsQuery.data?.totalElements ?? listings.length;
  const totalPages = listingsQuery.data?.totalPages ?? (listings.length > 0 ? 1 : 0);

  // Chuyển trang danh sách sản phẩm và cuộn mượt lên đầu danh sách
  const handleSelectPage = (nextPage: number) => {
    if (nextPage < 0 || nextPage >= totalPages || nextPage === page) return;
    setPage(nextPage);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const gridListings = useMemo(() => {
    if (listings.length % 2 === 1) {
      return [...listings, { id: '__spacer__' } as ListingSummary];
    }
    return listings;
  }, [listings]);

  const renderHeader = () => (
    <View style={styles.headerBlock}>
      {/* Brand + Actions */}
      <View style={styles.brandRow}>
        <View style={styles.brandLeft}>
          <View style={styles.logoMark}>
            <Ionicons name="hardware-chip" size={18} color="#fff" />
          </View>
          <View>
            <Text style={styles.brandTitle}>TechMarket.AI</Text>
            <Text style={styles.brandSubtitle}>
              {isAuthenticated && user ? `Xin chào, ${user.fullName}` : 'Sàn linh kiện PC tích hợp AI'}
            </Text>
          </View>
        </View>
        <View style={styles.brandActions}>
          <TouchableOpacity
            style={styles.iconCircle}
            onPress={() => setServerModalVisible(true)}
            accessibilityLabel="Cấu hình API"
          >
            <Ionicons name="server-outline" size={17} color={colors.inkSoft} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconCircle}
            onPress={() =>
              isAuthenticated
                ? navigation.navigate('Notifications')
                : navigation.navigate('Auth', { initialMode: 'login' })
            }
            accessibilityLabel="Thông báo"
          >
            <Ionicons name="notifications-outline" size={18} color={colors.ink} />
            {notifUnread > 0 && (
              <View style={styles.cartBadge}>
                <Text style={styles.cartBadgeText}>{notifUnread > 99 ? '99+' : notifUnread}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconCircle}
            onPress={() =>
              isAuthenticated
                ? navigation.navigate('ChatList')
                : navigation.navigate('Auth', { initialMode: 'login' })
            }
            accessibilityLabel="Tin nhắn"
          >
            <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.ink} />
            {chatUnread > 0 && (
              <View style={styles.cartBadge}>
                <Text style={styles.cartBadgeText}>{chatUnread > 99 ? '99+' : chatUnread}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconCircle}
            onPress={() => navigation.navigate('Cart')}
            accessibilityLabel="Giỏ hàng"
          >
            <Ionicons name="cart-outline" size={18} color={colors.ink} />
            {cartCount > 0 && (
              <View style={styles.cartBadge}>
                <Text style={styles.cartBadgeText}>{cartCount > 99 ? '99+' : cartCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Search bar */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={searchInput}
          onChangeText={setSearchInput}
          onSubmitEditing={() => setKeyword(searchInput)}
          returnKeyType="search"
          placeholder="Tìm RTX 4060, Ryzen 5, Laptop, Màn hình..."
          placeholderTextColor={colors.mutedLight}
          style={styles.searchInput}
        />
        {searchInput.length > 0 && (
          <TouchableOpacity
            onPress={() => {
              setSearchInput('');
              setKeyword('');
            }}
          >
            <Ionicons name="close-circle" size={18} color={colors.mutedLight} />
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.searchBtn} onPress={() => setKeyword(searchInput)}>
          <Text style={styles.searchBtnText}>Tìm</Text>
        </TouchableOpacity>
      </View>

      {/* AI + PC Builder Quick Banner Cards */}
      <View style={styles.quickCardsRow}>
        <TouchableOpacity
          style={styles.aiCard}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('AiAssistant')}
        >
          <View style={styles.aiIconBox}>
            <Ionicons name="sparkles" size={18} color={colors.lavenderText} />
          </View>
          <Text style={styles.aiCardTitle}>Trợ lý AI gợi ý</Text>
          <Text style={styles.aiCardDesc}>Tư vấn theo nhu cầu & ngân sách</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.builderCard}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('PcBuilderTab')}
        >
          <View style={styles.builderIconBox}>
            <Ionicons name="construct-outline" size={18} color="#fff" />
          </View>
          <Text style={styles.builderCardTitle}>Tự Build PC</Text>
          <Text style={styles.builderCardDesc}>Lọc linh kiện tương thích tự động</Text>
        </TouchableOpacity>
      </View>

      {/* Secondary Quick Shortcuts: Post, Shops, Compare */}
      <View style={styles.shortcutsRow}>
        <TouchableOpacity
          style={styles.shortcutPill}
          onPress={() =>
            isAuthenticated
              ? navigation.navigate('CreateListing')
              : navigation.navigate('Auth', { initialMode: 'login' })
          }
        >
          <Ionicons name="add-circle-outline" size={15} color={colors.primary} />
          <Text style={styles.shortcutText}>Đăng tin</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.shortcutPill}
          onPress={() => navigation.navigate('Shops')}
        >
          <Ionicons name="storefront-outline" size={15} color={colors.lavenderText} />
          <Text style={styles.shortcutText}>Cửa hàng</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.shortcutPill}
          onPress={() => navigation.navigate('Compare')}
        >
          <Ionicons name="git-compare-outline" size={15} color={colors.cyan} />
          <Text style={styles.shortcutText}>
            So sánh{compareItems.length > 0 ? ` (${compareItems.length})` : ''}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Categories horizontal pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        <TouchableOpacity
          style={[styles.chip, !selectedCategory && styles.chipActive]}
          onPress={() => setSelectedCategory('')}
        >
          <Text style={[styles.chipText, !selectedCategory && styles.chipTextActive]}>Tất cả</Text>
        </TouchableOpacity>
        {categories.slice(0, 14).map((cat) => {
          const active = selectedCategory === cat.slug;
          return (
            <TouchableOpacity
              key={cat.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setSelectedCategory(active ? '' : cat.slug)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat.name}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Sort & Condition row */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {SORT_OPTIONS.map((opt) => {
          const active = sortBy === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[styles.filterPill, active && styles.filterPillActive]}
              onPress={() => setSortBy(opt.key)}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
        <View style={styles.dividerVert} />
        {CONDITION_FILTERS.map((opt) => {
          const active = selectedCondition === opt.key;
          return (
            <TouchableOpacity
              key={opt.key || 'all-cond'}
              style={[styles.filterPill, active && styles.filterPillActive]}
              onPress={() => setSelectedCondition(opt.key)}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          {keyword ? `Kết quả cho "${keyword}"` : 'Sản phẩm đang bán'}
        </Text>
        <Text style={styles.sectionCount}>
          {totalPages > 1
            ? `${totalElements} tin · Trang ${page + 1}/${totalPages}`
            : `${totalElements} tin`}
        </Text>
      </View>
    </View>
  );

  // Thanh phân trang có đánh số (Trang 1, 2, 3...) ở cuối danh sách sản phẩm
  const renderFooter = () => {
    if (totalPages <= 1) return null;
    const visiblePages = getVisiblePages(page, totalPages);
    const rangeStart = page * PAGE_SIZE + 1;
    const rangeEnd = Math.min((page + 1) * PAGE_SIZE, totalElements);

    return (
      <View style={styles.paginationCard}>
        <View style={styles.paginationRow}>
          <TouchableOpacity
            style={[styles.pageNavBtn, page === 0 && styles.pageNavBtnDisabled]}
            disabled={page === 0}
            onPress={() => handleSelectPage(page - 1)}
            accessibilityLabel="Trang trước"
          >
            <Ionicons
              name="chevron-back"
              size={16}
              color={page === 0 ? colors.mutedLight : colors.ink}
            />
          </TouchableOpacity>

          <View style={styles.pageNumbersRow}>
            {visiblePages.map((p, idx) =>
              p === 'ellipsis' ? (
                <Text key={`ellipsis-${idx}`} style={styles.pageEllipsis}>
                  …
                </Text>
              ) : (
                <TouchableOpacity
                  key={`page-${p}`}
                  style={[styles.pageBtn, p === page && styles.pageBtnActive]}
                  onPress={() => handleSelectPage(p)}
                >
                  <Text style={[styles.pageBtnText, p === page && styles.pageBtnTextActive]}>
                    {p + 1}
                  </Text>
                </TouchableOpacity>
              ),
            )}
          </View>

          <TouchableOpacity
            style={[styles.pageNavBtn, page >= totalPages - 1 && styles.pageNavBtnDisabled]}
            disabled={page >= totalPages - 1}
            onPress={() => handleSelectPage(page + 1)}
            accessibilityLabel="Trang sau"
          >
            <Ionicons
              name="chevron-forward"
              size={16}
              color={page >= totalPages - 1 ? colors.mutedLight : colors.ink}
            />
          </TouchableOpacity>
        </View>

        <View style={styles.paginationMetaRow}>
          <Text style={styles.paginationMeta}>
            Hiển thị {rangeStart}–{rangeEnd} trong {totalElements} sản phẩm
          </Text>
          {listingsQuery.isFetching && !listingsQuery.isPending ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList<ListingSummary>
        ref={flatListRef}
        data={gridListings}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={[
          styles.listContent,
          compareItems.length > 0 && { paddingBottom: 132 },
        ]}
        ListHeaderComponent={renderHeader}
        ListFooterComponent={renderFooter}
        refreshControl={
          <RefreshControl
            refreshing={listingsQuery.isRefetching}
            onRefresh={() => {
              void listingsQuery.refetch();
              void categoriesQuery.refetch();
            }}
          />
        }
        renderItem={({ item }) =>
          item.id === '__spacer__' ? (
            <View style={{ flex: 1 }} />
          ) : (
            <ListingCard
              item={item}
              isFavorite={favoriteSet.has(item.id)}
              onToggleFavorite={() => handleToggleFavorite(item.id)}
              onPress={() => navigation.navigate('ListingDetail', { listingId: item.id })}
            />
          )
        }
        ListEmptyComponent={
          listingsQuery.isPending ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.emptyText}>Đang tải sản phẩm...</Text>
            </View>
          ) : listingsQuery.isError ? (
            <View style={styles.centerBox}>
              <Ionicons name="cloud-offline-outline" size={40} color={colors.muted} />
              <Text style={styles.errorTitle}>Không kết nối được Backend</Text>
              <Text style={styles.emptyText}>{extractErrorMessage(listingsQuery.error)}</Text>
              <View style={styles.errorActions}>
                <TouchableOpacity
                  style={styles.retryBtn}
                  onPress={() => void listingsQuery.refetch()}
                >
                  <Text style={styles.retryBtnText}>Thử lại</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.configBtn}
                  onPress={() => setServerModalVisible(true)}
                >
                  <Text style={styles.configBtnText}>Đổi IP máy chủ</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.centerBox}>
              <Ionicons name="search-outline" size={38} color={colors.mutedLight} />
              <Text style={styles.emptyText}>Không tìm thấy sản phẩm phù hợp.</Text>
            </View>
          )
        }
      />

      {compareItems.length > 0 && (
        <TouchableOpacity
          style={styles.floatingCompare}
          onPress={() => navigation.navigate('Compare')}
        >
          <Ionicons name="git-compare" size={16} color="#fff" />
          <Text style={styles.floatingCompareText}>
            Đang chọn {compareItems.length}/3 sản phẩm để so sánh · Xem ngay
          </Text>
        </TouchableOpacity>
      )}

      <ServerUrlModal
        visible={serverModalVisible}
        onClose={() => setServerModalVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  listContent: { paddingBottom: 92 },
  headerBlock: { paddingHorizontal: 14, paddingTop: 10, gap: 12 },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoMark: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
  brandSubtitle: { fontSize: 11, color: colors.muted },
  brandActions: { flexDirection: 'row', gap: 8 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cartBadge: {
    position: 'absolute',
    right: -4,
    top: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  cartBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.ink,
    paddingVertical: 4,
  },
  searchBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  searchBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  quickCardsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  aiCard: {
    flex: 1,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    padding: 12,
  },
  aiIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  aiCardTitle: { fontSize: 14, fontWeight: '800', color: colors.lavenderText },
  aiCardDesc: { fontSize: 11, color: colors.lavenderText, opacity: 0.8, marginTop: 2 },
  builderCard: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    padding: 12,
  },
  builderIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  builderCardTitle: { fontSize: 14, fontWeight: '800', color: '#fff' },
  builderCardDesc: { fontSize: 11, color: '#cbd5e1', marginTop: 2 },
  chipsRow: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  chipTextActive: { color: '#fff' },
  filterRow: { gap: 6, alignItems: 'center' },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  filterPillActive: {
    backgroundColor: colors.lavenderBg,
  },
  filterText: { fontSize: 11, fontWeight: '600', color: colors.muted },
  filterTextActive: { color: colors.lavenderText },
  dividerVert: { width: 1, height: 16, backgroundColor: colors.borderStrong, marginHorizontal: 4 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  sectionCount: { fontSize: 12, color: colors.muted },
  gridRow: {
    paddingHorizontal: 14,
    gap: 10,
    marginBottom: 10,
  },
  centerBox: {
    padding: 36,
    alignItems: 'center',
    gap: 10,
  },
  errorTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
  errorActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  configBtn: {
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  configBtnText: { color: colors.lavenderText, fontSize: 13, fontWeight: '700' },
  shortcutsRow: { flexDirection: 'row', gap: 8 },
  shortcutPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 9,
  },
  shortcutText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  floatingCompare: {
    position: 'absolute',
    left: 14,
    right: 102,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingVertical: 11,
    paddingHorizontal: 14,
    elevation: 4,
  },
  floatingCompareText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  paginationCard: {
    marginHorizontal: 14,
    marginTop: 8,
    marginBottom: 4,
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  pageNumbersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flex: 1,
  },
  pageNavBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageNavBtnDisabled: {
    opacity: 0.45,
  },
  pageBtn: {
    minWidth: 34,
    height: 34,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pageBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.inkSoft,
  },
  pageBtnTextActive: {
    color: '#fff',
  },
  pageEllipsis: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.mutedLight,
    paddingHorizontal: 2,
  },
  paginationMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  paginationMeta: {
    fontSize: 11,
    color: colors.muted,
    textAlign: 'center',
  },
});
