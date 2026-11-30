import React, { useState } from 'react';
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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { communityApi, type CommunityPost } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { MainTabParamList, RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatDateTime, formatPrice } from '../utils/format';

type CommunityNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'CommunityTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

export default function CommunityScreen() {
  const navigation = useNavigation<CommunityNav>();
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [sort, setSort] = useState<'latest' | 'popular'>('latest');
  const [searchInput, setSearchInput] = useState('');
  const [keyword, setKeyword] = useState('');

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeChannelId, setComposeChannelId] = useState('');
  const [composeTitle, setComposeTitle] = useState('');
  const [composeContent, setComposeContent] = useState('');

  const channelsQuery = useQuery({
    queryKey: ['community-channels'],
    staleTime: 5 * 60_000,
    queryFn: async () => (await communityApi.getChannels()).data ?? [],
  });

  const postsQuery = useQuery({
    queryKey: ['community-posts', selectedChannelId, keyword, sort],
    queryFn: async () => {
      const res = await communityApi.getPosts({
        channelId: selectedChannelId || undefined,
        keyword: keyword || undefined,
        sort,
        page: 0,
        size: 30,
      });
      return res.data?.content ?? [];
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
  const posts = postsQuery.data ?? [];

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

  const renderHeader = () => (
    <View style={styles.filterBlock}>
      {/* Search */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={17} color={colors.muted} />
        <TextInput
          value={searchInput}
          onChangeText={setSearchInput}
          onSubmitEditing={() => setKeyword(searchInput)}
          returnKeyType="search"
          placeholder="Tìm bài viết, góp ý build PC..."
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
            <Ionicons name="close-circle" size={17} color={colors.mutedLight} />
          </TouchableOpacity>
        )}
      </View>

      {/* Channel chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        <TouchableOpacity
          style={[styles.chip, !selectedChannelId && styles.chipActive]}
          onPress={() => setSelectedChannelId('')}
        >
          <Text style={[styles.chipText, !selectedChannelId && { color: '#fff' }]}>Tất cả kênh</Text>
        </TouchableOpacity>
        {channels.map((ch) => {
          const active = selectedChannelId === ch.id;
          return (
            <TouchableOpacity
              key={ch.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setSelectedChannelId(active ? '' : ch.id)}
            >
              <Text style={[styles.chipText, active && { color: '#fff' }]}>{ch.name}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Sort */}
      <View style={styles.sortRow}>
        <TouchableOpacity
          style={[styles.sortPill, sort === 'latest' && styles.sortPillActive]}
          onPress={() => setSort('latest')}
        >
          <Text style={[styles.sortText, sort === 'latest' && styles.sortTextActive]}>Mới nhất</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.sortPill, sort === 'popular' && styles.sortPillActive]}
          onPress={() => setSort('popular')}
        >
          <Text style={[styles.sortText, sort === 'popular' && styles.sortTextActive]}>Phổ biến</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Cộng đồng TechMarket</Text>
          <Text style={styles.headerSub}>Hỏi đáp phần cứng, góp ý cấu hình PC & review</Text>
        </View>
        <TouchableOpacity style={styles.composeBtn} onPress={openCompose}>
          <Ionicons name="create-outline" size={16} color="#fff" />
          <Text style={styles.composeBtnText}>Đăng bài</Text>
        </TouchableOpacity>
      </View>

      <FlatList<CommunityPost>
        data={posts}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={renderHeader}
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
            </View>
          ) : (
            <View style={styles.center}>
              <Ionicons name="chatbubbles-outline" size={42} color={colors.mutedLight} />
              <Text style={styles.emptyText}>Chưa có bài viết nào trong kênh này.</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.postCard}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('CommunityThread', { postId: item.id })}
          >
            <View style={styles.postMetaRow}>
              <View style={styles.channelTag}>
                <Text style={styles.channelTagText}>{item.channelName}</Text>
              </View>
              {item.isPinned && (
                <View style={styles.pinTag}>
                  <Ionicons name="pin" size={10} color={colors.warning} />
                  <Text style={styles.pinTagText}>Ghim</Text>
                </View>
              )}
              <Text style={styles.timeText} numberOfLines={1}>
                {formatDateTime(item.createdAt)}
              </Text>
            </View>

            <Text style={styles.postTitle}>{item.title}</Text>
            <Text style={styles.postExcerpt} numberOfLines={3}>
              {item.content}
            </Text>

            {item.linkedListing && (
              <TouchableOpacity
                style={styles.linkedBox}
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
                  <Text style={styles.linkedTitle} numberOfLines={1}>
                    {item.linkedListing.title}
                  </Text>
                  {item.linkedListing.price != null && (
                    <Text style={styles.linkedPrice}>{formatPrice(item.linkedListing.price)}</Text>
                  )}
                </View>
              </TouchableOpacity>
            )}

            <View style={styles.postFooter}>
              <Text style={styles.authorText} numberOfLines={1}>
                {item.authorFullName}
              </Text>
              <View style={styles.statsRow}>
                <TouchableOpacity
                  style={styles.statItem}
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
                    color={item.isLikedByCurrentUser ? colors.danger : colors.muted}
                  />
                  <Text style={styles.statText}>{item.likeCount}</Text>
                </TouchableOpacity>
                <View style={styles.statItem}>
                  <Ionicons name="chatbubble-outline" size={14} color={colors.muted} />
                  <Text style={styles.statText}>{item.commentCount}</Text>
                </View>
                <View style={styles.statItem}>
                  <Ionicons name="eye-outline" size={14} color={colors.muted} />
                  <Text style={styles.statText}>{item.viewCount}</Text>
                </View>
              </View>
            </View>
          </TouchableOpacity>
        )}
      />

      {/* Compose Post Modal */}
      <Modal
        visible={composeOpen}
        animationType="slide"
        onRequestClose={() => setComposeOpen(false)}
      >
        <SafeAreaView style={styles.safe}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setComposeOpen(false)}>
              <Ionicons name="close" size={24} color={colors.ink} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Đăng bài thảo luận</Text>
            <TouchableOpacity
              style={[styles.composeBtn, createMutation.isPending && { opacity: 0.5 }]}
              disabled={createMutation.isPending}
              onPress={handleCreatePost}
            >
              <Text style={styles.composeBtnText}>
                {createMutation.isPending ? 'Đang đăng...' : 'Đăng'}
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.composeBody}>
            <Text style={styles.fieldLabel}>Chọn kênh thảo luận</Text>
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
                    <Text style={[styles.chipText, active && { color: '#fff' }]}>{ch.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.fieldLabel}>Tiêu đề</Text>
            <TextInput
              value={composeTitle}
              onChangeText={setComposeTitle}
              placeholder="VD: Nhờ anh em góp ý cấu hình PC Gaming 18 triệu..."
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>Nội dung</Text>
            <TextInput
              value={composeContent}
              onChangeText={setComposeContent}
              placeholder="Chia sẻ chi tiết câu hỏi, cấu hình hoặc đánh giá của bạn..."
              placeholderTextColor={colors.mutedLight}
              multiline
              style={[styles.input, { minHeight: 180, textAlignVertical: 'top' }]}
            />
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
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  headerTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  headerSub: { fontSize: 11, color: colors.muted },
  composeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  composeBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  list: { paddingBottom: 28 },
  filterBlock: { padding: 14, gap: 10 },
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
  chipsRow: { gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  sortRow: { flexDirection: 'row', gap: 8 },
  sortPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  sortPillActive: { backgroundColor: colors.lavenderBg },
  sortText: { fontSize: 11, fontWeight: '600', color: colors.muted },
  sortTextActive: { color: colors.lavenderText },
  center: { padding: 36, alignItems: 'center', gap: 10 },
  emptyText: { fontSize: 13, color: colors.muted },
  postCard: {
    marginHorizontal: 14,
    marginBottom: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 8,
  },
  postMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  channelTag: {
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  channelTagText: { fontSize: 10, fontWeight: '700', color: colors.lavenderText },
  pinTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.warningBg,
    borderRadius: radius.full,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  pinTagText: { fontSize: 10, fontWeight: '700', color: colors.warning },
  timeText: { marginLeft: 'auto', fontSize: 11, color: colors.mutedLight },
  postTitle: { fontSize: 15, fontWeight: '800', color: colors.ink, lineHeight: 21 },
  postExcerpt: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  linkedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  linkedImg: { width: 42, height: 42, borderRadius: 6, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  linkedTitle: { fontSize: 12, fontWeight: '700', color: colors.ink },
  linkedPrice: { fontSize: 12, fontWeight: '800', color: colors.danger, marginTop: 2 },
  postFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  authorText: { fontSize: 12, fontWeight: '600', color: colors.muted, maxWidth: '50%' },
  statsRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  statItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  composeBody: { padding: 16, gap: 12 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
});
