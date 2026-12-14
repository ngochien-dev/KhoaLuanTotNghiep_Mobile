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
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  aiApi,
  listingApi,
  uploadApi,
  type CategoryItem,
  type CategorySpecField,
} from '../services/api';
import { fetchVnProvinces } from '../services/locationApi';
import CategoryPickerModal, { getCategoryIconName } from '../components/CategoryPickerModal';
import LocationPickerModal from '../components/LocationPickerModal';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatPrice } from '../utils/format';

const CONDITIONS = [
  { key: 'NEW', label: 'Mới 100%' },
  { key: 'LIKE_NEW', label: 'Như mới' },
  { key: 'GOOD', label: 'Tốt' },
  { key: 'FAIR', label: 'Khá' },
];

interface ExtraSpecRow {
  id: string;
  key: string;
  value: string;
}

// Tìm danh mục theo id cùng tên danh mục cha (nếu có) trong cây danh mục
function findCategoryWithParent(
  tree: CategoryItem[],
  targetId: number | null,
): { category: CategoryItem; parentName?: string } | null {
  if (!targetId) return null;
  for (const cat of tree) {
    if (cat.id === targetId) return { category: cat };
    if (cat.children && cat.children.length > 0) {
      for (const ch of cat.children) {
        if (ch.id === targetId) return { category: ch, parentName: cat.name };
        const nested = findCategoryWithParent(ch.children ?? [], targetId);
        if (nested) return nested;
      }
    }
  }
  return null;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function CreateListingScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();

  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);

  const [itemCondition, setItemCondition] = useState('LIKE_NEW');
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [description, setDescription] = useState('');

  // Khu vực giao dịch chuẩn Tỉnh/Thành phố Việt Nam
  const [city, setCity] = useState('');
  const [provincePickerOpen, setProvincePickerOpen] = useState(false);

  // Thông số kỹ thuật động theo category.specTemplate + thông số bổ sung
  const [specValues, setSpecValues] = useState<Record<string, string | boolean>>({});
  const [extraSpecs, setExtraSpecs] = useState<ExtraSpecRow[]>([]);

  // Thông tin đóng gói vận chuyển (tùy chọn, thu gọn)
  const [showShippingBox, setShowShippingBox] = useState(false);
  const [weightGrams, setWeightGrams] = useState('');
  const [lengthCm, setLengthCm] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [heightCm, setHeightCm] = useState('');

  const [images, setImages] = useState<Array<{ url: string; publicId?: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiBannerText, setAiBannerText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const categoriesQuery = useQuery({
    queryKey: ['categories-tree'],
    staleTime: 5 * 60_000,
    queryFn: async () => (await listingApi.getCategories()).data ?? [],
  });

  const provincesQuery = useQuery({
    queryKey: ['vn-provinces'],
    staleTime: 24 * 60 * 60_000,
    queryFn: fetchVnProvinces,
  });

  const categoriesTree = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const selectedCategoryInfo = useMemo(
    () => findCategoryWithParent(categoriesTree, categoryId),
    [categoriesTree, categoryId],
  );
  const selectedCategory = selectedCategoryInfo?.category ?? null;
  const specFields: CategorySpecField[] = useMemo(
    () => selectedCategory?.specTemplate?.fields ?? [],
    [selectedCategory],
  );

  const numericPrice = Number(price.replace(/[^\d]/g, '')) || 0;
  const publicIds = useMemo(
    () => images.map((i) => i.publicId).filter((id): id is string => Boolean(id)),
    [images],
  );

  const handleSelectCategory = (cat: CategoryItem | null) => {
    if (!cat) return;
    if (cat.id !== categoryId) {
      setCategoryId(cat.id);
      setSpecValues({});
    }
    setCategoryPickerOpen(false);
  };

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
      quality: 0.82,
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

  // Phân tích ảnh bằng AI Vision để tự động điền danh mục, tiêu đề, mô tả & thông số kỹ thuật như bản Web
  const handleAnalyzeWithAi = async () => {
    if (publicIds.length === 0) {
      Alert.alert('Cần ảnh sản phẩm', 'Vui lòng tải lên ít nhất 1 ảnh để AI nhận diện thông số.');
      return;
    }
    setAnalyzingAi(true);
    setAiBannerText(null);
    try {
      const started = await aiApi.createListingAnalysis(publicIds, categoryId ?? undefined);
      const analysisId = started.data?.id;
      if (!analysisId) {
        throw new Error('Không khởi tạo được phiên phân tích AI.');
      }

      let finalData = started.data;
      for (let attempt = 0; attempt < 15; attempt += 1) {
        if (finalData.status === 'COMPLETED' || finalData.status === 'FAILED') break;
        await sleep(2000);
        const polled = await aiApi.getListingAnalysis(analysisId);
        finalData = polled.data;
      }

      if (finalData.status === 'FAILED') {
        Alert.alert(
          'AI chưa nhận diện được',
          finalData.error?.message || 'Ảnh chưa đủ rõ thông tin. Bạn vui lòng nhập thủ công nhé.',
        );
        return;
      }

      const result = finalData.result;
      if (!result) {
        Alert.alert('Chưa có kết quả', 'AI xử lý quá lâu, bạn vui lòng thử lại sau ít giây.');
        return;
      }

      if (result.categoryId && findCategoryWithParent(categoriesTree, result.categoryId)) {
        setCategoryId(result.categoryId);
      }
      if (result.title) setTitle(result.title);
      if (result.description) setDescription(result.description);

      if (result.specifications) {
        const nextSpecs: Record<string, string | boolean> = {};
        for (const [k, v] of Object.entries(result.specifications)) {
          if (v === null || v === undefined || String(v).trim() === '') continue;
          nextSpecs[k] = typeof v === 'boolean' ? v : String(v);
        }
        setSpecValues(nextSpecs);
      }

      if (result.extraSpecifications) {
        const extraRows = Object.entries(result.extraSpecifications)
          .filter(([k, v]) => k.trim() && String(v ?? '').trim())
          .map(([k, v], idx) => ({
            id: `ai-extra-${Date.now()}-${idx}`,
            key: k,
            value: String(v),
          }));
        if (extraRows.length > 0) setExtraSpecs(extraRows);
      }

      setAiBannerText('AI đã tự động điền thông tin từ ảnh! Hãy kiểm tra lại và nhập giá bán.');
    } catch (err) {
      Alert.alert('Lỗi phân tích AI', extractErrorMessage(err));
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleUpdateSpec = (key: string, value: string | boolean) => {
    setSpecValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleAddExtraSpec = () => {
    setExtraSpecs((prev) => [...prev, { id: `extra-${Date.now()}`, key: '', value: '' }]);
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

    // Gom các thông số kỹ thuật hợp lệ từ template danh mục & thông số bổ sung
    const specifications: Record<string, unknown> = {};
    for (const field of specFields) {
      const raw = specValues[field.key];
      if (raw === undefined || raw === null) continue;
      if (field.type === 'boolean') {
        specifications[field.key] = Boolean(raw);
      } else if (field.type === 'number') {
        const str = String(raw).trim();
        if (!str) continue;
        const parsed = Number(str.replace(',', '.'));
        specifications[field.key] = Number.isFinite(parsed) ? parsed : str;
      } else {
        const str = String(raw).trim();
        if (str) specifications[field.key] = str;
      }
    }
    for (const row of extraSpecs) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (k && v) specifications[k] = v;
    }

    const payload: Record<string, unknown> = {
      categoryId,
      title: title.trim(),
      description: description.trim(),
      price: numericPrice,
      itemCondition,
      quantity: Math.max(1, Number(quantity.replace(/[^\d]/g, '')) || 1),
      listingScope: 'PERSONAL',
      images: images.map((img, idx) => ({
        url: img.url,
        publicId: img.publicId,
        isPrimary: idx === 0,
        sortOrder: idx,
      })),
    };

    if (Object.keys(specifications).length > 0) {
      payload.specifications = specifications;
    }
    if (city.trim()) {
      payload.city = city.trim();
    }
    const wGrams = Number(weightGrams.replace(/[^\d]/g, ''));
    const lCm = Number(lengthCm.replace(/[^\d]/g, ''));
    const wCm = Number(widthCm.replace(/[^\d]/g, ''));
    const hCm = Number(heightCm.replace(/[^\d]/g, ''));
    if (wGrams > 0) payload.packageWeightGrams = wGrams;
    if (lCm > 0) payload.packageLengthCm = lCm;
    if (wCm > 0) payload.packageWidthCm = wCm;
    if (hCm > 0) payload.packageHeightCm = hCm;

    setSubmitting(true);
    try {
      const res = await listingApi.createListing(payload);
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
          <Ionicons name="arrow-back" size={20} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.topTitle}>Đăng tin bán sản phẩm</Text>
          <Text style={styles.topSub}>Đầy đủ thông số chuẩn như bản Web</Text>
        </View>
        <View style={{ width: 34 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* 1. Hình ảnh + AI tự điền thông tin từ ảnh */}
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="images-outline" size={16} color="#4f46e5" />
            <Text style={styles.cardHeading}>Hình ảnh sản phẩm ({images.length}/6) *</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.photoRow}
          >
            <TouchableOpacity
              style={styles.addPhotoBtn}
              disabled={uploading}
              onPress={() => void handlePickImage()}
            >
              {uploading ? (
                <ActivityIndicator color="#4f46e5" />
              ) : (
                <>
                  <Ionicons name="camera-outline" size={22} color="#4f46e5" />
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

          <TouchableOpacity
            style={[
              styles.aiFillBtn,
              (publicIds.length === 0 || analyzingAi) && styles.aiFillBtnDisabled,
            ]}
            disabled={publicIds.length === 0 || analyzingAi}
            onPress={() => void handleAnalyzeWithAi()}
          >
            {analyzingAi ? (
              <ActivityIndicator size="small" color={colors.lavenderText} />
            ) : (
              <Ionicons name="sparkles" size={16} color={colors.lavenderText} />
            )}
            <Text style={styles.aiFillBtnText}>
              {analyzingAi
                ? 'AI đang đọc ảnh & trích xuất thông số...'
                : 'AI tự điền danh mục, mô tả & thông số từ ảnh'}
            </Text>
          </TouchableOpacity>

          {aiBannerText ? (
            <View style={styles.aiSuccessBanner}>
              <Ionicons name="checkmark-circle" size={16} color={colors.sageText} />
              <Text style={styles.aiSuccessText}>{aiBannerText}</Text>
            </View>
          ) : null}
        </View>

        {/* 2. Danh mục linh kiện (chọn theo cây đầy đủ Cha -> Con) */}
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="grid-outline" size={16} color="#0284c7" />
            <Text style={styles.cardHeading}>Danh mục linh kiện *</Text>
          </View>
          <TouchableOpacity
            style={[styles.selectorBtn, selectedCategory && styles.selectorBtnFilled]}
            onPress={() => setCategoryPickerOpen(true)}
          >
            <View style={styles.selectorIcon}>
              <Ionicons
                name={selectedCategory ? getCategoryIconName(selectedCategory) : 'apps-outline'}
                size={18}
                color={selectedCategory ? '#4f46e5' : colors.muted}
              />
            </View>
            <View style={{ flex: 1 }}>
              {selectedCategory ? (
                <>
                  {selectedCategoryInfo?.parentName ? (
                    <Text style={styles.selectorParent}>{selectedCategoryInfo.parentName}</Text>
                  ) : null}
                  <Text style={styles.selectorValue}>{selectedCategory.name}</Text>
                </>
              ) : (
                <Text style={styles.selectorPlaceholder}>
                  Chọn danh mục (VD: VGA, CPU, Mainboard, RAM, Laptop...)
                </Text>
              )}
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </TouchableOpacity>
        </View>

        {/* 3. Thông số kỹ thuật động theo danh mục đã chọn (VD: VGA -> VRAM, Hãng chip, Chiều dài mm, TDP...) */}
        {selectedCategory ? (
          <View style={styles.card}>
            <View style={styles.cardTitleRow}>
              <Ionicons name="hardware-chip-outline" size={16} color="#7c3aed" />
              <Text style={styles.cardHeading}>
                Thông số kỹ thuật ({selectedCategory.name})
              </Text>
            </View>
            <Text style={styles.specHelperText}>
              Điền thông số chuẩn giúp người mua dễ lọc tương thích khi Tự Build PC & AI kiểm chứng tin cậy hơn.
            </Text>

            {specFields.length > 0 ? (
              <View style={{ gap: 12 }}>
                {specFields.map((field) => {
                  const val = specValues[field.key];
                  return (
                    <View key={field.key} style={{ gap: 6 }}>
                      <Text style={styles.label}>
                        {field.label}
                        {field.unit ? ` (${field.unit})` : ''}
                      </Text>

                      {field.type === 'select' && field.options && field.options.length > 0 ? (
                        <View style={styles.chipWrap}>
                          {field.options.map((opt) => {
                            const active = String(val ?? '') === opt;
                            return (
                              <TouchableOpacity
                                key={opt}
                                style={[styles.chip, active && styles.chipActive]}
                                onPress={() => handleUpdateSpec(field.key, active ? '' : opt)}
                              >
                                <Text style={[styles.chipText, active && { color: '#fff' }]}>
                                  {opt}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      ) : field.type === 'boolean' ? (
                        <View style={styles.boolRow}>
                          {[
                            { label: 'Có', value: true },
                            { label: 'Không', value: false },
                          ].map((opt) => {
                            const active = val === opt.value;
                            return (
                              <TouchableOpacity
                                key={opt.label}
                                style={[styles.boolBtn, active && styles.boolBtnActive]}
                                onPress={() => handleUpdateSpec(field.key, opt.value)}
                              >
                                <Text
                                  style={[styles.boolBtnText, active && { color: '#fff' }]}
                                >
                                  {opt.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      ) : (
                        <View style={styles.unitInputWrap}>
                          <TextInput
                            value={typeof val === 'string' ? val : ''}
                            onChangeText={(t) => handleUpdateSpec(field.key, t)}
                            keyboardType={field.type === 'number' ? 'numeric' : 'default'}
                            placeholder={field.placeholder || `Nhập ${field.label.toLowerCase()}...`}
                            placeholderTextColor={colors.mutedLight}
                            style={styles.unitInput}
                          />
                          {field.unit ? (
                            <View style={styles.unitTag}>
                              <Text style={styles.unitTagText}>{field.unit}</Text>
                            </View>
                          ) : null}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.emptySpecHint}>
                Danh mục này chưa có mẫu thông số cố định. Bạn có thể thêm thông số tùy chỉnh bên dưới.
              </Text>
            )}

            {/* Thông số bổ sung tùy chỉnh */}
            {extraSpecs.length > 0 ? (
              <View style={styles.extraSpecsWrap}>
                <Text style={styles.label}>Thông số bổ sung</Text>
                {extraSpecs.map((row) => (
                  <View key={row.id} style={styles.extraSpecRow}>
                    <TextInput
                      value={row.key}
                      onChangeText={(t) =>
                        setExtraSpecs((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, key: t } : r)),
                        )
                      }
                      placeholder="Tên (VD: Bảo hành)"
                      placeholderTextColor={colors.mutedLight}
                      style={[styles.input, { flex: 1 }]}
                    />
                    <TextInput
                      value={row.value}
                      onChangeText={(t) =>
                        setExtraSpecs((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, value: t } : r)),
                        )
                      }
                      placeholder="Giá trị (VD: 12 tháng)"
                      placeholderTextColor={colors.mutedLight}
                      style={[styles.input, { flex: 1 }]}
                    />
                    <TouchableOpacity
                      style={styles.extraDelBtn}
                      onPress={() => setExtraSpecs((prev) => prev.filter((r) => r.id !== row.id))}
                    >
                      <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}

            <TouchableOpacity style={styles.addSpecBtn} onPress={handleAddExtraSpec}>
              <Ionicons name="add-circle-outline" size={16} color="#4f46e5" />
              <Text style={styles.addSpecBtnText}>Thêm dòng thông số khác</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* 4. Thông tin cơ bản, Giá, Tình trạng & Khu vực chuẩn */}
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="document-text-outline" size={16} color="#059669" />
            <Text style={styles.cardHeading}>Thông tin chi tiết</Text>
          </View>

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
              {numericPrice > 0 ? (
                <Text style={styles.pricePreview}>{formatPrice(numericPrice)}</Text>
              ) : null}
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

          {/* Chọn Tỉnh/Thành phố chính thức */}
          <Text style={styles.label}>Khu vực giao dịch (Tỉnh / Thành phố)</Text>
          <TouchableOpacity
            style={[styles.selectorBtn, city ? styles.selectorBtnFilled : null]}
            onPress={() => setProvincePickerOpen(true)}
          >
            <Ionicons name="location-outline" size={18} color={city ? '#4f46e5' : colors.muted} />
            <Text style={[styles.selectorValue, !city && styles.selectorPlaceholder, { flex: 1 }]}>
              {city || 'Chọn Tỉnh / Thành phố...'}
            </Text>
            {city ? (
              <TouchableOpacity onPress={() => setCity('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close-circle" size={18} color={colors.mutedLight} />
              </TouchableOpacity>
            ) : (
              <Ionicons name="chevron-forward" size={17} color={colors.muted} />
            )}
          </TouchableOpacity>

          <Text style={styles.label}>Mô tả chi tiết *</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Tình trạng sử dụng, lịch sử bảo hành, phụ kiện/hộp đi kèm, hỗ trợ bao test..."
            placeholderTextColor={colors.mutedLight}
            multiline
            style={[styles.input, { minHeight: 115, textAlignVertical: 'top' }]}
          />
        </View>

        {/* 5. Thông tin đóng gói vận chuyển (tùy chọn, thu gọn) */}
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.collapsibleHeader}
            onPress={() => setShowShippingBox((v) => !v)}
          >
            <View style={styles.cardTitleRow}>
              <Ionicons name="cube-outline" size={16} color="#d97706" />
              <Text style={styles.cardHeading}>Kích thước & cân nặng đóng gói (tùy chọn)</Text>
            </View>
            <Ionicons
              name={showShippingBox ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.muted}
            />
          </TouchableOpacity>

          {showShippingBox ? (
            <View style={{ gap: 10 }}>
              <Text style={styles.specHelperText}>
                Dùng để ước tính chính xác phí vận chuyển giao hàng tận nơi.
              </Text>
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Cân nặng (gram)</Text>
                  <TextInput
                    value={weightGrams}
                    onChangeText={(t) => setWeightGrams(t.replace(/[^\d]/g, ''))}
                    keyboardType="number-pad"
                    placeholder="VD: 1200"
                    placeholderTextColor={colors.mutedLight}
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Dài (cm)</Text>
                  <TextInput
                    value={lengthCm}
                    onChangeText={(t) => setLengthCm(t.replace(/[^\d]/g, ''))}
                    keyboardType="number-pad"
                    placeholder="VD: 30"
                    placeholderTextColor={colors.mutedLight}
                    style={styles.input}
                  />
                </View>
              </View>
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Rộng (cm)</Text>
                  <TextInput
                    value={widthCm}
                    onChangeText={(t) => setWidthCm(t.replace(/[^\d]/g, ''))}
                    keyboardType="number-pad"
                    placeholder="VD: 20"
                    placeholderTextColor={colors.mutedLight}
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Cao (cm)</Text>
                  <TextInput
                    value={heightCm}
                    onChangeText={(t) => setHeightCm(t.replace(/[^\d]/g, ''))}
                    keyboardType="number-pad"
                    placeholder="VD: 10"
                    placeholderTextColor={colors.mutedLight}
                    style={styles.input}
                  />
                </View>
              </View>
            </View>
          ) : null}
        </View>

        <TouchableOpacity
          style={[styles.submitBtn, submitting && { opacity: 0.55 }]}
          disabled={submitting}
          onPress={() => void handleSubmit()}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Ionicons name="checkmark-circle" size={18} color="#fff" />
              <Text style={styles.submitText}>Đăng tin ngay</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* Modal chọn danh mục dạng cây (chế độ chỉ chọn danh mục lá) */}
      <CategoryPickerModal
        visible={categoryPickerOpen}
        categoriesTree={categoriesTree}
        selectedId={categoryId}
        mode="leaf"
        title="Chọn danh mục linh kiện"
        onSelect={handleSelectCategory}
        onClose={() => setCategoryPickerOpen(false)}
      />

      {/* Modal chọn Tỉnh / Thành phố chính thức */}
      <LocationPickerModal
        visible={provincePickerOpen}
        title="Chọn Tỉnh / Thành phố"
        placeholder="Tìm tỉnh, thành phố (VD: Hồ Chí Minh, Hà Nội)..."
        items={(provincesQuery.data ?? []).map((p) => ({ code: p.code, name: p.name }))}
        loading={provincesQuery.isPending}
        selectedName={city}
        onSelect={(item) => {
          setCity(item.name);
          setProvincePickerOpen(false);
        }}
        onClose={() => setProvincePickerOpen(false)}
      />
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
    paddingVertical: 11,
    backgroundColor: '#0f172a',
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { fontSize: 15.5, fontWeight: '800', color: '#fff' },
  topSub: { fontSize: 11, color: '#94a3b8', marginTop: 1 },
  scroll: { padding: 14, gap: 12, paddingBottom: 36 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
    elevation: 1,
  },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cardHeading: { fontSize: 14.5, fontWeight: '800', color: colors.ink },
  label: { fontSize: 12.5, fontWeight: '700', color: colors.inkSoft },
  specHelperText: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  emptySpecHint: { fontSize: 12.5, color: colors.muted, fontStyle: 'italic' },
  photoRow: { gap: 10 },
  addPhotoBtn: {
    width: 84,
    height: 84,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#a5b4fc',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#eef2ff',
  },
  addPhotoText: { fontSize: 11, fontWeight: '700', color: '#4f46e5' },
  photoItem: { width: 84, height: 84, borderRadius: 12, overflow: 'hidden', position: 'relative' },
  photoImg: { width: '100%', height: '100%' },
  photoDel: {
    position: 'absolute',
    right: 4,
    top: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15,23,42,0.78)',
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
  aiFillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  aiFillBtnDisabled: { opacity: 0.5 },
  aiFillBtnText: { fontSize: 12.5, fontWeight: '800', color: colors.lavenderText },
  aiSuccessBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.sageBg,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  aiSuccessText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.sageText, lineHeight: 17 },

  selectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: colors.bg,
  },
  selectorBtnFilled: { borderColor: '#a5b4fc', backgroundColor: '#fafaff' },
  selectorIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#eef2ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectorParent: { fontSize: 11, fontWeight: '600', color: colors.muted },
  selectorValue: { fontSize: 14, fontWeight: '700', color: colors.ink },
  selectorPlaceholder: { fontSize: 13.5, fontWeight: '500', color: colors.mutedLight },

  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: '#0f172a', borderColor: '#0f172a' },
  chipText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },

  boolRow: { flexDirection: 'row', gap: 8 },
  boolBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  boolBtnActive: { backgroundColor: '#0f172a', borderColor: '#0f172a' },
  boolBtnText: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },

  unitInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.bg,
    overflow: 'hidden',
  },
  unitInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    fontSize: 14,
    color: colors.ink,
  },
  unitTag: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderLeftWidth: 1,
    borderColor: colors.border,
  },
  unitTagText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },

  extraSpecsWrap: { gap: 8, marginTop: 4 },
  extraSpecRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  extraDelBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.dangerBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addSpecBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#a5b4fc',
    backgroundColor: '#fafaff',
  },
  addSpecBtnText: { fontSize: 12.5, fontWeight: '700', color: '#4f46e5' },

  twoCol: { flexDirection: 'row', gap: 10 },
  pricePreview: { fontSize: 12, fontWeight: '800', color: colors.danger, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  collapsibleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#0f172a',
    borderRadius: 14,
    paddingVertical: 14,
    elevation: 2,
  },
  submitText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
