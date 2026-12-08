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
  { key: 'price_asc', label: 'Giá tăng' },
  { key: 'price_desc', label: 'Giá giảm' },
];

const CONDITION_FILTERS = [
  { key: '', label: 'Tất cả' },
  { key: 'NEW', label: 'Mới 100%' },
  { key: 'LIKE_NEW', label: 'Như mới' },
  { key: 'GOOD', label: 'Tốt' },
];

const PAGE_SIZE = 20;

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

// Chọn icon trực quan theo tên/slug danh mục sản phẩm
function getCategoryIcon(cat: CategoryItem): keyof typeof Ionicons.glyphMap {
  const key = `${cat.slug} ${cat.name}`.toLowerCase();
  if (key.includes('laptop')) return 'laptop-outline';
  if (key.includes('man-hinh') || key.includes('màn hình') || key.includes('monitor')) {
    return 'desktop-outline';
  }
  if (key.includes('vga') || key.includes('gpu') || key.includes('card')) {
    return 'videocam-outline';
  }
  if (key.includes('cpu') || key.includes('chip') || key.includes('linh-kien') || key.includes('linh kiện')) {
    return 'hardware-chip-outline';
  }
  if (key.includes('ban-phim') || key.includes('chuot') || key.includes('ngoai-vi') || key.includes('ngoại vi')) {
    return 'game-controller-outline';
  }
  if (key.includes('mang') || key.includes('wifi') || key.includes('router')) {
    return 'wifi-outline';
  }
  if (key.includes('pc') || key.includes('bo')) return 'cube-outline';
  return 'pricetag-outline';
}

// Tính danh sách số trang hiển thị gọn (kèm dấu "…" nếu có nhiều trang)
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

  const hasActiveFilters = Boolean(
    keyword.trim() || selectedCategory || selectedCondition || sortBy !== 'newest',
  );

  const handleClearFilters = () => {
    setSearchInput('');
    setKeyword('');
    setSelectedCategory('');
    setSelectedCondition('');
    setSortBy('newest');
    setPage(0);
  };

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

  // Phần điều hướng nhanh, danh mục & bộ lọc đặt gọn trong đầu danh sách cuộn
  const renderListHeader = () => (
    <View style={styles.listHeaderBlock}>
      {/* Lối tắt tiện ích tinh gọn: Đăng tin · Cửa hàng · So sánh */}
      <View style={styles.shortcutsRow}>
        <TouchableOpacity
          style={styles.shortcutCard}
          activeOpacity={0.85}
          onPress={() =>
            isAuthenticated
              ? navigation.navigate('CreateListing')
              : navigation.navigate('Auth', { initialMode: 'login' })
          }
        >
          <View style={[styles.shortcutIconWrap, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="add-circle" size={17} color={colors.primary} />
          </View>
          <Text style={styles.shortcutText} numberOfLines={1}>
            Đăng tin
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.shortcutCard}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('Shops')}
        >
          <View style={[styles.shortcutIconWrap, { backgroundColor: colors.lavenderBg }]}>
            <Ionicons name="storefront" size={16} color={colors.lavenderText} />
          </View>
          <Text style={styles.shortcutText} numberOfLines={1}>
            Cửa hàng
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.shortcutCard}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('Compare')}
        >
          <View style={[styles.shortcutIconWrap, { backgroundColor: colors.cyanBg }]}>
            <Ionicons name="git-compare" size={16} color={colors.cyan} />
          </View>
          <Text style={styles.shortcutText} numberOfLines={1}>
            So sánh{compareItems.length > 0 ? ` (${compareItems.length})` : ''}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Danh mục ngang kèm icon */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        <TouchableOpacity
          style={[styles.chip, !selectedCategory && styles.chipActive]}
          onPress={() => setSelectedCategory('')}
        >
          <Ionicons
            name="grid-outline"
            size={13}
            color={!selectedCategory ? '#fff' : colors.inkSoft}
          />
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
              <Ionicons
                name={getCategoryIcon(cat)}
                size={13}
                color={active ? '#fff' : colors.inkSoft}
              />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat.name}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Thanh sắp xếp & lọc tình trạng gọn gàng */}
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
        {hasActiveFilters ? (
          <TouchableOpacity style={styles.clearFilterPill} onPress={handleClearFilters}>
            <Ionicons name="refresh-outline" size={12} color={colors.danger} />
            <Text style={styles.clearFilterText}>Xóa lọc</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      {/* Tiêu đề danh sách sản phẩm */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleWrap}>
          <View style={styles.sectionDot} />
          <Text style={styles.sectionTitle} numberOfLines={1}>
            {keyword ? `Kết quả cho "${keyword}"` : 'Sản phẩm đang bán'}
          </Text>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.sectionCount}>
            {totalPages > 1
              ? `${totalElements} tin · Tr.${page + 1}/${totalPages}`
              : `${totalElements} tin`}
          </Text>
        </View>
      </View>
    </View>
  );

  // Thanh phân trang có đánh số (Trang 1, 2, 3...) ở cuối danh sách sản phẩm
  const renderFooter = () => {
    if (totalPages <= 1) return undefined;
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
      {/* Thanh thương hiệu & tìm kiếm cố định phía trên — giữ bàn phím ổn định tuyệt đối khi gõ */}
      <View style={styles.stickyHeader}>
        <View style={styles.brandRow}>
          <View style={styles.brandLeft}>
            <View style={styles.logoMark}>
              <Ionicons name="hardware-chip" size={17} color="#fff" />
            </View>
            <View>
              <View style={styles.brandNameRow}>
                <Text style={styles.brandTitle}>TechMarket</Text>
                <Text style={styles.brandAi}>.AI</Text>
              </View>
              <Text style={styles.brandSubtitle} numberOfLines={1}>
                {isAuthenticated && user
                  ? `Xin chào, ${user.fullName}`
                  : 'Sàn linh kiện PC & Laptop'}
              </Text>
            </View>
          </View>

          <View style={styles.brandActions}>
            <TouchableOpacity
              style={styles.iconCircle}
              onPress={() => setServerModalVisible(true)}
              accessibilityLabel="Cấu hình API"
            >
              <Ionicons name="server-outline" size={16} color={colors.inkSoft} />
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
              <Ionicons name="notifications-outline" size={17} color={colors.ink} />
              {notifUnread > 0 && (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>
                    {notifUnread > 99 ? '99+' : notifUnread}
                  </Text>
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
              <Ionicons name="chatbubble-ellipses-outline" size={17} color={colors.ink} />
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
              <Ionicons name="cart-outline" size={17} color={colors.ink} />
              {cartCount > 0 && (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{cartCount > 99 ? '99+' : cartCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Thanh tìm kiếm cố định */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={17} color={colors.muted} />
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
      </View>

      <FlatList<ListingSummary>
        ref={flatListRef}
        data={gridListings}
        keyExtractor={(item) => item.id}
        numColumns={2}
        keyboardShouldPersistTaps="handled"
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={[
          styles.listContent,
          compareItems.length > 0 && { paddingBottom: 132 },
        ]}
        ListHeaderComponent={renderListHeader()}
        ListFooterComponent={renderFooter()}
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
              {hasActiveFilters ? (
                <TouchableOpacity style={styles.retryBtn} onPress={handleClearFilters}>
                  <Text style={styles.retryBtnText}>Xem lại tất cả sản phẩm</Text>
                </TouchableOpacity>
              ) : null}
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
          <Text style={styles.floatingCompareText} numberOfLines={1}>
            So sánh ({compareItems.length}/3) · Xem ngay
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
  stickyHeader: {
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 11,
    gap: 10,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandNameRow: { flexDirection: 'row', alignItems: 'baseline' },
  brandTitle: { fontSize: 16.5, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  brandAi: { fontSize: 16.5, fontWeight: '800', color: colors.lavenderText, letterSpacing: -0.3 },
  brandSubtitle: { fontSize: 11, color: colors.muted, marginTop: 1 },
  brandActions: { flexDirection: 'row', gap: 7 },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.bg,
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
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  cartBadgeText: {
    color: '#fff',
    fontSize: 9.5,
    fontWeight: '800',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingLeft: 13,
    paddingRight: 5,
    paddingVertical: 5,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: colors.ink,
    paddingVertical: 4,
  },
  searchBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  searchBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  listContent: { paddingBottom: 92 },
  listHeaderBlock: {
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 10,
  },
  shortcutsRow: { flexDirection: 'row', gap: 9 },
  shortcutCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 9,
    paddingHorizontal: 8,
    elevation: 1,
  },
  shortcutIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutText: { fontSize: 12.5, fontWeight: '700', color: colors.ink },
  chipsRow: { gap: 7, paddingVertical: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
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
  chipTextActive: { color: '#fff', fontWeight: '700' },
  filterRow: { gap: 6, alignItems: 'center' },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  filterPillActive: {
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
  },
  filterText: { fontSize: 11, fontWeight: '600', color: colors.muted },
  filterTextActive: { color: colors.lavenderText, fontWeight: '700' },
  clearFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.dangerBg,
  },
  clearFilterText: { fontSize: 11, fontWeight: '700', color: colors.danger },
  dividerVert: { width: 1, height: 14, backgroundColor: colors.borderStrong, marginHorizontal: 3 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    marginBottom: 8,
    gap: 8,
  },
  sectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  sectionDot: {
    width: 4,
    height: 16,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  sectionTitle: { fontSize: 15.5, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  countBadge: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  sectionCount: { fontSize: 11, fontWeight: '700', color: colors.muted },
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
