import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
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

type SellerScopeFilter = '' | 'SHOP' | 'PERSONAL';

const SORT_OPTIONS = [
  { key: 'newest', label: 'Mới nhất' },
  { key: 'price_asc', label: 'Giá tăng dần' },
  { key: 'price_desc', label: 'Giá giảm dần' },
];

const CONDITION_OPTIONS = [
  { key: 'NEW', label: 'Mới 100%' },
  { key: 'LIKE_NEW', label: 'Như mới' },
  { key: 'GOOD', label: 'Tốt' },
  { key: 'FAIR', label: 'Khá' },
];

const SELLER_SCOPE_OPTIONS: Array<{ key: SellerScopeFilter; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { key: '', label: 'Tất cả', icon: 'apps-outline' },
  { key: 'SHOP', label: 'Cửa hàng đã duyệt', icon: 'storefront-outline' },
  { key: 'PERSONAL', label: 'Người bán cá nhân', icon: 'person-outline' },
];

const PRICE_PRESETS = [
  { label: 'Dưới 2tr', min: '', max: '2000000' },
  { label: '2 – 5tr', min: '2000000', max: '5000000' },
  { label: '5 – 15tr', min: '5000000', max: '15000000' },
  { label: '15 – 30tr', min: '15000000', max: '30000000' },
  { label: 'Trên 30tr', min: '30000000', max: '' },
];

const POPULAR_CITIES = [
  'Hồ Chí Minh',
  'Hà Nội',
  'Đà Nẵng',
  'Cần Thơ',
  'Hải Phòng',
  'Bình Dương',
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

// Định dạng gọn mức giá cho chip lọc đang kích hoạt (VD: 5000000 -> "5tr")
function formatShortVnd(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num >= 1_000_000) {
    const tr = num / 1_000_000;
    return `${Number.isInteger(tr) ? tr : tr.toFixed(1)}tr`;
  }
  if (num >= 1_000) return `${Math.round(num / 1_000)}k`;
  return `${num}đ`;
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

  // Bộ lọc đang áp dụng
  const [searchInput, setSearchInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedConditions, setSelectedConditions] = useState<string[]>([]);
  const [listingScope, setListingScope] = useState<SellerScopeFilter>('');
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('newest');
  const [page, setPage] = useState<number>(0);

  // Modal bộ lọc đầy đủ (dùng state nháp để người dùng chọn nhiều tiêu chí rồi bấm Áp dụng 1 lần)
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [draftConditions, setDraftConditions] = useState<string[]>([]);
  const [draftScope, setDraftScope] = useState<SellerScopeFilter>('');
  const [draftMinPrice, setDraftMinPrice] = useState<string>('');
  const [draftMaxPrice, setDraftMaxPrice] = useState<string>('');
  const [draftCity, setDraftCity] = useState<string>('');
  const [draftSortBy, setDraftSortBy] = useState<string>('newest');

  const [serverModalVisible, setServerModalVisible] = useState(false);

  const conditionsKey = selectedConditions.slice().sort().join(',');

  // Quay về trang 1 khi người dùng đổi bộ lọc, từ khóa hoặc thứ tự sắp xếp
  useEffect(() => {
    setPage(0);
  }, [keyword, selectedCategory, conditionsKey, listingScope, minPrice, maxPrice, city, sortBy]);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await listingApi.getCategories();
      return flattenCategories(res.data ?? []);
    },
  });

  const listingsQuery = useQuery({
    queryKey: [
      'listings',
      keyword,
      selectedCategory,
      conditionsKey,
      listingScope,
      minPrice,
      maxPrice,
      city,
      sortBy,
      page,
    ],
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
      if (selectedConditions.length > 0) params.conditions = selectedConditions.join(',');
      if (listingScope) params.listingScope = listingScope;
      if (minPrice.trim() && Number(minPrice) > 0) params.minPrice = Number(minPrice);
      if (maxPrice.trim() && Number(maxPrice) > 0) params.maxPrice = Number(maxPrice);
      if (city.trim()) params.city = city.trim();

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

  // Đếm số tiêu chí lọc nâng cao đang bật để hiện badge trên nút Bộ lọc
  const advancedFilterCount = useMemo(() => {
    let count = 0;
    if (selectedConditions.length > 0) count += 1;
    if (listingScope) count += 1;
    if (minPrice.trim() || maxPrice.trim()) count += 1;
    if (city.trim()) count += 1;
    return count;
  }, [selectedConditions.length, listingScope, minPrice, maxPrice, city]);

  const hasAnyFilter = Boolean(
    keyword.trim() || selectedCategory || advancedFilterCount > 0 || sortBy !== 'newest',
  );

  const openFilterModal = () => {
    setDraftConditions(selectedConditions);
    setDraftScope(listingScope);
    setDraftMinPrice(minPrice);
    setDraftMaxPrice(maxPrice);
    setDraftCity(city);
    setDraftSortBy(sortBy);
    setFilterModalOpen(true);
  };

  const toggleDraftCondition = (key: string) => {
    setDraftConditions((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleResetDraftFilters = () => {
    setDraftConditions([]);
    setDraftScope('');
    setDraftMinPrice('');
    setDraftMaxPrice('');
    setDraftCity('');
    setDraftSortBy('newest');
  };

  const handleApplyFilters = () => {
    let cleanMin = draftMinPrice.replace(/\D/g, '');
    let cleanMax = draftMaxPrice.replace(/\D/g, '');
    if (cleanMin && cleanMax && Number(cleanMin) > Number(cleanMax)) {
      const tmp = cleanMin;
      cleanMin = cleanMax;
      cleanMax = tmp;
    }
    setSelectedConditions(draftConditions);
    setListingScope(draftScope);
    setMinPrice(cleanMin);
    setMaxPrice(cleanMax);
    setCity(draftCity.trim());
    setSortBy(draftSortBy);
    setFilterModalOpen(false);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const handleClearAllFilters = () => {
    setSearchInput('');
    setKeyword('');
    setSelectedCategory('');
    setSelectedConditions([]);
    setListingScope('');
    setMinPrice('');
    setMaxPrice('');
    setCity('');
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

  // Nhãn khoảng giá đang áp dụng (nếu có)
  const priceTagLabel = useMemo(() => {
    if (!minPrice && !maxPrice) return '';
    if (minPrice && maxPrice) return `Giá ${formatShortVnd(minPrice)} – ${formatShortVnd(maxPrice)}`;
    if (minPrice) return `Từ ${formatShortVnd(minPrice)}`;
    return `Dưới ${formatShortVnd(maxPrice)}`;
  }, [minPrice, maxPrice]);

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

      {/* Thanh sắp xếp nhanh + nút Bộ lọc chi tiết */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        <TouchableOpacity
          style={[styles.openFilterPill, advancedFilterCount > 0 && styles.openFilterPillActive]}
          onPress={openFilterModal}
        >
          <Ionicons
            name="options-outline"
            size={14}
            color={advancedFilterCount > 0 ? '#fff' : colors.ink}
          />
          <Text
            style={[
              styles.openFilterText,
              advancedFilterCount > 0 && { color: '#fff' },
            ]}
          >
            Bộ lọc{advancedFilterCount > 0 ? ` (${advancedFilterCount})` : ''}
          </Text>
        </TouchableOpacity>

        <View style={styles.dividerVert} />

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
      </ScrollView>

      {/* Các thẻ tóm tắt bộ lọc đang bật — bấm dấu × để gỡ nhanh từng tiêu chí */}
      {advancedFilterCount > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.activeTagsRow}
        >
          {listingScope ? (
            <TouchableOpacity style={styles.activeTag} onPress={() => setListingScope('')}>
              <Text style={styles.activeTagText}>
                {listingScope === 'SHOP' ? 'Cửa hàng đã duyệt' : 'Cá nhân'}
              </Text>
              <Ionicons name="close" size={13} color={colors.lavenderText} />
            </TouchableOpacity>
          ) : null}

          {priceTagLabel ? (
            <TouchableOpacity
              style={styles.activeTag}
              onPress={() => {
                setMinPrice('');
                setMaxPrice('');
              }}
            >
              <Text style={styles.activeTagText}>{priceTagLabel}</Text>
              <Ionicons name="close" size={13} color={colors.lavenderText} />
            </TouchableOpacity>
          ) : null}

          {city ? (
            <TouchableOpacity style={styles.activeTag} onPress={() => setCity('')}>
              <Text style={styles.activeTagText}>{city}</Text>
              <Ionicons name="close" size={13} color={colors.lavenderText} />
            </TouchableOpacity>
          ) : null}

          {selectedConditions.map((condKey) => {
            const label =
              CONDITION_OPTIONS.find((c) => c.key === condKey)?.label ?? condKey;
            return (
              <TouchableOpacity
                key={condKey}
                style={styles.activeTag}
                onPress={() =>
                  setSelectedConditions((prev) => prev.filter((item) => item !== condKey))
                }
              >
                <Text style={styles.activeTagText}>{label}</Text>
                <Ionicons name="close" size={13} color={colors.lavenderText} />
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity style={styles.clearFilterPill} onPress={handleClearAllFilters}>
            <Ionicons name="refresh-outline" size={12} color={colors.danger} />
            <Text style={styles.clearFilterText}>Xóa hết</Text>
          </TouchableOpacity>
        </ScrollView>
      ) : null}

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

        {/* Thanh tìm kiếm cố định + nút mở nhanh Bộ lọc */}
        <View style={styles.searchRow}>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={17} color={colors.muted} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              onSubmitEditing={() => setKeyword(searchInput)}
              returnKeyType="search"
              placeholder="Tìm RTX 4060, Ryzen 5, Laptop..."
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

          <TouchableOpacity
            style={[
              styles.headerFilterBtn,
              advancedFilterCount > 0 && styles.headerFilterBtnActive,
            ]}
            onPress={openFilterModal}
            accessibilityLabel="Mở bộ lọc sản phẩm"
          >
            <Ionicons
              name="options-outline"
              size={19}
              color={advancedFilterCount > 0 ? '#fff' : colors.ink}
            />
            {advancedFilterCount > 0 ? (
              <View style={styles.filterCountDot}>
                <Text style={styles.filterCountDotText}>{advancedFilterCount}</Text>
              </View>
            ) : null}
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
              <Text style={styles.emptyText}>Không tìm thấy sản phẩm phù hợp với bộ lọc.</Text>
              {hasAnyFilter ? (
                <TouchableOpacity style={styles.retryBtn} onPress={handleClearAllFilters}>
                  <Text style={styles.retryBtnText}>Xóa bộ lọc & xem tất cả</Text>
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

      {/* Modal Bộ lọc sản phẩm đầy đủ: Khoảng giá, Tình trạng, Người bán, Khu vực, Sắp xếp */}
      <Modal
        visible={filterModalOpen}
        animationType="slide"
        onRequestClose={() => setFilterModalOpen(false)}
      >
        <SafeAreaView style={styles.safe}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setFilterModalOpen(false)}
            >
              <Ionicons name="close" size={20} color={colors.ink} />
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Bộ lọc sản phẩm</Text>
            <TouchableOpacity onPress={handleResetDraftFilters}>
              <Text style={styles.modalResetText}>Đặt lại</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={styles.modalBody}
            keyboardShouldPersistTaps="handled"
          >
            {/* 1. Sắp xếp */}
            <View style={styles.filterSection}>
              <Text style={styles.filterSectionTitle}>Sắp xếp theo</Text>
              <View style={styles.wrapChips}>
                {SORT_OPTIONS.map((opt) => {
                  const active = draftSortBy === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[styles.modalChip, active && styles.modalChipActive]}
                      onPress={() => setDraftSortBy(opt.key)}
                    >
                      <Text style={[styles.modalChipText, active && styles.modalChipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* 2. Loại người bán */}
            <View style={styles.filterSection}>
              <Text style={styles.filterSectionTitle}>Người bán</Text>
              <View style={styles.wrapChips}>
                {SELLER_SCOPE_OPTIONS.map((opt) => {
                  const active = draftScope === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key || 'all-scope'}
                      style={[styles.modalChip, active && styles.modalChipActive]}
                      onPress={() => setDraftScope(opt.key)}
                    >
                      <Ionicons
                        name={opt.icon}
                        size={14}
                        color={active ? '#fff' : colors.inkSoft}
                      />
                      <Text style={[styles.modalChipText, active && styles.modalChipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* 3. Tình trạng sản phẩm (chọn nhiều) */}
            <View style={styles.filterSection}>
              <Text style={styles.filterSectionTitle}>Tình trạng (có thể chọn nhiều)</Text>
              <View style={styles.wrapChips}>
                {CONDITION_OPTIONS.map((opt) => {
                  const active = draftConditions.includes(opt.key);
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[styles.modalChip, active && styles.modalChipActive]}
                      onPress={() => toggleDraftCondition(opt.key)}
                    >
                      {active ? (
                        <Ionicons name="checkmark" size={14} color="#fff" />
                      ) : null}
                      <Text style={[styles.modalChipText, active && styles.modalChipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* 4. Khoảng giá */}
            <View style={styles.filterSection}>
              <Text style={styles.filterSectionTitle}>Khoảng giá (VNĐ)</Text>
              <View style={styles.priceInputsRow}>
                <TextInput
                  value={draftMinPrice}
                  onChangeText={(t) => setDraftMinPrice(t.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  placeholder="Giá từ (VD: 2000000)"
                  placeholderTextColor={colors.mutedLight}
                  style={styles.priceInput}
                />
                <Text style={styles.priceDash}>–</Text>
                <TextInput
                  value={draftMaxPrice}
                  onChangeText={(t) => setDraftMaxPrice(t.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  placeholder="Giá đến (VD: 15000000)"
                  placeholderTextColor={colors.mutedLight}
                  style={styles.priceInput}
                />
              </View>
              <View style={styles.wrapChips}>
                {PRICE_PRESETS.map((preset) => {
                  const active =
                    draftMinPrice === preset.min && draftMaxPrice === preset.max;
                  return (
                    <TouchableOpacity
                      key={preset.label}
                      style={[styles.modalChip, active && styles.modalChipActive]}
                      onPress={() => {
                        if (active) {
                          setDraftMinPrice('');
                          setDraftMaxPrice('');
                        } else {
                          setDraftMinPrice(preset.min);
                          setDraftMaxPrice(preset.max);
                        }
                      }}
                    >
                      <Text style={[styles.modalChipText, active && styles.modalChipTextActive]}>
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* 5. Khu vực / Tỉnh thành */}
            <View style={styles.filterSection}>
              <Text style={styles.filterSectionTitle}>Khu vực / Tỉnh thành</Text>
              <View style={styles.cityInputWrap}>
                <Ionicons name="location-outline" size={16} color={colors.muted} />
                <TextInput
                  value={draftCity}
                  onChangeText={setDraftCity}
                  placeholder="Nhập tỉnh, thành phố..."
                  placeholderTextColor={colors.mutedLight}
                  style={styles.cityInput}
                />
                {draftCity.length > 0 ? (
                  <TouchableOpacity onPress={() => setDraftCity('')}>
                    <Ionicons name="close-circle" size={17} color={colors.mutedLight} />
                  </TouchableOpacity>
                ) : null}
              </View>
              <View style={styles.wrapChips}>
                {POPULAR_CITIES.map((c) => {
                  const active = draftCity.trim().toLowerCase() === c.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={c}
                      style={[styles.modalChip, active && styles.modalChipActive]}
                      onPress={() => setDraftCity(active ? '' : c)}
                    >
                      <Text style={[styles.modalChipText, active && styles.modalChipTextActive]}>
                        {c}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={styles.modalResetBtn}
              onPress={handleResetDraftFilters}
            >
              <Text style={styles.modalResetBtnText}>Đặt lại</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.modalApplyBtn} onPress={handleApplyFilters}>
              <Ionicons name="checkmark-circle-outline" size={17} color="#fff" />
              <Text style={styles.modalApplyBtnText}>Áp dụng bộ lọc</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>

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
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBar: {
    flex: 1,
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
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  searchBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  headerFilterBtn: {
    width: 42,
    height: 42,
    borderRadius: radius.full,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerFilterBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterCountDot: {
    position: 'absolute',
    right: -3,
    top: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.lavenderText,
    borderWidth: 1.5,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  filterCountDotText: { color: '#fff', fontSize: 10, fontWeight: '800' },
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
  openFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  openFilterPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  openFilterText: { fontSize: 11.5, fontWeight: '700', color: colors.ink },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  filterPillActive: {
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
  },
  filterText: { fontSize: 11.5, fontWeight: '600', color: colors.muted },
  filterTextActive: { color: colors.lavenderText, fontWeight: '700' },
  activeTagsRow: { gap: 6, alignItems: 'center' },
  activeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
  },
  activeTagText: { fontSize: 11, fontWeight: '700', color: colors.lavenderText },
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
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  modalResetText: { fontSize: 13, fontWeight: '700', color: colors.danger },
  modalBody: { padding: 14, gap: 14, paddingBottom: 28 },
  filterSection: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  filterSectionTitle: { fontSize: 13.5, fontWeight: '800', color: colors.ink },
  wrapChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modalChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  modalChipText: { fontSize: 12.5, fontWeight: '600', color: colors.inkSoft },
  modalChipTextActive: { color: '#fff', fontWeight: '700' },
  priceInputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  priceInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  priceDash: { fontSize: 15, fontWeight: '700', color: colors.muted },
  cityInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 11,
    paddingVertical: 8,
    backgroundColor: colors.bg,
  },
  cityInput: { flex: 1, fontSize: 13.5, color: colors.ink },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  modalResetBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalResetBtnText: { fontSize: 13.5, fontWeight: '700', color: colors.inkSoft },
  modalApplyBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
  },
  modalApplyBtnText: { fontSize: 13.5, fontWeight: '700', color: '#fff' },
});
