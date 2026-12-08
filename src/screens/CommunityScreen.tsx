import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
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
import { useNavigation, type CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { communityApi, type CommunityChannel, type CommunityPost } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { MainTabParamList, RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatDateTime, formatPrice } from '../utils/format';

type CommunityNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'CommunityTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

const POSTS_PAGE_SIZE = 20;

const AVATAR_TONES = [
  { bg: '#ede9fe', text: '#5b21b6' },
  { bg: '#e0f2fe', text: '#0369a1' },
  { bg: '#dcfce7', text: '#166534' },
  { bg: '#fef3c7', text: '#92400e' },
  { bg: '#fce7f3', text: '#9d174d' },
];

// Chọn màu nền avatar dịu mắt theo tên tác giả để bài viết dễ nhận diện hơn
function getAvatarTone(name: string) {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) {
    sum += name.charCodeAt(i);
  }
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}

// Chọn icon đại diện thân thiện cho từng kênh thảo luận
function getChannelIcon(ch: CommunityChannel): keyof typeof Ionicons.glyphMap {
  const key = `${ch.slug} ${ch.name}`.toLowerCase();
  if (key.includes('build') || key.includes('cau-hinh') || key.includes('cấu hình')) {
    return 'construct-outline';
  }
  if (key.includes('review') || key.includes('danh-gia') || key.includes('đánh giá')) {
    return 'star-outline';
  }
  if (key.includes('hoi') || key.includes('hỏi') || key.includes('tu-van') || key.includes('tư vấn')) {
    return 'help-circle-outline';
  }
  if (key.includes('laptop')) {
    return 'laptop-outline';
  }
  if (key.includes('game') || key.includes('gaming')) {
    return 'game-controller-outline';
  }
  return 'chatbubble-ellipses-outline';
}

export default function CommunityScreen() {
  const navigation = useNavigation<CommunityNav>();
  const queryClient = useQueryClient();
  const flatListRef = useRef<FlatList<CommunityPost>>(null);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [sort, setSort] = useState<'latest' | 'popular'>('latest');
  const [searchInput, setSearchInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(0);

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeChannelId, setComposeChannelId] = useState('');
  const [composeTitle, setComposeTitle] = useState('');
  const [composeContent, setComposeContent] = useState('');

  // Quay về trang 1 khi đổi kênh, từ khóa hoặc cách sắp xếp
  useEffect(() => {
    setPage(0);
  }, [selectedChannelId, keyword, sort]);

  const channelsQuery = useQuery({
    queryKey: ['community-channels'],
    staleTime: 5 * 60_000,
    queryFn: async () => (await communityApi.getChannels()).data ?? [],
  });

  const postsQuery = useQuery({
    queryKey: ['community-posts', selectedChannelId, keyword, sort, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await communityApi.getPosts({
        channelId: selectedChannelId || undefined,
        keyword: keyword.trim() || undefined,
        sort,
        page,
        size: POSTS_PAGE_SIZE,
      });
      const data = res.data;
      return {
        content: data?.content ?? [],
        totalElements: Number(data?.totalElements ?? data?.content?.length ?? 0),
        totalPages: Number(data?.totalPages ?? 0),
      };
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      communityApi.createPost({
        channelId: composeChannelId,
        title: composeTitle.trim(),
        content: composeContent.trim(),
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['community-posts'] });
      void queryClient.invalidateQueries({ queryKey: ['community-channels'] });
      setComposeOpen(false);
      setComposeTitle('');
      setComposeContent('');
      if (res.data?.id) {
        navigation.navigate('CommunityThread', { postId: res.data.id });
      }
    },
    onError: (err) => Alert.alert('Không thể đăng bài', extractErrorMessage(err)),
  });

  const likeMutation = useMutation({
    mutationFn: (postId: string) => communityApi.toggleLike(postId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['community-posts'] }),
  });

  const channels = channelsQuery.data ?? [];
  const posts = postsQuery.data?.content ?? [];
  const totalElements = postsQuery.data?.totalElements ?? posts.length;
  const totalPages = postsQuery.data?.totalPages ?? 0;

  const totalChannelPosts = useMemo(
    () => channels.reduce((sum, ch) => sum + (ch.postCount ?? 0), 0),
    [channels],
  );
  const activeChannel = useMemo(
    () => channels.find((c) => c.id === selectedChannelId) ?? null,
    [channels, selectedChannelId],
  );

  const openCompose = () => {
    if (!isAuthenticated) {
      navigation.navigate('Auth', { initialMode: 'login' });
      return;
    }
    setComposeChannelId(selectedChannelId || channels[0]?.id || '');
    setComposeOpen(true);
  };

  const handleCreatePost = () => {
    if (!composeChannelId) {
      Alert.alert('Thiếu kênh thảo luận', 'Vui lòng chọn kênh đăng bài.');
      return;
    }
    if (composeTitle.trim().length < 5) {
      Alert.alert('Tiêu đề quá ngắn', 'Tiêu đề bài viết cần ít nhất 5 ký tự.');
      return;
    }
    if (composeContent.trim().length < 10) {
      Alert.alert('Nội dung quá ngắn', 'Vui lòng nhập nội dung chi tiết hơn.');
      return;
    }
    createMutation.mutate();
  };

  const handleChangePage = (nextPage: number) => {
    if (nextPage < 0 || nextPage >= totalPages) return;
    setPage(nextPage);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const renderHeader = () => {
    const userInitial = (user?.fullName || 'T').charAt(0).toUpperCase();
    return (
      <View style={styles.filterBlock}>
        {/* Khung gợi ý đăng bài thân thiện */}
        <TouchableOpacity style={styles.composerCard} activeOpacity={0.86} onPress={openCompose}>
          <View style={styles.composerAvatar}>
            {isAuthenticated ? (
              <Text style={styles.composerAvatarText}>{userInitial}</Text>
            ) : (
              <Ionicons name="sparkles" size={16} color={colors.lavenderText} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.composerPrompt} numberOfLines={1}>
              Bạn muốn hỏi cấu hình hay review gì?
            </Text>
            <Text style={styles.composerSub} numberOfLines={1}>
              Nhờ cộng đồng góp ý build PC, so sánh linh kiện...
            </Text>
          </View>
          <View style={styles.composerPill}>
            <Ionicons name="create-outline" size={14} color="#fff" />
            <Text style={styles.composerPillText}>Viết bài</Text>
          </View>
        </TouchableOpacity>

        {/* Thanh tìm kiếm */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={17} color={colors.muted} />
          <TextInput
            value={searchInput}
            onChangeText={setSearchInput}
            onSubmitEditing={() => setKeyword(searchInput)}
            returnKeyType="search"
            placeholder="Tìm bài viết, cấu hình PC, đánh giá..."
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
        </View>

        {/* Kênh thảo luận dạng pill ngang (đồng nhất Kiểu A trên Web) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <TouchableOpacity
            style={[styles.chip, !selectedChannelId && styles.chipActive]}
            onPress={() => setSelectedChannelId('')}
          >
            <Ionicons
              name="apps-outline"
              size={14}
              color={!selectedChannelId ? '#fff' : colors.inkSoft}
            />
            <Text style={[styles.chipText, !selectedChannelId && styles.chipTextActive]}>
              Tất cả
            </Text>
            {totalChannelPosts > 0 ? (
              <View style={[styles.chipCount, !selectedChannelId && styles.chipCountActive]}>
                <Text
                  style={[styles.chipCountText, !selectedChannelId && styles.chipCountTextActive]}
                >
                  {totalChannelPosts}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>

          {channels.map((ch) => {
            const active = selectedChannelId === ch.id;
            return (
              <TouchableOpacity
                key={ch.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedChannelId(active ? '' : ch.id)}
              >
                <Ionicons
                  name={getChannelIcon(ch)}
                  size={14}
                  color={active ? '#fff' : colors.inkSoft}
                />
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{ch.name}</Text>
                {typeof ch.postCount === 'number' ? (
                  <View style={[styles.chipCount, active && styles.chipCountActive]}>
                    <Text style={[styles.chipCountText, active && styles.chipCountTextActive]}>
                      {ch.postCount}
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Mô tả ngắn khi đang lọc một kênh cụ thể */}
        {activeChannel?.description ? (
          <View style={styles.channelDescBox}>
            <Ionicons name="information-circle-outline" size={15} color={colors.lavenderText} />
            <Text style={styles.channelDescText} numberOfLines={2}>
              {activeChannel.description}
            </Text>
          </View>
        ) : null}

        {/* Thanh sắp xếp & tổng số bài */}
        <View style={styles.sortRow}>
          <View style={styles.sortPills}>
            <TouchableOpacity
              style={[styles.sortPill, sort === 'latest' && styles.sortPillActive]}
              onPress={() => setSort('latest')}
            >
              <Ionicons
                name="time-outline"
                size={13}
                color={sort === 'latest' ? colors.lavenderText : colors.muted}
              />
              <Text style={[styles.sortText, sort === 'latest' && styles.sortTextActive]}>
                Mới nhất
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.sortPill, sort === 'popular' && styles.sortPillActive]}
              onPress={() => setSort('popular')}
            >
              <Ionicons
                name="flame-outline"
                size={13}
                color={sort === 'popular' ? colors.lavenderText : colors.muted}
              />
              <Text style={[styles.sortText, sort === 'popular' && styles.sortTextActive]}>
                Phổ biến
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.postCountCaption}>{totalElements} bài viết</Text>
        </View>
      </View>
    );
  };

  // Thẻ bài viết cộng đồng thân thiện: đưa tác giả & avatar lên đầu bài
  const renderPostCard = ({ item }: { item: CommunityPost }) => {
    const tone = getAvatarTone(item.authorFullName || 'User');
    const authorInitial = (item.authorFullName || 'U').charAt(0).toUpperCase();

    return (
      <TouchableOpacity
        style={styles.postCard}
        activeOpacity={0.86}
        onPress={() => navigation.navigate('CommunityThread', { postId: item.id })}
      >
        {/* Author header */}
        <View style={styles.authorHeader}>
          {item.authorAvatarUrl ? (
            <Image source={{ uri: item.authorAvatarUrl }} style={styles.authorAvatar} />
          ) : (
            <View style={[styles.authorAvatar, { backgroundColor: tone.bg }]}>
              <Text style={[styles.authorAvatarText, { color: tone.text }]}>{authorInitial}</Text>
            </View>
          )}
          <View style={styles.authorMeta}>
            <View style={styles.authorNameRow}>
              <Text style={styles.authorName} numberOfLines={1}>
                {item.authorFullName}
              </Text>
              {item.isPinned ? (
                <View style={styles.pinTag}>
                  <Ionicons name="pin" size={10} color={colors.warning} />
                  <Text style={styles.pinTagText}>Ghim</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.timeText}>{formatDateTime(item.createdAt)}</Text>
          </View>
          <View style={styles.channelTag}>
            <Text style={styles.channelTagText} numberOfLines={1}>
              {item.channelName}
            </Text>
          </View>
        </View>

        {/* Title & excerpt */}
        <View style={styles.postContentBlock}>
          <Text style={styles.postTitle}>{item.title}</Text>
          <Text style={styles.postExcerpt} numberOfLines={3}>
            {item.content}
          </Text>
        </View>

        {/* Post image preview if present */}
        {item.imageUrl ? (
          <Image source={{ uri: item.imageUrl }} style={styles.postImage} resizeMode="cover" />
        ) : null}

        {/* Linked listing preview */}
        {item.linkedListing ? (
          <TouchableOpacity
            style={styles.linkedBox}
            activeOpacity={0.85}
            onPress={() =>
              navigation.navigate('ListingDetail', { listingId: item.linkedListing!.id })
            }
          >
            {item.linkedListing.imageUrl ? (
              <Image source={{ uri: item.linkedListing.imageUrl }} style={styles.linkedImg} />
            ) : (
              <View style={[styles.linkedImg, styles.imgFallback]}>
                <Ionicons name="pricetag-outline" size={16} color={colors.mutedLight} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.linkedCaption}>Sản phẩm đính kèm</Text>
              <Text style={styles.linkedTitle} numberOfLines={1}>
                {item.linkedListing.title}
              </Text>
              {item.linkedListing.price != null ? (
                <Text style={styles.linkedPrice}>{formatPrice(item.linkedListing.price)}</Text>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.mutedLight} />
          </TouchableOpacity>
        ) : null}

        {/* Interactive reaction & stats footer */}
        <View style={styles.postFooter}>
          <TouchableOpacity
            style={[
              styles.actionPill,
              item.isLikedByCurrentUser && styles.actionPillLiked,
            ]}
            onPress={() => {
              if (!isAuthenticated) {
                navigation.navigate('Auth', { initialMode: 'login' });
                return;
              }
              likeMutation.mutate(item.id);
            }}
          >
            <Ionicons
              name={item.isLikedByCurrentUser ? 'heart' : 'heart-outline'}
              size={15}
              color={item.isLikedByCurrentUser ? colors.danger : colors.inkSoft}
            />
            <Text
              style={[
                styles.actionPillText,
                item.isLikedByCurrentUser && { color: colors.danger },
              ]}
            >
              Hữu ích · {item.likeCount}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionPill}
            onPress={() => navigation.navigate('CommunityThread', { postId: item.id })}
          >
            <Ionicons name="chatbubble-outline" size={14} color={colors.inkSoft} />
            <Text style={styles.actionPillText}>{item.commentCount} bình luận</Text>
          </TouchableOpacity>

          <View style={styles.viewStat}>
            <Ionicons name="eye-outline" size={14} color={colors.mutedLight} />
            <Text style={styles.viewStatText}>{item.viewCount}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.headerBadge}>
            <Ionicons name="people" size={17} color={colors.lavenderText} />
          </View>
          <View>
            <Text style={styles.headerTitle}>Cộng đồng TechMarket</Text>
            <Text style={styles.headerSub}>Hỏi đáp phần cứng, góp ý build PC & đánh giá</Text>
          </View>
        </View>
      </View>

      <FlatList<CommunityPost>
        ref={flatListRef}
        data={posts}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={renderHeader()}
        ListFooterComponent={
          totalPages > 1 ? (
            <View style={styles.pagerRow}>
              <TouchableOpacity
                style={[styles.pagerBtn, page === 0 && styles.pagerBtnDisabled]}
                disabled={page === 0}
                onPress={() => handleChangePage(page - 1)}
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
                onPress={() => handleChangePage(page + 1)}
              >
                <Text style={styles.pagerBtnText}>Trang sau</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.ink} />
              </TouchableOpacity>
            </View>
          ) : undefined
        }
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={postsQuery.isRefetching}
            onRefresh={() => {
              void postsQuery.refetch();
              void channelsQuery.refetch();
            }}
          />
        }
        ListEmptyComponent={
          postsQuery.isPending ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.emptyText}>Đang tải bài viết cộng đồng...</Text>
            </View>
          ) : (
            <View style={styles.center}>
              <View style={styles.emptyIcon}>
                <Ionicons name="chatbubbles-outline" size={32} color={colors.lavenderText} />
              </View>
              <Text style={styles.emptyTitle}>Chưa có bài viết nào ở đây</Text>
              <Text style={styles.emptyText}>
                Hãy là người đầu tiên đặt câu hỏi hoặc chia sẻ kinh nghiệm trong kênh này nhé!
              </Text>
              <TouchableOpacity style={styles.emptyCta} onPress={openCompose}>
                <Ionicons name="create-outline" size={15} color="#fff" />
                <Text style={styles.emptyCtaText}>Tạo bài viết đầu tiên</Text>
              </TouchableOpacity>
            </View>
          )
        }
        renderItem={renderPostCard}
      />

      {/* Compose Post Modal */}
      <Modal
        visible={composeOpen}
        animationType="slide"
        onRequestClose={() => setComposeOpen(false)}
      >
        <SafeAreaView style={styles.safe}>
          <View style={styles.modalHeader}>
            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setComposeOpen(false)}>
              <Ionicons name="close" size={20} color={colors.ink} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Đăng bài thảo luận</Text>
            <TouchableOpacity
              style={[styles.composeBtn, createMutation.isPending && { opacity: 0.5 }]}
              disabled={createMutation.isPending}
              onPress={handleCreatePost}
            >
              <Text style={styles.composeBtnText}>
                {createMutation.isPending ? 'Đang đăng...' : 'Đăng bài'}
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.composeBody} keyboardShouldPersistTaps="handled">
            <View style={styles.composeCard}>
              <Text style={styles.fieldLabel}>Chọn chủ đề thảo luận</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {channels.map((ch) => {
                  const active = composeChannelId === ch.id;
                  return (
                    <TouchableOpacity
                      key={ch.id}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => setComposeChannelId(ch.id)}
                    >
                      <Ionicons
                        name={getChannelIcon(ch)}
                        size={14}
                        color={active ? '#fff' : colors.inkSoft}
                      />
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {ch.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.composeCard}>
              <View style={styles.fieldHeaderRow}>
                <Text style={styles.fieldLabel}>Tiêu đề bài viết</Text>
                <Text style={styles.charCount}>{composeTitle.trim().length}/150</Text>
              </View>
              <TextInput
                value={composeTitle}
                onChangeText={setComposeTitle}
                maxLength={150}
                placeholder="VD: Nhờ anh em góp ý cấu hình PC Gaming 18 triệu..."
                placeholderTextColor={colors.mutedLight}
                style={styles.input}
              />

              <View style={[styles.fieldHeaderRow, { marginTop: 6 }]}>
                <Text style={styles.fieldLabel}>Nội dung chi tiết</Text>
                <Text style={styles.charCount}>{composeContent.trim().length} ký tự</Text>
              </View>
              <TextInput
                value={composeContent}
                onChangeText={setComposeContent}
                placeholder="Chia sẻ ngân sách, nhu cầu chơi game/làm việc hoặc đánh giá thực tế của bạn để mọi người dễ tư vấn..."
                placeholderTextColor={colors.mutedLight}
                multiline
                style={[styles.input, { minHeight: 190, textAlignVertical: 'top' }]}
              />
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  headerSub: { fontSize: 11, color: colors.muted, marginTop: 1 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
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
  composeBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: 15,
    paddingVertical: 8,
  },
  composeBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  list: { paddingBottom: 92 },
  filterBlock: { padding: 14, paddingBottom: 10, gap: 10 },
  composerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    elevation: 1,
  },
  composerAvatar: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerAvatarText: { fontSize: 15, fontWeight: '800', color: colors.lavenderText },
  composerPrompt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  composerSub: { fontSize: 11, color: colors.muted, marginTop: 1 },
  composerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  composerPillText: { fontSize: 11, fontWeight: '700', color: '#fff' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.ink },
  chipsRow: { gap: 8, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  chipTextActive: { color: '#fff' },
  chipCount: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.full,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  chipCountActive: {
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  chipCountText: { fontSize: 10, fontWeight: '700', color: colors.muted },
  chipCountTextActive: { color: '#fff' },
  channelDescBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  channelDescText: { flex: 1, fontSize: 12, color: colors.lavenderText, lineHeight: 17 },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  sortPills: { flexDirection: 'row', gap: 8 },
  sortPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  sortPillActive: {
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
  },
  sortText: { fontSize: 11, fontWeight: '600', color: colors.muted },
  sortTextActive: { color: colors.lavenderText, fontWeight: '700' },
  postCountCaption: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  center: { padding: 36, alignItems: 'center', gap: 10 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: colors.lavenderBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
  emptyCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyCtaText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  postCard: {
    marginHorizontal: 14,
    marginBottom: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
    elevation: 1,
  },
  authorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  authorAvatar: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorAvatarText: { fontSize: 15, fontWeight: '800' },
  authorMeta: { flex: 1, gap: 1 },
  authorNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  authorName: { fontSize: 13, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  timeText: { fontSize: 11, color: colors.muted },
  channelTag: {
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
    maxWidth: 120,
  },
  channelTagText: { fontSize: 10, fontWeight: '700', color: colors.lavenderText },
  pinTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.warningBg,
    borderRadius: radius.full,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pinTagText: { fontSize: 10, fontWeight: '700', color: colors.warning },
  postContentBlock: { gap: 5 },
  postTitle: { fontSize: 15.5, fontWeight: '800', color: colors.ink, lineHeight: 22 },
  postExcerpt: { fontSize: 13.5, color: colors.inkSoft, lineHeight: 20 },
  postImage: {
    width: '100%',
    height: 170,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  linkedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  linkedImg: { width: 46, height: 46, borderRadius: 8, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  linkedCaption: { fontSize: 10, fontWeight: '600', color: colors.muted },
  linkedTitle: { fontSize: 12.5, fontWeight: '700', color: colors.ink, marginTop: 1 },
  linkedPrice: { fontSize: 12.5, fontWeight: '800', color: colors.danger, marginTop: 1 },
  postFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.bg,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionPillLiked: {
    backgroundColor: colors.dangerBg,
  },
  actionPillText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  viewStat: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewStatText: { fontSize: 12, color: colors.mutedLight, fontWeight: '600' },
  pagerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 14,
    marginTop: 4,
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
  composeBody: { padding: 14, gap: 12 },
  composeCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  fieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: colors.ink },
  charCount: { fontSize: 11, color: colors.mutedLight },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
});
