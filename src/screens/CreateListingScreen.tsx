import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { listingApi, uploadApi, type CategoryItem } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage } from '../utils/format';

const CONDITIONS = [
  { key: 'NEW', label: 'Mới 100%' },
  { key: 'LIKE_NEW', label: 'Như mới' },
  { key: 'GOOD', label: 'Tốt' },
  { key: 'FAIR', label: 'Khá' },
];

function flattenLeaves(tree: CategoryItem[]): CategoryItem[] {
  const out: CategoryItem[] = [];
  for (const cat of tree) {
    if (cat.children && cat.children.length > 0) {
      out.push(...flattenLeaves(cat.children));
    } else {
      out.push(cat);
    }
  }
  return out;
}

export default function CreateListingScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'CreateListing'>>();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const hasShop = user?.role === 'SELLER';

  const [listingScope, setListingScope] = useState<'PERSONAL' | 'SHOP'>(
    route.params?.defaultScope === 'SHOP' && hasShop ? 'SHOP' : 'PERSONAL',
  );
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [itemCondition, setItemCondition] = useState('LIKE_NEW');
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<Array<{ url: string; publicId?: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const categoriesQuery = useQuery({
    queryKey: ['categories-flat-leaves'],
    staleTime: 5 * 60_000,
    queryFn: async () => flattenLeaves((await listingApi.getCategories()).data ?? []),
  });

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);

  const handlePickImage = async () => {
    if (images.length >= 6) {
      Alert.alert('Giới hạn ảnh', 'Tối đa 6 ảnh cho mỗi tin đăng.');
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Thiếu quyền truy cập', 'Vui lòng cấp quyền thư viện ảnh để chọn hình sản phẩm.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: true,
    });
    if (picked.canceled || !picked.assets?.[0]?.uri) return;

    setUploading(true);
    try {
      const res = await uploadApi.uploadImage(picked.assets[0].uri, 'listings');
      if (res.data?.url) {
        setImages((prev) => [...prev, { url: res.data.url, publicId: res.data.publicId }]);
      }
    } catch (err) {
      Alert.alert('Lỗi tải ảnh', extractErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (!categoryId) {
      Alert.alert('Thiếu danh mục', 'Vui lòng chọn danh mục linh kiện.');
      return;
    }
    if (title.trim().length < 5) {
      Alert.alert('Tiêu đề quá ngắn', 'Tiêu đề cần tối thiểu 5 ký tự.');
      return;
    }
    const numericPrice = Number(price.replace(/[^\d]/g, ''));
    if (!numericPrice || numericPrice <= 0) {
      Alert.alert('Giá không hợp lệ', 'Vui lòng nhập giá bán lớn hơn 0.');
      return;
    }
    if (description.trim().length < 10) {
      Alert.alert('Mô tả quá ngắn', 'Vui lòng nhập mô tả sản phẩm chi tiết hơn.');
      return;
    }
    if (images.length === 0) {
      Alert.alert('Thiếu hình ảnh', 'Hãy tải lên ít nhất 1 ảnh sản phẩm.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await listingApi.createListing(
        {
          categoryId,
          title: title.trim(),
          description: description.trim(),
          price: numericPrice,
          itemCondition,
          quantity: Math.max(1, Number(quantity.replace(/[^\d]/g, '')) || 1),
          listingScope,
          images: images.map((img, idx) => ({
            url: img.url,
            publicId: img.publicId,
            isPrimary: idx === 0,
            sortOrder: idx,
          })),
        },
        listingScope,
      );
      void queryClient.invalidateQueries({ queryKey: ['listings'] });
      void queryClient.invalidateQueries({ queryKey: ['my-listings'] });
      Alert.alert('Đăng tin thành công!', 'Tin đăng của bạn đã được gửi lên hệ thống TechMarket.', [
        {
          text: 'Xem tin đăng',
          onPress: () => {
            if (res.data?.id) {
              navigation.replace('ListingDetail', { listingId: res.data.id });
            } else {
              navigation.goBack();
            }
          },
        },
      ]);
    } catch (err) {
      Alert.alert('Đăng tin thất bại', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Đăng tin bán sản phẩm</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Identity Scope Selector */}
        {hasShop && (
          <View style={styles.card}>
            <Text style={styles.label}>Đăng tin với tư cách</Text>
            <View style={styles.toggleRow}>
              <TouchableOpacity
                style={[styles.toggleBtn, listingScope === 'PERSONAL' && styles.toggleActive]}
                onPress={() => setListingScope('PERSONAL')}
              >
                <Ionicons
                  name="person-outline"
                  size={15}
                  color={listingScope === 'PERSONAL' ? '#fff' : colors.inkSoft}
                />
                <Text style={[styles.toggleText, listingScope === 'PERSONAL' && { color: '#fff' }]}>
                  Cá nhân
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.toggleBtn, listingScope === 'SHOP' && styles.toggleShopActive]}
                onPress={() => setListingScope('SHOP')}
              >
                <Ionicons
                  name="storefront-outline"
                  size={15}
                  color={listingScope === 'SHOP' ? colors.lavenderText : colors.inkSoft}
                />
                <Text
                  style={[
                    styles.toggleText,
                    listingScope === 'SHOP' && { color: colors.lavenderText },
                  ]}
                >
                  Cửa hàng
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Photos */}
        <View style={styles.card}>
          <Text style={styles.label}>Hình ảnh sản phẩm ({images.length}/6)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
            <TouchableOpacity
              style={styles.addPhotoBtn}
              disabled={uploading}
              onPress={() => void handlePickImage()}
            >
              {uploading ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <>
                  <Ionicons name="camera-outline" size={22} color={colors.inkSoft} />
                  <Text style={styles.addPhotoText}>Thêm ảnh</Text>
                </>
              )}
            </TouchableOpacity>

            {images.map((img, idx) => (
              <View key={`${img.url}-${idx}`} style={styles.photoItem}>
                <Image source={{ uri: img.url }} style={styles.photoImg} />
                <TouchableOpacity
                  style={styles.photoDel}
                  onPress={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Ionicons name="close" size={12} color="#fff" />
                </TouchableOpacity>
                {idx === 0 && (
                  <View style={styles.primaryTag}>
                    <Text style={styles.primaryTagText}>Ảnh bìa</Text>
                  </View>
                )}
              </View>
            ))}
          </ScrollView>
        </View>

        {/* Category */}
        <View style={styles.card}>
          <Text style={styles.label}>Danh mục linh kiện *</Text>
          <View style={styles.chipWrap}>
            {categories.map((cat) => {
              const active = categoryId === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setCategoryId(cat.id)}
                >
                  <Text style={[styles.chipText, active && { color: '#fff' }]}>{cat.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Details */}
        <View style={styles.card}>
          <Text style={styles.label}>Tiêu đề tin đăng *</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="VD: Card màn hình MSI RTX 4060 Ventus 2X 8GB..."
            placeholderTextColor={colors.mutedLight}
            style={styles.input}
          />

          <View style={styles.twoCol}>
            <View style={{ flex: 2 }}>
              <Text style={styles.label}>Giá bán (VNĐ) *</Text>
              <TextInput
                value={price}
                onChangeText={(t) => setPrice(t.replace(/[^\d]/g, ''))}
                keyboardType="number-pad"
                placeholder="6500000"
                placeholderTextColor={colors.mutedLight}
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Số lượng</Text>
              <TextInput
                value={quantity}
                onChangeText={(t) => setQuantity(t.replace(/[^\d]/g, ''))}
                keyboardType="number-pad"
                placeholder="1"
                placeholderTextColor={colors.mutedLight}
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.label}>Tình trạng *</Text>
          <View style={styles.chipWrap}>
            {CONDITIONS.map((c) => {
              const active = itemCondition === c.key;
              return (
                <TouchableOpacity
                  key={c.key}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setItemCondition(c.key)}
                >
                  <Text style={[styles.chipText, active && { color: '#fff' }]}>{c.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Mô tả chi tiết *</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Tình trạng sử dụng, thời gian bảo hành, phụ kiện đi kèm..."
            placeholderTextColor={colors.mutedLight}
            multiline
            style={[styles.input, { minHeight: 110, textAlignVertical: 'top' }]}
          />
        </View>

        <TouchableOpacity
          style={[styles.submitBtn, submitting && { opacity: 0.5 }]}
          disabled={submitting}
          onPress={() => void handleSubmit()}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitText}>Đăng tin ngay</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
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
  topTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  scroll: { padding: 14, gap: 12, paddingBottom: 32 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  label: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
  toggleRow: { flexDirection: 'row', gap: 8 },
  toggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingVertical: 10,
  },
  toggleActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  toggleShopActive: { backgroundColor: colors.lavenderBg, borderColor: colors.lavenderBorder },
  toggleText: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
  photoRow: { gap: 10 },
  addPhotoBtn: {
    width: 84,
    height: 84,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.bg,
  },
  addPhotoText: { fontSize: 11, fontWeight: '600', color: colors.inkSoft },
  photoItem: { width: 84, height: 84, borderRadius: radius.md, overflow: 'hidden', position: 'relative' },
  photoImg: { width: '100%', height: '100%' },
  photoDel: {
    position: 'absolute',
    right: 4,
    top: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15,23,42,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryTag: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(15,23,42,0.72)',
    paddingVertical: 2,
    alignItems: 'center',
  },
  primaryTagText: { color: '#fff', fontSize: 9, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  chipActive: { backgroundColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  twoCol: { flexDirection: 'row', gap: 10 },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  submitText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
