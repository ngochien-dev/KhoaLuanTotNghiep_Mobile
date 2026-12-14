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
import { fetchVnProvinces } from '../services/locationApi';
import { useAuthStore } from '../stores/authStore';
import { useCompareStore } from '../stores/compareStore';
import ListingCard from '../components/ListingCard';
import CategoryPickerModal, { getCategoryIconName } from '../components/CategoryPickerModal';
import LocationPickerModal from '../components/LocationPickerModal';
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

const SELLER_SCOPE_OPTIONS: Array<{
  key: SellerScopeFilter;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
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

const PAGE_SIZE = 20;

function findCategoryBySlug(tree: CategoryItem[], slug: string): CategoryItem | null {
  for (const cat of tree) {
    if (cat.slug === slug) return cat;
    if (cat.children?.length) {
      const found = findCategoryBySlug(cat.children, slug);
      if (found) return found;
    }
  }
  return null;
}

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

  // Modals: Cây danh mục đầy đủ, Bộ lọc đầy đủ & Chọn tỉnh thành chuẩn VN
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [draftConditions, setDraftConditions] = useState<string[]>([]);
  const [draftScope, setDraftScope] = useState<SellerScopeFilter>('');
  const [draftMinPrice, setDraftMinPrice] = useState<string>('');
  const [draftMaxPrice, setDraftMaxPrice] = useState<string>('');
  const [draftCity, setDraftCity] = useState<string>('');
  const [draftSortBy, setDraftSortBy] = useState<string>('newest');

  // Trạng thái thêm nhanh vào giỏ ngay trên card
  const [addingCartId, setAddingCartId] = useState<string | null>(null);
  const [justAddedCartId, setJustAddedCartId] = useState<string | null>(null);

  const conditionsKey = selectedConditions.slice().sort().join(',');

  useEffect(() => {
    setPage(0);
  }, [keyword, selectedCategory, conditionsKey, listingScope, minPrice, maxPrice, city, sortBy]);

  const categoriesQuery = useQuery({
    queryKey: ['categories-tree'],
    staleTime: 5 * 60_000,
    queryFn: async () => (await listingApi.getCategories()).data ?? [],
  });

  const provincesQuery = useQuery({
    queryKey: ['vn-provinces-v2'],
    staleTime: 24 * 60 * 60_000,
    queryFn: fetchVnProvinces,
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
    queryFn: async () => (await favoriteApi.getIds()).data ?? [],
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
    onError: (err) => Alert.alert('Lỗi', extractErrorMessage(err)),
  });

  const handleToggleFavorite = (listingId: string) => {
    if (!isAuthenticated) {
      navigation.navigate('Auth', { initialMode: 'login' });
      return;
    }
    toggleFavMutation.mutate(listingId);
  };

  // Thêm nhanh 1 sản phẩm vào giỏ hàng ngay từ card trang chủ
  const handleQuickAddToCart = async (item: ListingSummary) => {
    if (!isAuthenticated) {
      navigation.navigate('Auth', { initialMode: 'login' });
      return;
    }
    if (user?.id && item.seller?.id === user.id) {
      Alert.alert('Thông báo', 'Bạn không thể thêm tin đăng của chính mình vào giỏ hàng.');
      return;
    }
    setAddingCartId(item.id);
    try {
      await cartApi.addItem(item.id, 1);
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] });
      setJustAddedCartId(item.id);
      setTimeout(() => {
        setJustAddedCartId((curr) => (curr === item.id ? null : curr));
      }, 1300);
    } catch (err) {
      Alert.alert('Không thể thêm vào giỏ', extractErrorMessage(err));
    } finally {
      setAddingCartId(null);
    }
  };

  const categoriesTree = categoriesQuery.data ?? [];
  const selectedCategoryObj = useMemo(
    () => (selectedCategory ? findCategoryBySlug(categoriesTree, selectedCategory) : null),
    [categoriesTree, selectedCategory],
  );
  const listings = listingsQuery.data?.content ?? [];
  const totalElements = listingsQuery.data?.totalElements ?? listings.length;
  const totalPages = listingsQuery.data?.totalPages ?? (listings.length > 0 ? 1 : 0);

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

  const priceTagLabel = useMemo(() => {
    if (!minPrice && !maxPrice) return '';
    if (minPrice && maxPrice) return `Giá ${formatShortVnd(minPrice)} – ${formatShortVnd(maxPrice)}`;
    if (minPrice) return `Từ ${formatShortVnd(minPrice)}`;
    return `Dưới ${formatShortVnd(maxPrice)}`;
  }, [minPrice, maxPrice]);

  // Đầu danh sách cuộn: Lối tắt nhanh, Danh mục đầy đủ (bấm mở cây danh mục) & Sắp xếp
  const renderListHeader = () => (
    <View style={styles.listHeaderBlock}>
      {/* Lối tắt 3 ô gọn đẹp */}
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
          <View style={[styles.shortcutIconWrap, { backgroundColor: '#eef2ff' }]}>
            <Ionicons name="add-circle" size={17} color="#3730a3" />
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

      {/* Khối chọn Danh mục trực quan: lưới danh mục cha + nút mở toàn bộ cây danh mục */}
      <View style={styles.categoryCard}>
        <View style={styles.categoryCardHeader}>
          <Text style={styles.categoryCardTitle}>Danh mục sản phẩm</Text>
          <TouchableOpacity
            style={styles.allCatsBtn}
            onPress={() => setCategoryModalOpen(true)}
          >
            <Text style={styles.allCatsBtnText}>Xem tất cả</Text>
            <Ionicons name="chevron-forward" size={13} color={colors.lavenderText} />
          </TouchableOpacity>
        </View>

        <View style={styles.categoryGrid}>
          <TouchableOpacity
            style={[styles.catTile, !selectedCategory && styles.catTileActive]}
            onPress={() => setSelectedCategory('')}
          >
            <Ionicons
              name="apps"
              size={15}
              color={!selectedCategory ? '#fff' : colors.primary}
            />
            <Text
              style={[styles.catTileText, !selectedCategory && styles.catTileTextActive]}
              numberOfLines={1}
            >
              Tất cả
            </Text>
          </TouchableOpacity>

          {categoriesTree.map((parent) => {
            const active =
              selectedCategory === parent.slug ||
              (parent.children ?? []).some((ch) => ch.slug === selectedCategory);
            return (
              <TouchableOpacity
                key={parent.id}
                style={[styles.catTile, active && styles.catTileActive]}
                onPress={() =>
                  setSelectedCategory(selectedCategory === parent.slug ? '' : parent.slug)
                }
              >
                <Ionicons
                  name={getCategoryIconName(parent)}
                  size={15}
                  color={active ? '#fff' : colors.inkSoft}
                />
                <Text
                  style={[styles.catTileText, active && styles.catTileTextActive]}
                  numberOfLines={1}
                >
                  {parent.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {selectedCategoryObj ? (
          <View style={styles.selectedCatStrip}>
            <Ionicons name="funnel-outline" size={13} color={colors.lavenderText} />
            <Text style={styles.selectedCatText} numberOfLines={1}>
              Đang xem: <Text style={{ fontWeight: '800' }}>{selectedCategoryObj.name}</Text>
            </Text>
            <TouchableOpacity onPress={() => setSelectedCategory('')}>
              <Ionicons name="close-circle" size={16} color={colors.lavenderText} />
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {/* Thanh sắp xếp (không lặp nút Bộ lọc vì đã có nút nổi bật cạnh thanh tìm kiếm) */}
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
      </ScrollView>

      {/* Các thẻ bộ lọc đang bật */}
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
            const label = CONDITION_OPTIONS.find((c) => c.key === condKey)?.label ?? condKey;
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
            {keyword ? `Kết quả "${keyword}"` : 'Sản phẩm đang bán'}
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
      {/* Dark slate brand header + sticky search & filter bar */}
      <View style={styles.stickyHeader}>
        <View style={styles.brandRow}>
          <View style={styles.brandLeft}>
            <View style={styles.logoMark}>
              <Ionicons name="hardware-chip" size={17} color="#0f172a" />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.brandNameRow}>
                <Text style={styles.brandTitle}>TechMarket</Text>
                <Text style={styles.brandAi}>.AI</Text>
              </View>
              <Text style={styles.brandSubtitle} numberOfLines={1}>
                {isAuthenticated && user
                  ? `Xin chào, ${user.fullName}`
                  : 'Sàn linh kiện PC & Laptop tích hợp AI'}
              </Text>
            </View>
          </View>

          <View style={styles.brandActions}>
            <TouchableOpacity
              style={styles.iconCircle}
              onPress={() =>
                isAuthenticated
                  ? navigation.navigate('Notifications')
                  : navigation.navigate('Auth', { initialMode: 'login' })
              }
              accessibilityLabel="Thông báo"
            >
              <Ionicons name="notifications-outline" size={18} color="#fff" />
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
              <Ionicons name="chatbubble-ellipses-outline" size={18} color="#fff" />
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
              <Ionicons name="cart-outline" size={18} color="#fff" />
              {cartCount > 0 && (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{cartCount > 99 ? '99+' : cartCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Thanh tìm kiếm + nút Bộ lọc nổi bật */}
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
              color={advancedFilterCount > 0 ? '#0f172a' : '#fff'}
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
              onAddToCart={() => void handleQuickAddToCart(item)}
              isAddingToCart={addingCartId === item.id}
              justAddedToCart={justAddedCartId === item.id}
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
              <Text style={styles.errorTitle}>Không kết nối được máy chủ</Text>
              <Text style={styles.emptyText}>{extractErrorMessage(listingsQuery.error)}</Text>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={() => void listingsQuery.refetch()}
              >
                <Text style={styles.retryBtnText}>Thử lại</Text>
              </TouchableOpacity>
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

      {/* Modal chọn Danh mục đầy đủ theo cây (Cha -> Con) */}
      <CategoryPickerModal
        visible={categoryModalOpen}
        categoriesTree={categoriesTree}
        selectedSlug={selectedCategory}
        mode="browse"
        onSelect={(cat) => setSelectedCategory(cat?.slug ?? '')}
        onClose={() => setCategoryModalOpen(false)}
      />

      {/* Modal Bộ lọc sản phẩm đầy đủ */}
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

          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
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
                      {active ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                      <Text style={[styles.modalChipText, active && styles.modalChipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.filterSection}>
              <Text style={styles.filterSectionTitle}>Khoảng giá (VNĐ)</Text>
              <View style={styles.priceInputsRow}>
                <TextInput
                  value={draftMinPrice}
                  onChangeText={(t) => setDraftMinPrice(t.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  placeholder="Giá từ"
                  placeholderTextColor={colors.mutedLight}
                  style={styles.priceInput}
                />
                <Text style={styles.priceDash}>–</Text>
                <TextInput
                  value={draftMaxPrice}
                  onChangeText={(t) => setDraftMaxPrice(t.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  placeholder="Giá đến"
                  placeholderTextColor={colors.mutedLight}
                  style={styles.priceInput}
                />
              </View>
              <View style={styles.wrapChips}>
                {PRICE_PRESETS.map((preset) => {
                  const active = draftMinPrice === preset.min && draftMaxPrice === preset.max;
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

            {/* Khu vực chuẩn danh sách Tỉnh/Thành phố Việt Nam */}
            <View style={styles.filterSection}>
              <Text style={styles.filterSectionTitle}>Khu vực / Tỉnh thành</Text>
              <TouchableOpacity
                style={styles.provinceSelectBtn}
                onPress={() => setCityPickerOpen(true)}
              >
                <Ionicons name="location-outline" size={17} color={colors.inkSoft} />
                <Text
                  style={[styles.provinceSelectText, !draftCity && { color: colors.mutedLight }]}
                  numberOfLines={1}
                >
                  {draftCity || 'Chọn Tỉnh / Thành phố từ danh sách...'}
                </Text>
                {draftCity ? (
                  <TouchableOpacity onPress={() => setDraftCity('')}>
                    <Ionicons name="close-circle" size={18} color={colors.mutedLight} />
                  </TouchableOpacity>
                ) : (
                  <Ionicons name="chevron-down" size={17} color={colors.muted} />
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity style={styles.modalResetBtn} onPress={handleResetDraftFilters}>
              <Text style={styles.modalResetBtnText}>Đặt lại</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.modalApplyBtn} onPress={handleApplyFilters}>
              <Ionicons name="checkmark-circle-outline" size={17} color="#fff" />
              <Text style={styles.modalApplyBtnText}>Áp dụng bộ lọc</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>

      <LocationPickerModal
        visible={cityPickerOpen}
        title="Chọn Tỉnh / Thành phố"
        placeholder="Tìm tỉnh, thành phố..."
        items={(provincesQuery.data ?? []).map((p) => ({ code: p.code, name: p.name }))}
        loading={provincesQuery.isPending}
        selectedName={draftCity}
        onSelect={(item) => setDraftCity(item.name)}
        onClose={() => setCityPickerOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f1f5f9' },
  stickyHeader: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 11,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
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
    gap: 10,
    flex: 1,
  },
  logoMark: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#e9d5ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandNameRow: { flexDirection: 'row', alignItems: 'baseline' },
  brandTitle: { fontSize: 17.5, fontWeight: '900', color: '#fff', letterSpacing: -0.3 },
  brandAi: { fontSize: 17.5, fontWeight: '900', color: '#c4b5fd', letterSpacing: -0.3 },
  brandSubtitle: { fontSize: 11, color: '#94a3b8', marginTop: 1 },
  brandActions: { flexDirection: 'row', gap: 7 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cartBadge: {
    position: 'absolute',
    right: -3,
    top: -3,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#0f172a',
  },
  cartBadgeText: { color: '#fff', fontSize: 9.5, fontWeight: '800' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: radius.full,
    paddingLeft: 13,
    paddingRight: 5,
    paddingVertical: 5,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: colors.ink, paddingVertical: 4 },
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
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerFilterBtnActive: { backgroundColor: '#e9d5ff' },
  filterCountDot: {
    position: 'absolute',
    right: -3,
    top: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#ef4444',
    borderWidth: 1.5,
    borderColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  filterCountDotText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  listContent: { paddingBottom: 92 },
  listHeaderBlock: { paddingHorizontal: 14, paddingTop: 12, gap: 11 },
  shortcutsRow: { flexDirection: 'row', gap: 9 },
  shortcutCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 8,
    elevation: 2,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  shortcutIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutText: { fontSize: 12.5, fontWeight: '700', color: colors.ink },
  categoryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 12,
    gap: 10,
    elevation: 2,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  categoryCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryCardTitle: { fontSize: 13.5, fontWeight: '800', color: colors.ink },
  allCatsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  allCatsBtnText: { fontSize: 11.5, fontWeight: '700', color: colors.lavenderText },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  catTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catTileActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  catTileText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  catTileTextActive: { color: '#fff', fontWeight: '700' },
  selectedCatStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  selectedCatText: { flex: 1, fontSize: 12, color: colors.lavenderText },
  filterRow: { gap: 7, alignItems: 'center' },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  filterTextActive: { color: '#fff', fontWeight: '700' },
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
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    marginBottom: 4,
    gap: 8,
  },
  sectionTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 },
  sectionDot: { width: 4, height: 17, borderRadius: 2, backgroundColor: colors.primary },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  countBadge: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  sectionCount: { fontSize: 11, fontWeight: '700', color: colors.muted },
  gridRow: { paddingHorizontal: 14, gap: 10, marginBottom: 10 },
  centerBox: { padding: 36, alignItems: 'center', gap: 10 },
  errorTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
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
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  paginationRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  pageNumbersRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, flex: 1 },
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
  pageNavBtnDisabled: { opacity: 0.45 },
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
  pageBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pageBtnText: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
  pageBtnTextActive: { color: '#fff' },
  pageEllipsis: { fontSize: 13, fontWeight: '700', color: colors.mutedLight, paddingHorizontal: 2 },
  paginationMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  paginationMeta: { fontSize: 11, color: colors.muted, textAlign: 'center' },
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
  modalChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  modalChipText: { fontSize: 12.5, fontWeight: '600', color: colors.inkSoft },
  modalChipTextActive: { color: '#fff', fontWeight: '700' },
  priceInputsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
  provinceSelectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: colors.bg,
  },
  provinceSelectText: { flex: 1, fontSize: 13.5, fontWeight: '600', color: colors.ink },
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
