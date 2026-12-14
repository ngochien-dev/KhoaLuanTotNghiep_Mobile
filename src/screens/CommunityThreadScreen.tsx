import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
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
import CommunityPostModal, { type CommunityPostSubmitValues } from '../components/CommunityPostModal';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatDateTime, formatPrice } from '../utils/format';

export default function CommunityThreadScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'CommunityThread'>>();
  const { postId } = route.params;
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<CommunityComment | null>(null);

  // Trạng thái sửa bài viết & sửa bình luận
  const [editPostOpen, setEditPostOpen] = useState(false);
  const [editingComment, setEditingComment] = useState<CommunityComment | null>(null);
  const [editCommentText, setEditCommentText] = useState('');

  const channelsQuery = useQuery({
    queryKey: ['community-channels'],
    staleTime: 5 * 60_000,
    queryFn: async () => (await communityApi.getChannels()).data ?? [],
  });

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

  const updatePostMutation = useMutation({
    mutationFn: (values: CommunityPostSubmitValues) => communityApi.updatePost(postId, values),
    onSuccess: () => {
      setEditPostOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['community-post', postId] });
      void queryClient.invalidateQueries({ queryKey: ['community-posts'] });
      void queryClient.invalidateQueries({ queryKey: ['community-channels'] });
    },
    onError: (err) => Alert.alert('Không thể cập nhật bài viết', extractErrorMessage(err)),
  });

  const deletePostMutation = useMutation({
    mutationFn: () => communityApi.deletePost(postId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['community-posts'] });
      void queryClient.invalidateQueries({ queryKey: ['community-channels'] });
      navigation.goBack();
    },
    onError: (err) => Alert.alert('Không thể xóa bài viết', extractErrorMessage(err)),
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

  const updateCommentMutation = useMutation({
    mutationFn: ({ commentId, content }: { commentId: string; content: string }) =>
      communityApi.updateComment(commentId, content),
    onSuccess: () => {
      setEditingComment(null);
      setEditCommentText('');
      void queryClient.invalidateQueries({ queryKey: ['community-comments', postId] });
    },
    onError: (err) => Alert.alert('Không thể sửa bình luận', extractErrorMessage(err)),
  });

  const deleteCommentMutation = useMutation({
    mutationFn: (commentId: string) => communityApi.deleteComment(commentId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['community-comments', postId] });
      void queryClient.invalidateQueries({ queryKey: ['community-post', postId] });
      void queryClient.invalidateQueries({ queryKey: ['community-posts'] });
    },
    onError: (err) => Alert.alert('Không thể xóa bình luận', extractErrorMessage(err)),
  });

  const handleSendComment = () => {
    if (!isAuthenticated) {
      navigation.navigate('Auth', { initialMode: 'login' });
      return;
    }
    if (!commentText.trim() || commentMutation.isPending) return;
    commentMutation.mutate();
  };

  const handleConfirmDeletePost = () => {
    Alert.alert('Xóa bài viết?', 'Bài viết và toàn bộ bình luận sẽ bị xóa vĩnh viễn.', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa bài viết', style: 'destructive', onPress: () => deletePostMutation.mutate() },
    ]);
  };

  const handleConfirmDeleteComment = (c: CommunityComment) => {
    Alert.alert('Xóa bình luận?', 'Bạn chắc chắn muốn xóa bình luận này?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: () => deleteCommentMutation.mutate(c.id),
      },
    ]);
  };

  const post = postQuery.data;
  const comments = commentsQuery.data ?? [];
  const isPostAuthor = Boolean(user?.id && post?.authorId && user.id === post.authorId);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle} numberOfLines={1}>
          Thảo luận cộng đồng
        </Text>
        {isPostAuthor ? (
          <View style={styles.topOwnerActions}>
            <TouchableOpacity
              style={styles.topEditBtn}
              onPress={() => setEditPostOpen(true)}
              accessibilityLabel="Sửa bài viết"
            >
              <Ionicons name="pencil" size={16} color="#4f46e5" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.topDeleteBtn}
              onPress={handleConfirmDeletePost}
              accessibilityLabel="Xóa bài viết"
            >
              <Ionicons name="trash-outline" size={16} color={colors.danger} />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ width: 36 }} />
        )}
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
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <View style={styles.postCard}>
              <View style={styles.metaRow}>
                <View style={styles.channelTag}>
                  <Text style={styles.channelTagText}>{post.channelName}</Text>
                </View>
                <Text style={styles.dateText}>{formatDateTime(post.createdAt)}</Text>
              </View>

              <Text style={styles.title}>{post.title}</Text>
              <View style={styles.authorRow}>
                <View style={styles.authorDot}>
                  <Text style={styles.authorDotText}>
                    {(post.authorFullName || 'U').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.author}>Đăng bởi {post.authorFullName}</Text>
              </View>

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
                    <Text style={styles.linkedCaption}>Sản phẩm đính kèm</Text>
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
                <Text style={styles.emptyText}>
                  Chưa có bình luận nào. Hãy là người đầu tiên góp ý!
                </Text>
              ) : (
                comments.map((c) => {
                  const isCommentOwner = Boolean(user?.id && c.authorId && user.id === c.authorId);
                  return (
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
                      <View style={styles.commentActionRow}>
                        <TouchableOpacity
                          style={styles.commentActionBtn}
                          onPress={() => setReplyTarget(c)}
                        >
                          <Ionicons name="return-down-forward-outline" size={13} color={colors.muted} />
                          <Text style={styles.replyBtnText}>Trả lời</Text>
                        </TouchableOpacity>

                        {isCommentOwner ? (
                          <>
                            <TouchableOpacity
                              style={styles.commentActionBtn}
                              onPress={() => {
                                setEditingComment(c);
                                setEditCommentText(c.content);
                              }}
                            >
                              <Ionicons name="pencil-outline" size={12} color="#4f46e5" />
                              <Text style={[styles.replyBtnText, { color: '#4f46e5' }]}>Sửa</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.commentActionBtn}
                              onPress={() => handleConfirmDeleteComment(c)}
                            >
                              <Ionicons name="trash-outline" size={12} color={colors.danger} />
                              <Text style={[styles.replyBtnText, { color: colors.danger }]}>Xóa</Text>
                            </TouchableOpacity>
                          </>
                        ) : null}
                      </View>
                    </View>
                  );
                })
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
                style={[
                  styles.sendBtn,
                  (!commentText.trim() || commentMutation.isPending) && { opacity: 0.45 },
                ]}
                disabled={!commentText.trim() || commentMutation.isPending}
                onPress={handleSendComment}
              >
                <Ionicons name="send" size={16} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* Modal chỉnh sửa bài viết (hỗ trợ cả ảnh & sản phẩm đính kèm) */}
      <CommunityPostModal
        visible={editPostOpen}
        channels={channelsQuery.data ?? []}
        editingPost={post ?? null}
        submitting={updatePostMutation.isPending}
        onClose={() => setEditPostOpen(false)}
        onSubmit={(values) => updatePostMutation.mutate(values)}
      />

      {/* Modal chỉnh sửa bình luận */}
      <Modal
        visible={Boolean(editingComment)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingComment(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.editCommentCard}>
            <Text style={styles.editCommentTitle}>Chỉnh sửa bình luận</Text>
            <TextInput
              value={editCommentText}
              onChangeText={setEditCommentText}
              multiline
              placeholder="Nhập nội dung bình luận..."
              placeholderTextColor={colors.mutedLight}
              style={styles.editCommentInput}
              autoFocus
            />
            <View style={styles.editCommentActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => {
                  setEditingComment(null);
                  setEditCommentText('');
                }}
              >
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  (!editCommentText.trim() || updateCommentMutation.isPending) && { opacity: 0.5 },
                ]}
                disabled={!editCommentText.trim() || updateCommentMutation.isPending}
                onPress={() => {
                  if (!editingComment) return;
                  updateCommentMutation.mutate({
                    commentId: editingComment.id,
                    content: editCommentText.trim(),
                  });
                }}
              >
                <Text style={styles.saveBtnText}>
                  {updateCommentMutation.isPending ? 'Đang lưu...' : 'Lưu'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  topOwnerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  topEditBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: '#eef2ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topDeleteBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.dangerBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  scroll: { padding: 14, gap: 12, paddingBottom: 24 },
  postCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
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
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  authorDot: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.lavenderBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorDotText: { fontSize: 11, fontWeight: '800', color: colors.lavenderText },
  author: { fontSize: 12.5, fontWeight: '600', color: colors.muted },
  postImage: { width: '100%', height: 215, borderRadius: 12, backgroundColor: colors.surfaceMuted },
  content: { fontSize: 14, color: colors.inkSoft, lineHeight: 22 },
  linkedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  linkedImg: { width: 50, height: 50, borderRadius: 8, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  linkedCaption: { fontSize: 10, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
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
    borderRadius: 16,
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
  commentBody: { fontSize: 13.5, color: colors.inkSoft, lineHeight: 19 },
  commentActionRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 4 },
  commentActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  replyBtnText: { fontSize: 11.5, fontWeight: '700', color: colors.muted },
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
    backgroundColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.52)',
    justifyContent: 'center',
    padding: 20,
  },
  editCommentCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  editCommentTitle: { fontSize: 15.5, fontWeight: '800', color: colors.ink },
  editCommentInput: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    padding: 12,
    minHeight: 96,
    fontSize: 14,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  editCommentActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 8 },
  cancelBtnText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  saveBtn: {
    backgroundColor: '#0f172a',
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  saveBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
});
