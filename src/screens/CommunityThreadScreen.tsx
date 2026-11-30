import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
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
import { communityApi, type CommunityComment } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatDateTime, formatPrice } from '../utils/format';

export default function CommunityThreadScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'CommunityThread'>>();
  const { postId } = route.params;
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<CommunityComment | null>(null);

  const postQuery = useQuery({
    queryKey: ['community-post', postId],
    queryFn: async () => (await communityApi.getPost(postId)).data,
  });

  const commentsQuery = useQuery({
    queryKey: ['community-comments', postId],
    queryFn: async () => (await communityApi.getComments(postId)).data ?? [],
  });

  const likeMutation = useMutation({
    mutationFn: () => communityApi.toggleLike(postId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['community-post', postId] });
      void queryClient.invalidateQueries({ queryKey: ['community-posts'] });
    },
  });

  const commentMutation = useMutation({
    mutationFn: () =>
      communityApi.createComment(postId, commentText.trim(), replyTarget?.id ?? null),
    onSuccess: () => {
      setCommentText('');
      setReplyTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['community-comments', postId] });
      void queryClient.invalidateQueries({ queryKey: ['community-post', postId] });
      void queryClient.invalidateQueries({ queryKey: ['community-posts'] });
    },
    onError: (err) => Alert.alert('Lỗi gửi bình luận', extractErrorMessage(err)),
  });

  const handleSendComment = () => {
    if (!isAuthenticated) {
      navigation.navigate('Auth', { initialMode: 'login' });
      return;
    }
    if (!commentText.trim() || commentMutation.isPending) return;
    commentMutation.mutate();
  };

  const post = postQuery.data;
  const comments = commentsQuery.data ?? [];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle} numberOfLines={1}>
          Thảo luận cộng đồng
        </Text>
        <View style={{ width: 36 }} />
      </View>

      {postQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : !post ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>Không tìm thấy bài viết.</Text>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.scroll}>
            <View style={styles.postCard}>
              <View style={styles.metaRow}>
                <View style={styles.channelTag}>
                  <Text style={styles.channelTagText}>{post.channelName}</Text>
                </View>
                <Text style={styles.dateText}>{formatDateTime(post.createdAt)}</Text>
              </View>

              <Text style={styles.title}>{post.title}</Text>
              <Text style={styles.author}>Đăng bởi {post.authorFullName}</Text>

              {post.imageUrl ? (
                <Image source={{ uri: post.imageUrl }} style={styles.postImage} resizeMode="cover" />
              ) : null}

              <Text style={styles.content}>{post.content}</Text>

              {post.linkedListing && (
                <TouchableOpacity
                  style={styles.linkedBox}
                  onPress={() =>
                    navigation.navigate('ListingDetail', { listingId: post.linkedListing!.id })
                  }
                >
                  {post.linkedListing.imageUrl ? (
                    <Image source={{ uri: post.linkedListing.imageUrl }} style={styles.linkedImg} />
                  ) : (
                    <View style={[styles.linkedImg, styles.imgFallback]}>
                      <Ionicons name="pricetag-outline" size={18} color={colors.mutedLight} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.linkedTitle} numberOfLines={2}>
                      {post.linkedListing.title}
                    </Text>
                    {post.linkedListing.price != null && (
                      <Text style={styles.linkedPrice}>
                        {formatPrice(post.linkedListing.price)}
                      </Text>
                    )}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </TouchableOpacity>
              )}

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={[styles.likeBtn, post.isLikedByCurrentUser && styles.likeBtnActive]}
                  onPress={() => {
                    if (!isAuthenticated) {
                      navigation.navigate('Auth', { initialMode: 'login' });
                      return;
                    }
                    likeMutation.mutate();
                  }}
                >
                  <Ionicons
                    name={post.isLikedByCurrentUser ? 'heart' : 'heart-outline'}
                    size={16}
                    color={post.isLikedByCurrentUser ? colors.danger : colors.inkSoft}
                  />
                  <Text
                    style={[
                      styles.likeBtnText,
                      post.isLikedByCurrentUser && { color: colors.danger },
                    ]}
                  >
                    Thích ({post.likeCount})
                  </Text>
                </TouchableOpacity>
                <Text style={styles.statText}>
                  {post.commentCount} bình luận · {post.viewCount} lượt xem
                </Text>
              </View>
            </View>

            {/* Comments */}
            <View style={styles.commentsCard}>
              <Text style={styles.commentsTitle}>Bình luận ({comments.length})</Text>
              {commentsQuery.isPending ? (
                <ActivityIndicator style={{ marginVertical: 16 }} color={colors.primary} />
              ) : comments.length === 0 ? (
                <Text style={styles.emptyText}>Chưa có bình luận nào. Hãy là người đầu tiên góp ý!</Text>
              ) : (
                comments.map((c) => (
                  <View
                    key={c.id}
                    style={[styles.commentItem, c.parentCommentId && styles.replyItem]}
                  >
                    <View style={styles.commentTop}>
                      <Text style={styles.commentAuthor}>{c.authorFullName}</Text>
                      <Text style={styles.commentDate}>{formatDateTime(c.createdAt)}</Text>
                    </View>
                    {c.replyToAuthorName ? (
                      <Text style={styles.replyTag}>Trả lời @{c.replyToAuthorName}</Text>
                    ) : null}
                    <Text style={styles.commentBody}>{c.content}</Text>
                    <TouchableOpacity
                      style={styles.replyBtn}
                      onPress={() => setReplyTarget(c)}
                    >
                      <Text style={styles.replyBtnText}>Trả lời</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          </ScrollView>

          {/* Bottom Composer */}
          <View style={styles.composerWrap}>
            {replyTarget && (
              <View style={styles.replyBanner}>
                <Text style={styles.replyBannerText} numberOfLines={1}>
                  Đang trả lời {replyTarget.authorFullName}
                </Text>
                <TouchableOpacity onPress={() => setReplyTarget(null)}>
                  <Ionicons name="close" size={16} color={colors.muted} />
                </TouchableOpacity>
              </View>
            )}
            <View style={styles.composerRow}>
              <TextInput
                value={commentText}
                onChangeText={setCommentText}
                placeholder="Viết bình luận của bạn..."
                placeholderTextColor={colors.mutedLight}
                style={styles.composerInput}
              />
              <TouchableOpacity
                style={[styles.sendBtn, (!commentText.trim() || commentMutation.isPending) && { opacity: 0.45 }]}
                disabled={!commentText.trim() || commentMutation.isPending}
                onPress={handleSendComment}
              >
                <Ionicons name="send" size={16} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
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
  topTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  scroll: { padding: 14, gap: 12, paddingBottom: 24 },
  postCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 10,
  },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  channelTag: {
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.full,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  channelTagText: { fontSize: 11, fontWeight: '700', color: colors.lavenderText },
  dateText: { fontSize: 11, color: colors.mutedLight },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink, lineHeight: 24 },
  author: { fontSize: 12, fontWeight: '600', color: colors.muted },
  postImage: { width: '100%', height: 210, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  content: { fontSize: 14, color: colors.inkSoft, lineHeight: 22 },
  linkedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  linkedImg: { width: 48, height: 48, borderRadius: 8, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  linkedTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  linkedPrice: { fontSize: 13, fontWeight: '800', color: colors.danger, marginTop: 2 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  likeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  likeBtnActive: { borderColor: colors.dangerBorder, backgroundColor: colors.dangerBg },
  likeBtnText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  statText: { fontSize: 12, color: colors.muted },
  commentsCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  commentsTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  commentItem: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
    gap: 4,
  },
  replyItem: {
    marginLeft: 16,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: colors.lavenderBorder,
  },
  commentTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  commentAuthor: { fontSize: 13, fontWeight: '700', color: colors.ink },
  commentDate: { fontSize: 11, color: colors.mutedLight },
  replyTag: { fontSize: 11, fontWeight: '600', color: colors.lavenderText },
  commentBody: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  replyBtn: { alignSelf: 'flex-start', marginTop: 2 },
  replyBtnText: { fontSize: 11, fontWeight: '700', color: colors.muted },
  composerWrap: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  replyBannerText: { fontSize: 12, fontWeight: '600', color: colors.lavenderText },
  composerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  composerInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
