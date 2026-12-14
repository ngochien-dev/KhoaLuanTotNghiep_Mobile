import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StatusBar,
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
import CommunityPostModal, { type CommunityPostSubmitValues } from '../components/CommunityPostModal';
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

function getAvatarTone(name: string) {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) {
    sum += name.charCodeAt(i);
  }
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}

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
  if (key.includes('laptop')) return 'laptop-outline';
  if (key.includes('game') || key.includes('gaming')) return 'game-controller-outline';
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
  const [editingPost, setEditingPost] = useState<CommunityPost | null>(null);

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

  const savePostMutation = useMutation({
    mutationFn: async (values: CommunityPostSubmitValues) => {
      if (editingPost) {
        return communityApi.updatePost(editingPost.id, values);
      }
      return communityApi.createPost(values);
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['community-posts'] });
      void queryClient.invalidateQueries({ queryKey: ['community-channels'] });
      if (editingPost) {
        void queryClient.invalidateQueries({ queryKey: ['community-post', editingPost.id] });
      }
      const wasCreate = !editingPost;
      setComposeOpen(false);
      setEditingPost(null);
      if (wasCreate && res.data?.id) {
        navigation.navigate('CommunityThread', { postId: res.data.id });
      }
    },
    onError: (err) =>
      Alert.alert(
        editingPost ? 'Không thể cập nhật bài viết' : 'Không thể đăng bài',
        extractErrorMessage(err),
      ),
  });

  const deletePostMutation = useMutation({
    mutationFn: (postId: string) => communityApi.deletePost(postId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['community-posts'] });
      void queryClient.invalidateQueries({ queryKey: ['community-channels'] });
    },
    onError: (err) => Alert.alert('Không thể xóa bài viết', extractErrorMessage(err)),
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
    setEditingPost(null);
    setComposeOpen(true);
  };

  const openEditPost = (post: CommunityPost) => {
    setEditingPost(post);
    setComposeOpen(true);
  };

  const confirmDeletePost = (post: CommunityPost) => {
    Alert.alert('Xóa bài viết?', `Bạn chắc chắn muốn xóa bài "${post.title}"?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: () => deletePostMutation.mutate(post.id),
      },
    ]);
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
        {/* Khung gợi ý đăng bài thân thiện — có nhắc ảnh & sản phẩm */}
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
              Hỏi cấu hình, đánh giá hay chia sẻ ảnh dàn máy?
            </Text>
            <Text style={styles.composerSub} numberOfLines={1}>
              Hỗ trợ đính kèm ảnh minh họa & sản phẩm đang bán
            </Text>
          </View>
          <View style={styles.composerPill}>
            <Ionicons name="create-outline" size={14} color="#fff" />
            <Text style={styles.composerPillText}>Viết bài</Text>
          </View>
        </TouchableOpacity>

        {/* Kênh thảo luận dạng pill ngang */}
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

  const renderPostCard = ({ item }: { item: CommunityPost }) => {
    const tone = getAvatarTone(item.authorFullName || 'User');
    const authorInitial = (item.authorFullName || 'U').charAt(0).toUpperCase();
    const isAuthor = Boolean(user?.id && item.authorId && user.id === item.authorId);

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

        {/* Post image preview */}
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

        {/* Interactive reaction & owner edit/delete footer */}
        <View style={styles.postFooter}>
          <View style={styles.footerLeft}>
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
                {item.likeCount}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionPill}
              onPress={() => navigation.navigate('CommunityThread', { postId: item.id })}
            >
              <Ionicons name="chatbubble-outline" size={14} color={colors.inkSoft} />
              <Text style={styles.actionPillText}>{item.commentCount}</Text>
            </TouchableOpacity>

            <View style={styles.viewStat}>
              <Ionicons name="eye-outline" size={14} color={colors.mutedLight} />
              <Text style={styles.viewStatText}>{item.viewCount}</Text>
            </View>
          </View>

          {isAuthor ? (
            <View style={styles.ownerActions}>
              <TouchableOpacity
                style={styles.ownerEditBtn}
                onPress={() => openEditPost(item)}
              >
                <Ionicons name="pencil" size={13} color="#4f46e5" />
                <Text style={styles.ownerEditText}>Sửa</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.ownerDeleteBtn}
                onPress={() => confirmDeletePost(item)}
              >
                <Ionicons name="trash-outline" size={13} color={colors.danger} />
                <Text style={styles.ownerDeleteText}>Xóa</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar barStyle="light-content" />

      {/* Header nền tối đồng bộ với Home & Build PC + ô tìm kiếm dính trên đầu không mất focus */}
      <View style={styles.darkHeader}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerLeft}>
            <View style={styles.headerBadge}>
              <Ionicons name="people" size={17} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>Cộng đồng TechMarket</Text>
              <Text style={styles.headerSub}>Hỏi đáp phần cứng, góp ý build PC & đánh giá</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.headerWriteBtn} onPress={openCompose}>
            <Ionicons name="add" size={18} color="#fff" />
          </TouchableOpacity>
        </View>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={16} color="#94a3b8" />
          <TextInput
            value={searchInput}
            onChangeText={setSearchInput}
            onSubmitEditing={() => setKeyword(searchInput)}
            returnKeyType="search"
            placeholder="Tìm bài viết, cấu hình PC, đánh giá..."
            placeholderTextColor="#94a3b8"
            style={styles.searchInput}
          />
          {searchInput.length > 0 && (
            <TouchableOpacity
              onPress={() => {
                setSearchInput('');
                setKeyword('');
              }}
            >
              <Ionicons name="close-circle" size={17} color="#94a3b8" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.bodyWrap}>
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
      </View>

      <CommunityPostModal
        visible={composeOpen}
        channels={channels}
        defaultChannelId={selectedChannelId || channels[0]?.id}
        editingPost={editingPost}
        submitting={savePostMutation.isPending}
        onClose={() => {
          setComposeOpen(false);
          setEditingPost(null);
        }}
        onSubmit={(values) => savePostMutation.mutate(values)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0f172a' },
  bodyWrap: { flex: 1, backgroundColor: colors.bg },
  darkHeader: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 14,
    gap: 10,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  headerBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16.5, fontWeight: '800', color: '#fff' },
  headerSub: { fontSize: 11, color: '#94a3b8', marginTop: 1 },
  headerWriteBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: '#fff' },
  list: { paddingBottom: 96 },
  filterBlock: { padding: 14, paddingBottom: 10, gap: 10 },
  composerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 16,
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
    backgroundColor: '#0f172a',
    borderRadius: radius.full,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  composerPillText: { fontSize: 11, fontWeight: '700', color: '#fff' },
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
  chipActive: { backgroundColor: '#0f172a', borderColor: '#0f172a' },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  chipTextActive: { color: '#fff' },
  chipCount: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.full,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  chipCountActive: { backgroundColor: 'rgba(255,255,255,0.2)' },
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
  sortText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  sortTextActive: { color: colors.lavenderText, fontWeight: '700' },
  postCountCaption: { fontSize: 12, fontWeight: '600', color: colors.muted },

  postCard: {
    backgroundColor: colors.surface,
    marginHorizontal: 14,
    marginBottom: 11,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
    elevation: 1,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
  },
  authorHeader: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  authorAvatar: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorAvatarText: { fontSize: 14, fontWeight: '800' },
  authorMeta: { flex: 1 },
  authorNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  authorName: { fontSize: 13.5, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  pinTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.warningBg,
    borderRadius: radius.full,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  pinTagText: { fontSize: 10, fontWeight: '700', color: colors.warning },
  timeText: { fontSize: 11, color: colors.mutedLight, marginTop: 1 },
  channelTag: {
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: 120,
  },
  channelTagText: { fontSize: 10.5, fontWeight: '700', color: colors.lavenderText },
  postContentBlock: { gap: 4 },
  postTitle: { fontSize: 15, fontWeight: '800', color: colors.ink, lineHeight: 21 },
  postExcerpt: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  postImage: {
    width: '100%',
    height: 185,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
  },
  linkedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    borderRadius: 12,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  linkedImg: { width: 46, height: 46, borderRadius: 8, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  linkedCaption: { fontSize: 10, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  linkedTitle: { fontSize: 12.5, fontWeight: '700', color: colors.ink },
  linkedPrice: { fontSize: 12.5, fontWeight: '800', color: colors.danger, marginTop: 1 },
  postFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
    gap: 8,
  },
  footerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  actionPillLiked: {
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  actionPillText: { fontSize: 11.5, fontWeight: '700', color: colors.inkSoft },
  viewStat: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 2 },
  viewStatText: { fontSize: 11.5, color: colors.mutedLight, fontWeight: '600' },
  ownerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ownerEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: radius.full,
    backgroundColor: '#eef2ff',
  },
  ownerEditText: { fontSize: 11, fontWeight: '700', color: '#4f46e5' },
  ownerDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: radius.full,
    backgroundColor: colors.dangerBg,
  },
  ownerDeleteText: { fontSize: 11, fontWeight: '700', color: colors.danger },

  pagerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 14,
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
  pagerBtnDisabled: { opacity: 0.4 },
  pagerBtnText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  pagerInfo: { fontSize: 12.5, fontWeight: '700', color: colors.inkSoft },
  center: { alignItems: 'center', justifyContent: 'center', padding: 36, gap: 8 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    backgroundColor: colors.lavenderBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
  emptyCta: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0f172a',
    borderRadius: radius.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyCtaText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
