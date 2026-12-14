import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  listingApi,
  uploadApi,
  type CommunityChannel,
  type CommunityPost,
  type ListingSummary,
} from '../services/api';
import { colors, radius } from '../theme';
import { conditionLabel, extractErrorMessage, formatPrice } from '../utils/format';

export interface CommunityPostSubmitValues {
  channelId: string;
  title: string;
  content: string;
  imageUrl?: string | null;
  linkedListingId?: string | null;
}

interface AttachedProductPreview {
  id: string;
  title: string;
  price?: number | null;
  imageUrl?: string | null;
}

interface CommunityPostModalProps {
  visible: boolean;
  channels: CommunityChannel[];
  defaultChannelId?: string;
  editingPost?: CommunityPost | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (values: CommunityPostSubmitValues) => void;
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

// Modal tạo / chỉnh sửa bài viết cộng đồng đầy đủ: chủ đề, tiêu đề, nội dung, ảnh minh họa & đính kèm sản phẩm
export default function CommunityPostModal({
  visible,
  channels,
  defaultChannelId,
  editingPost,
  submitting,
  onClose,
  onSubmit,
}: CommunityPostModalProps) {
  const [channelId, setChannelId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [attachedListing, setAttachedListing] = useState<AttachedProductPreview | null>(null);

  const [listingPickerOpen, setListingPickerOpen] = useState(false);
  const [listingSearch, setListingSearch] = useState('');

  // Đồng bộ giá trị mỗi khi mở modal (tạo mới hoặc chỉnh sửa bài viết)
  useEffect(() => {
    if (!visible) return;
    if (editingPost) {
      setChannelId(editingPost.channelId || defaultChannelId || channels[0]?.id || '');
      setTitle(editingPost.title || '');
      setContent(editingPost.content || '');
      setImageUrl(editingPost.imageUrl || null);
      setAttachedListing(
        editingPost.linkedListing
          ? {
              id: editingPost.linkedListing.id,
              title: editingPost.linkedListing.title,
              price: editingPost.linkedListing.price,
              imageUrl: editingPost.linkedListing.imageUrl,
            }
          : null,
      );
    } else {
      setChannelId(defaultChannelId || channels[0]?.id || '');
      setTitle('');
      setContent('');
      setImageUrl(null);
      setAttachedListing(null);
    }
  }, [visible, editingPost, defaultChannelId, channels]);

  const listingsQuery = useQuery({
    queryKey: ['community-attach-listings', listingSearch.trim()],
    enabled: listingPickerOpen,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await listingApi.getListings({
        search: listingSearch.trim() || undefined,
        page: 0,
        size: 20,
        sortBy: 'createdAt',
        sortDirection: 'DESC',
      });
      return res.data?.content ?? [];
    },
  });

  const handlePickIllustration = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Cần quyền truy cập ảnh', 'Vui lòng cấp quyền thư viện ảnh để tải ảnh minh họa.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.82,
    });
    if (picked.canceled || !picked.assets[0]) return;
    setUploadingImg(true);
    try {
      const res = await uploadApi.uploadImage(picked.assets[0].uri, 'community');
      if (res.data?.url) {
        setImageUrl(res.data.url);
      }
    } catch (err) {
      Alert.alert('Không thể tải ảnh', extractErrorMessage(err));
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSave = () => {
    if (!channelId) {
      Alert.alert('Thiếu kênh thảo luận', 'Vui lòng chọn kênh đăng bài.');
      return;
    }
    if (title.trim().length < 5) {
      Alert.alert('Tiêu đề quá ngắn', 'Tiêu đề bài viết cần ít nhất 5 ký tự.');
      return;
    }
    if (content.trim().length < 10) {
      Alert.alert('Nội dung quá ngắn', 'Vui lòng nhập nội dung chi tiết hơn.');
      return;
    }
    onSubmit({
      channelId,
      title: title.trim(),
      content: content.trim(),
      imageUrl: imageUrl || null,
      linkedListingId: attachedListing?.id || null,
    });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Ionicons name="close" size={19} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {editingPost ? 'Chỉnh sửa bài viết' : 'Đăng bài thảo luận'}
          </Text>
          <TouchableOpacity
            style={[styles.submitBtn, (submitting || uploadingImg) && { opacity: 0.5 }]}
            disabled={submitting || uploadingImg}
            onPress={handleSave}
          >
            <Text style={styles.submitBtnText}>
              {submitting ? 'Đang lưu...' : editingPost ? 'Lưu thay đổi' : 'Đăng bài'}
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {/* Chủ đề */}
          <View style={styles.card}>
            <Text style={styles.fieldLabel}>Chủ đề thảo luận</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {channels.map((ch) => {
                const active = channelId === ch.id;
                return (
                  <TouchableOpacity
                    key={ch.id}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setChannelId(ch.id)}
                  >
                    <Ionicons
                      name={getChannelIcon(ch)}
                      size={14}
                      color={active ? '#fff' : colors.inkSoft}
                    />
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{ch.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Tiêu đề & Nội dung */}
          <View style={styles.card}>
            <View style={styles.fieldHeaderRow}>
              <Text style={styles.fieldLabel}>Tiêu đề bài viết</Text>
              <Text style={styles.charCount}>{title.trim().length}/150</Text>
            </View>
            <TextInput
              value={title}
              onChangeText={setTitle}
              maxLength={150}
              placeholder="VD: Nhờ anh em góp ý cấu hình PC Gaming 18 triệu..."
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />

            <View style={[styles.fieldHeaderRow, { marginTop: 6 }]}>
              <Text style={styles.fieldLabel}>Nội dung chi tiết</Text>
              <Text style={styles.charCount}>{content.trim().length} ký tự</Text>
            </View>
            <TextInput
              value={content}
              onChangeText={setContent}
              placeholder="Chia sẻ ngân sách, nhu cầu chơi game/làm việc hoặc đánh giá thực tế của bạn..."
              placeholderTextColor={colors.mutedLight}
              multiline
              style={[styles.input, { minHeight: 150, textAlignVertical: 'top' }]}
            />
          </View>

          {/* Ảnh minh họa */}
          <View style={styles.card}>
            <View style={styles.fieldHeaderRow}>
              <Text style={styles.fieldLabel}>Ảnh minh họa (tùy chọn)</Text>
              {imageUrl ? (
                <TouchableOpacity onPress={() => setImageUrl(null)}>
                  <Text style={styles.removeLink}>Gỡ ảnh</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {imageUrl ? (
              <View style={styles.imgPreviewWrap}>
                <Image source={{ uri: imageUrl }} style={styles.imgPreview} resizeMode="cover" />
                <TouchableOpacity
                  style={styles.changeImgOverlay}
                  onPress={() => void handlePickIllustration()}
                  disabled={uploadingImg}
                >
                  <Ionicons name="camera" size={14} color="#fff" />
                  <Text style={styles.changeImgText}>Đổi ảnh</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.attachActionBtn}
                onPress={() => void handlePickIllustration()}
                disabled={uploadingImg}
              >
                {uploadingImg ? (
                  <ActivityIndicator size="small" color="#4f46e5" />
                ) : (
                  <Ionicons name="image-outline" size={20} color="#4f46e5" />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.attachTitle}>
                    {uploadingImg ? 'Đang tải ảnh lên...' : 'Thêm ảnh minh họa từ thư viện'}
                  </Text>
                  <Text style={styles.attachSub}>
                    Ảnh chụp dàn máy, cấu hình CPU-Z, nhiệt độ hoặc sản phẩm cần hỏi
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.mutedLight} />
              </TouchableOpacity>
            )}
          </View>

          {/* Đính kèm sản phẩm */}
          <View style={styles.card}>
            <View style={styles.fieldHeaderRow}>
              <Text style={styles.fieldLabel}>Đính kèm sản phẩm đang bán (tùy chọn)</Text>
              {attachedListing ? (
                <TouchableOpacity onPress={() => setAttachedListing(null)}>
                  <Text style={styles.removeLink}>Gỡ sản phẩm</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {attachedListing ? (
              <View style={styles.attachedCard}>
                {attachedListing.imageUrl ? (
                  <Image source={{ uri: attachedListing.imageUrl }} style={styles.attachedThumb} />
                ) : (
                  <View style={[styles.attachedThumb, styles.imgFallback]}>
                    <Ionicons name="pricetag-outline" size={18} color={colors.mutedLight} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.attachedName} numberOfLines={2}>
                    {attachedListing.title}
                  </Text>
                  {attachedListing.price != null ? (
                    <Text style={styles.attachedPrice}>{formatPrice(attachedListing.price)}</Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  style={styles.changeProductBtn}
                  onPress={() => setListingPickerOpen(true)}
                >
                  <Text style={styles.changeProductText}>Đổi</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.attachActionBtn}
                onPress={() => {
                  setListingSearch('');
                  setListingPickerOpen(true);
                }}
              >
                <Ionicons name="pricetag-outline" size={19} color="#0284c7" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.attachTitle}>Chọn sản phẩm để đính kèm</Text>
                  <Text style={styles.attachSub}>
                    Mọi người có thể bấm xem thẳng tin đăng để tư vấn hoặc kiểm tra giá
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.mutedLight} />
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>

        {/* Sub-modal chọn sản phẩm đính kèm */}
        <Modal
          visible={listingPickerOpen}
          animationType="slide"
          onRequestClose={() => setListingPickerOpen(false)}
        >
          <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
            <View style={styles.modalHeader}>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setListingPickerOpen(false)}
              >
                <Ionicons name="arrow-back" size={19} color="#fff" />
              </TouchableOpacity>
              <Text style={styles.headerTitle}>Chọn sản phẩm đính kèm</Text>
              <View style={{ width: 34 }} />
            </View>

            <View style={styles.searchWrap}>
              <Ionicons name="search" size={17} color={colors.muted} />
              <TextInput
                value={listingSearch}
                onChangeText={setListingSearch}
                placeholder="Tìm tên sản phẩm (RTX 4060, Ryzen 5...)"
                placeholderTextColor={colors.mutedLight}
                style={styles.searchInput}
                autoFocus
              />
              {listingSearch.length > 0 ? (
                <TouchableOpacity onPress={() => setListingSearch('')}>
                  <Ionicons name="close-circle" size={17} color={colors.mutedLight} />
                </TouchableOpacity>
              ) : null}
            </View>

            {listingsQuery.isPending ? (
              <View style={styles.center}>
                <ActivityIndicator size="large" color={colors.primary} />
              </View>
            ) : (
              <FlatList<ListingSummary>
                data={listingsQuery.data ?? []}
                keyExtractor={(item) => item.id}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.pickerList}
                ListEmptyComponent={
                  <View style={styles.center}>
                    <Text style={styles.emptyText}>Không tìm thấy sản phẩm phù hợp.</Text>
                  </View>
                }
                renderItem={({ item }) => {
                  const thumb =
                    item.primaryImageUrl ||
                    item.images?.find((i) => i.isPrimary)?.url ||
                    item.images?.[0]?.url ||
                    null;
                  const isPicked = attachedListing?.id === item.id;
                  return (
                    <TouchableOpacity
                      style={[styles.listingRow, isPicked && styles.listingRowPicked]}
                      onPress={() => {
                        setAttachedListing({
                          id: item.id,
                          title: item.title,
                          price: item.price,
                          imageUrl: thumb,
                        });
                        setListingPickerOpen(false);
                      }}
                    >
                      {thumb ? (
                        <Image source={{ uri: thumb }} style={styles.attachedThumb} />
                      ) : (
                        <View style={[styles.attachedThumb, styles.imgFallback]}>
                          <Ionicons name="cube-outline" size={18} color={colors.mutedLight} />
                        </View>
                      )}
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.attachedName} numberOfLines={2}>
                          {item.title}
                        </Text>
                        <Text style={styles.attachedPrice}>{formatPrice(item.price)}</Text>
                        <Text style={styles.attachSub}>
                          {conditionLabel(item.itemCondition)}
                          {item.city ? ` · ${item.city}` : ''}
                        </Text>
                      </View>
                      <Ionicons
                        name={isPicked ? 'checkmark-circle' : 'add-circle-outline'}
                        size={22}
                        color={isPicked ? '#4f46e5' : colors.muted}
                      />
                    </TouchableOpacity>
                  );
                }}
              />
            )}
          </SafeAreaView>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: '#0f172a',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 15, fontWeight: '800', color: '#fff' },
  submitBtn: {
    backgroundColor: '#4f46e5',
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  submitBtnText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
  body: { padding: 14, gap: 12, paddingBottom: 32 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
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
  fieldLabel: { fontSize: 13.5, fontWeight: '800', color: colors.ink },
  charCount: { fontSize: 11, color: colors.muted },
  removeLink: { fontSize: 12, fontWeight: '700', color: colors.danger },
  chipsRow: { gap: 8, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: '#0f172a', borderColor: '#0f172a' },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  chipTextActive: { color: '#fff' },
  input: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
  },
  attachActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
  },
  attachTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  attachSub: { fontSize: 11.5, color: colors.muted, marginTop: 2, lineHeight: 16 },
  imgPreviewWrap: { position: 'relative', borderRadius: 12, overflow: 'hidden' },
  imgPreview: { width: '100%', height: 190, backgroundColor: colors.surfaceMuted },
  changeImgOverlay: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15,23,42,0.78)',
    borderRadius: radius.full,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  changeImgText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  attachedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: '#c7d2fe',
    borderRadius: 12,
    padding: 10,
  },
  attachedThumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  attachedName: { fontSize: 13, fontWeight: '700', color: colors.ink },
  attachedPrice: { fontSize: 13, fontWeight: '800', color: colors.danger, marginTop: 2 },
  changeProductBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: '#eef2ff',
  },
  changeProductText: { fontSize: 11.5, fontWeight: '700', color: '#4f46e5' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.ink },
  pickerList: { padding: 14, paddingTop: 4, gap: 9 },
  listingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
  },
  listingRowPicked: { borderColor: '#4f46e5', backgroundColor: '#fafaff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36 },
  emptyText: { fontSize: 13, color: colors.muted },
});
