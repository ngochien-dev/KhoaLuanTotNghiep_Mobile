import React, { useMemo, useState } from 'react';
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
import { useNavigation, type CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cartApi, listingApi, type ListingSummary } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import {
  getPartQuantity,
  usePcBuilderStore,
  type SelectedPcPart,
} from '../stores/pcBuilderStore';
import type { MainTabParamList, RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import {
  conditionLabel,
  extractErrorMessage,
  formatPrice,
  PC_SLOTS,
  type PcSlotConfig,
} from '../utils/format';

type BuilderNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'PcBuilderTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

type PickerSort = 'newest' | 'price_asc' | 'price_desc';

const QUICK_BUDGETS = [
  { label: '12tr', value: '12000000' },
  { label: '18tr', value: '18000000' },
  { label: '25tr', value: '25000000' },
  { label: '35tr', value: '35000000' },
];

const FORM_FACTOR_RANK: Record<string, number> = {
  MINIITX: 1,
  MICROATX: 2,
  MATX: 2,
  ATX: 3,
  EATX: 4,
};

function normalizeSpecText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\s\-_]+/g, '').toUpperCase();
}

function readSpecText(specs: Record<string, unknown> | undefined, key: string): string {
  const val = specs?.[key];
  return val === null || val === undefined ? '' : String(val).trim();
}

function readSpecNumber(specs: Record<string, unknown> | undefined, key: string): number | null {
  const val = specs?.[key];
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = parseFloat(val.replace(/[^\d.]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function caseFitsMainboard(caseFF: string, boardFF: string): boolean {
  const caseRank = FORM_FACTOR_RANK[normalizeSpecText(caseFF)];
  const boardRank = FORM_FACTOR_RANK[normalizeSpecText(boardFF)];
  if (!caseRank || !boardRank) return true;
  return caseRank >= boardRank;
}

// Lọc linh kiện tương thích trực tiếp theo các linh kiện đã chọn (đồng bộ với bản Web)
function filterCompatibleParts(
  slotSlug: string,
  candidates: ListingSummary[],
  selectedParts: Record<string, SelectedPcPart>,
): { items: ListingSummary[]; reasons: string[] } {
  const cpu = selectedParts.cpu;
  const mainboard = selectedParts.mainboard;
  const ram = selectedParts.ram;
  const vga = selectedParts.vga;
  const pcCase = selectedParts['case-vo-may-tinh'];
  const cooler = selectedParts['tan-nhiet-cpu'];

  const reasons: string[] = [];
  let filtered = candidates;

  if (slotSlug === 'mainboard') {
    const cpuSocket = readSpecText(cpu?.specifications, 'socket');
    if (cpuSocket) {
      reasons.push(`Socket ${cpuSocket}`);
      const target = normalizeSpecText(cpuSocket);
      filtered = filtered.filter((item) => {
        const s = normalizeSpecText(readSpecText(item.specifications, 'socket'));
        return !s || s === target;
      });
    }
    const ramType = readSpecText(ram?.specifications, 'type');
    if (ramType) {
      reasons.push(`RAM ${ramType}`);
      const target = normalizeSpecText(ramType);
      filtered = filtered.filter((item) => {
        const s = normalizeSpecText(readSpecText(item.specifications, 'ram_type'));
        return !s || s === target;
      });
    }
    const caseFF = readSpecText(pcCase?.specifications, 'form_factor');
    if (caseFF) {
      reasons.push(`Vừa Case ${caseFF}`);
      filtered = filtered.filter((item) => {
        const boardFF = readSpecText(item.specifications, 'form_factor');
        return !boardFF || caseFitsMainboard(caseFF, boardFF);
      });
    }
  } else if (slotSlug === 'cpu') {
    const boardSocket = readSpecText(mainboard?.specifications, 'socket');
    if (boardSocket) {
      reasons.push(`Socket ${boardSocket}`);
      const target = normalizeSpecText(boardSocket);
      filtered = filtered.filter((item) => {
        const s = normalizeSpecText(readSpecText(item.specifications, 'socket'));
        return !s || s === target;
      });
    }
    const coolerSockets = readSpecText(cooler?.specifications, 'socket_support');
    if (coolerSockets) {
      reasons.push('Khớp tản nhiệt');
      const normalizedSupport = normalizeSpecText(coolerSockets);
      filtered = filtered.filter((item) => {
        const s = normalizeSpecText(readSpecText(item.specifications, 'socket'));
        return !s || normalizedSupport.includes(s);
      });
    }
  } else if (slotSlug === 'ram') {
    const boardRamType = readSpecText(mainboard?.specifications, 'ram_type');
    if (boardRamType) {
      reasons.push(`Chuẩn ${boardRamType}`);
      const target = normalizeSpecText(boardRamType);
      filtered = filtered.filter((item) => {
        const s = normalizeSpecText(readSpecText(item.specifications, 'type'));
        return !s || s === target;
      });
    }
  } else if (slotSlug === 'vga') {
    const maxGpuLen = readSpecNumber(pcCase?.specifications, 'max_gpu_length');
    if (maxGpuLen) {
      reasons.push(`Dài ≤ ${maxGpuLen}mm`);
      filtered = filtered.filter((item) => {
        const len = readSpecNumber(item.specifications, 'length_mm');
        return len === null || len <= maxGpuLen;
      });
    }
  } else if (slotSlug === 'psu') {
    const cpuTdp = readSpecNumber(cpu?.specifications, 'tdp') ?? 0;
    const vgaTdp = readSpecNumber(vga?.specifications, 'tdp') ?? 0;
    if (cpuTdp > 0 || vgaTdp > 0) {
      const minWatt = Math.ceil(((cpuTdp + vgaTdp) * 1.3 + 100) / 50) * 50;
      reasons.push(`Nguồn ≥ ${minWatt}W`);
      filtered = filtered.filter((item) => {
        const watt = readSpecNumber(item.specifications, 'wattage');
        return watt === null || watt >= minWatt;
      });
    }
  } else if (slotSlug === 'case-vo-may-tinh') {
    const boardFF = readSpecText(mainboard?.specifications, 'form_factor');
    if (boardFF) {
      reasons.push(`Vừa Main ${boardFF}`);
      filtered = filtered.filter((item) => {
        const caseFF = readSpecText(item.specifications, 'form_factor');
        return !caseFF || caseFitsMainboard(caseFF, boardFF);
      });
    }
    const gpuLen = readSpecNumber(vga?.specifications, 'length_mm');
    if (gpuLen) {
      reasons.push(`VGA ≥ ${gpuLen}mm`);
      filtered = filtered.filter((item) => {
        const maxLen = readSpecNumber(item.specifications, 'max_gpu_length');
        return maxLen === null || maxLen >= gpuLen;
      });
    }
    const coolerHeight = readSpecNumber(cooler?.specifications, 'height_mm');
    if (coolerHeight) {
      reasons.push(`Tản ≥ ${coolerHeight}mm`);
      filtered = filtered.filter((item) => {
        const maxH = readSpecNumber(item.specifications, 'max_cpu_cooler_height');
        return maxH === null || maxH >= coolerHeight;
      });
    }
  } else if (slotSlug === 'tan-nhiet-cpu') {
    const activeSocket =
      readSpecText(cpu?.specifications, 'socket') || readSpecText(mainboard?.specifications, 'socket');
    if (activeSocket) {
      reasons.push(`Socket ${activeSocket}`);
      const target = normalizeSpecText(activeSocket);
      filtered = filtered.filter((item) => {
        const support = normalizeSpecText(readSpecText(item.specifications, 'socket_support'));
        return !support || support.includes(target);
      });
    }
    const maxCoolerH = readSpecNumber(pcCase?.specifications, 'max_cpu_cooler_height');
    if (maxCoolerH) {
      reasons.push(`Cao ≤ ${maxCoolerH}mm`);
      filtered = filtered.filter((item) => {
        const h = readSpecNumber(item.specifications, 'height_mm');
        return h === null || h <= maxCoolerH;
      });
    }
  }

  return { items: filtered, reasons };
}

// Màn hình Tự Build PC trên Mobile: tự lọc linh kiện tương thích, chọn số lượng, thêm cả bộ vào giỏ hàng & tự làm mới
export default function PcBuilderScreen() {
  const navigation = useNavigation<BuilderNav>();
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const parts = usePcBuilderStore((s) => s.parts);
  const budget = usePcBuilderStore((s) => s.budget);
  const setPart = usePcBuilderStore((s) => s.setPart);
  const setPartQuantity = usePcBuilderStore((s) => s.setPartQuantity);
  const removePart = usePcBuilderStore((s) => s.removePart);
  const setBudget = usePcBuilderStore((s) => s.setBudget);
  const clearAll = usePcBuilderStore((s) => s.clearAll);

  const [pickingSlot, setPickingSlot] = useState<PcSlotConfig | null>(null);
  const [pickerKeyword, setPickerKeyword] = useState('');
  const [pickerSort, setPickerSort] = useState<PickerSort>('price_asc');
  const [onlyCompatible, setOnlyCompatible] = useState(true);
  const [addingToCart, setAddingToCart] = useState(false);

  const selectedEntries = useMemo(
    () =>
      PC_SLOTS.map((slot) => ({ slot, part: parts[slot.slug] })).filter(
        (e): e is { slot: PcSlotConfig; part: SelectedPcPart } => Boolean(e.part),
      ),
    [parts],
  );

  const totalUnits = useMemo(
    () => selectedEntries.reduce((sum, e) => sum + getPartQuantity(e.part), 0),
    [selectedEntries],
  );

  const totalAmount = useMemo(
    () =>
      selectedEntries.reduce(
        (sum, e) => sum + Number(e.part.price || 0) * getPartQuantity(e.part),
        0,
      ),
    [selectedEntries],
  );

  const budgetNum = Number(budget) > 0 ? Number(budget) : null;
  const overBudget = Boolean(budgetNum && totalAmount > budgetNum);

  const pickerQuery = useQuery({
    queryKey: ['pc-builder-picker', pickingSlot?.slug ?? '', pickerKeyword.trim(), pickerSort],
    enabled: Boolean(pickingSlot),
    queryFn: async () => {
      const sortParams =
        pickerSort === 'price_asc'
          ? { sortBy: 'price', sortDirection: 'ASC' }
          : pickerSort === 'price_desc'
            ? { sortBy: 'price', sortDirection: 'DESC' }
            : { sortBy: 'createdAt', sortDirection: 'DESC' };
      const res = await listingApi.getListings({
        categorySlug: pickingSlot?.slug,
        search: pickerKeyword.trim() || undefined,
        ...sortParams,
        page: 0,
        size: 40,
      });
      return res.data?.content ?? [];
    },
  });

  const compatResult = useMemo(() => {
    const raw = pickerQuery.data ?? [];
    if (!pickingSlot) return { items: raw, reasons: [] as string[] };
    return filterCompatibleParts(pickingSlot.slug, raw, parts);
  }, [pickerQuery.data, pickingSlot, parts]);

  const displayedCandidates =
    onlyCompatible && compatResult.reasons.length > 0
      ? compatResult.items
      : (pickerQuery.data ?? []);

  const handleOpenPicker = (slot: PcSlotConfig) => {
    setPickingSlot(slot);
    setPickerKeyword('');
    setOnlyCompatible(true);
  };

  const handleSelectCandidate = async (item: ListingSummary) => {
    if (!pickingSlot) return;
    const img =
      item.primaryImageUrl ||
      item.images?.find((i) => i.isPrimary)?.url ||
      item.images?.[0]?.url ||
      null;
    await setPart(pickingSlot.slug, {
      id: item.id,
      title: item.title,
      price: Number(item.price || 0),
      primaryImageUrl: img,
      categoryName: item.category?.name ?? item.categoryName ?? pickingSlot.shortLabel,
      categorySlug: pickingSlot.slug,
      itemCondition: item.itemCondition,
      city: item.city,
      sellerName: item.shop?.shopName ?? item.seller?.fullName ?? item.sellerName,
      specifications: item.specifications,
      quantity: item.quantity,
      buildQuantity: 1,
    });
    setPickingSlot(null);
    setPickerKeyword('');
  };

  const handleAddFullBuildToCart = async () => {
    if (!isAuthenticated) {
      navigation.navigate('Auth', { initialMode: 'login' });
      return;
    }
    if (selectedEntries.length === 0) return;
    setAddingToCart(true);
    try {
      const res = await cartApi.addItemsBatch(
        selectedEntries.map((e) => ({
          listingId: e.part.id,
          quantity: getPartQuantity(e.part),
        })),
      );
      const data = res.data;
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] });
      const ok = (data?.addedCount ?? 0) + (data?.updatedCount ?? 0);
      if (ok > 0) {
        // Tự động làm mới cấu hình sau khi thêm cả bộ vào giỏ hàng thành công
        await clearAll();
        navigation.navigate('Cart');
      } else {
        Alert.alert('Thông báo', data?.skippedReasons?.[0] || 'Không thể thêm cấu hình vào giỏ.');
      }
    } catch (err) {
      Alert.alert('Lỗi', extractErrorMessage(err));
    } finally {
      setAddingToCart(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Tự Build PC</Text>
          <Text style={styles.headerSub}>Tự động lọc linh kiện tương thích khi chọn từng món</Text>
        </View>
        {selectedEntries.length > 0 && (
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() =>
              Alert.alert('Làm mới cấu hình?', 'Xóa toàn bộ linh kiện đã chọn?', [
                { text: 'Hủy', style: 'cancel' },
                { text: 'Xóa hết', style: 'destructive', onPress: () => void clearAll() },
              ])
            }
          >
            <Ionicons name="refresh-outline" size={18} color={colors.danger} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Summary & Budget Card */}
        <View style={styles.card}>
          <View style={styles.totalRow}>
            <View>
              <Text style={styles.totalLabel}>
                Tổng chi phí ({selectedEntries.length}/8 khe · {totalUnits} món)
              </Text>
              <Text style={[styles.totalPrice, overBudget && { color: colors.danger }]}>
                {formatPrice(totalAmount)}
              </Text>
            </View>
            {budgetNum ? (
              <View style={[styles.budgetBadge, overBudget && styles.budgetBadgeOver]}>
                <Text style={[styles.budgetBadgeText, overBudget && { color: colors.danger }]}>
                  {overBudget
                    ? `Vượt ${formatPrice(totalAmount - budgetNum)}`
                    : `Còn ${formatPrice(budgetNum - totalAmount)}`}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.budgetRow}>
            <TextInput
              value={budget}
              onChangeText={(t) => void setBudget(t)}
              keyboardType="number-pad"
              placeholder="Ngân sách mục tiêu (VNĐ)"
              placeholderTextColor={colors.mutedLight}
              style={styles.budgetInput}
            />
            {QUICK_BUDGETS.map((q) => (
              <TouchableOpacity
                key={q.value}
                style={[styles.presetBtn, budget === q.value && styles.presetBtnActive]}
                onPress={() => void setBudget(q.value)}
              >
                <Text style={[styles.presetText, budget === q.value && { color: '#fff' }]}>
                  {q.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            style={[styles.primaryCta, (selectedEntries.length === 0 || addingToCart) && { opacity: 0.45 }]}
            disabled={selectedEntries.length === 0 || addingToCart}
            onPress={() => void handleAddFullBuildToCart()}
          >
            <Ionicons name="cart-outline" size={17} color="#fff" />
            <Text style={styles.primaryCtaText}>
              {addingToCart ? 'Đang thêm vào giỏ...' : 'Thêm cả bộ vào giỏ hàng'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* 8 Component Slots */}
        <View style={{ gap: 10 }}>
          {PC_SLOTS.map((slot) => {
            const selected = parts[slot.slug];
            const qty = getPartQuantity(selected);
            const maxStock =
              typeof selected?.quantity === 'number' && selected.quantity > 0
                ? selected.quantity
                : 99;
            return (
              <View key={slot.slug} style={styles.slotCard}>
                <View style={styles.slotHeader}>
                  <Text style={styles.slotLabel}>{slot.label}</Text>
                  {selected ? (
                    <View style={styles.slotHeaderActions}>
                      <TouchableOpacity onPress={() => handleOpenPicker(slot)}>
                        <Text style={styles.changeLink}>Đổi</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => void removePart(slot.slug)}>
                        <Ionicons name="close-circle" size={18} color={colors.mutedLight} />
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>

                {selected ? (
                  <View style={styles.partContent}>
                    <TouchableOpacity
                      style={styles.partRow}
                      activeOpacity={0.85}
                      onPress={() => navigation.navigate('ListingDetail', { listingId: selected.id })}
                    >
                      {selected.primaryImageUrl ? (
                        <Image source={{ uri: selected.primaryImageUrl }} style={styles.partImg} />
                      ) : (
                        <View style={[styles.partImg, styles.imgFallback]}>
                          <Ionicons name="hardware-chip-outline" size={20} color={colors.mutedLight} />
                        </View>
                      )}
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={styles.partTitle} numberOfLines={2}>
                          {selected.title}
                        </Text>
                        <Text style={styles.partPrice}>
                          {formatPrice(selected.price * qty)}
                          {qty > 1 ? ` (${formatPrice(selected.price)} × ${qty})` : ''}
                        </Text>
                        {selected.sellerName ? (
                          <Text style={styles.partMeta} numberOfLines={1}>
                            {selected.sellerName}
                            {selected.city ? ` · ${selected.city}` : ''}
                          </Text>
                        ) : null}
                      </View>
                    </TouchableOpacity>

                    {/* Bộ chọn số lượng (- 1 +) cho từng khe linh kiện */}
                    <View style={styles.qtyRow}>
                      <Text style={styles.qtyLabel}>Số lượng</Text>
                      <View style={styles.qtyStepper}>
                        <TouchableOpacity
                          style={[styles.qtyBtn, qty <= 1 && { opacity: 0.35 }]}
                          disabled={qty <= 1}
                          onPress={() => void setPartQuantity(slot.slug, qty - 1)}
                        >
                          <Ionicons name="remove" size={15} color={colors.ink} />
                        </TouchableOpacity>
                        <Text style={styles.qtyValue}>{qty}</Text>
                        <TouchableOpacity
                          style={[styles.qtyBtn, qty >= maxStock && { opacity: 0.35 }]}
                          disabled={qty >= maxStock}
                          onPress={() => void setPartQuantity(slot.slug, qty + 1)}
                        >
                          <Ionicons name="add" size={15} color={colors.ink} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.pickBtn}
                    onPress={() => handleOpenPicker(slot)}
                  >
                    <Ionicons name="add-circle-outline" size={18} color={colors.inkSoft} />
                    <Text style={styles.pickBtnText}>Chọn {slot.shortLabel} từ kho hàng</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Part Picker Modal with Live Auto-Compatibility Filter + Price Sort */}
      <Modal
        visible={Boolean(pickingSlot)}
        animationType="slide"
        onRequestClose={() => setPickingSlot(null)}
      >
        <SafeAreaView style={styles.safe}>
          <View style={styles.modalTopBar}>
            <TouchableOpacity onPress={() => setPickingSlot(null)}>
              <Ionicons name="close" size={24} color={colors.ink} />
            </TouchableOpacity>
            <Text style={styles.modalTitle} numberOfLines={1}>
              Chọn {pickingSlot?.label}
            </Text>
            <View style={{ width: 24 }} />
          </View>

          <View style={styles.pickerSearchWrap}>
            <Ionicons name="search" size={17} color={colors.muted} />
            <TextInput
              value={pickerKeyword}
              onChangeText={setPickerKeyword}
              placeholder={`Tìm ${pickingSlot?.shortLabel ?? 'linh kiện'}...`}
              placeholderTextColor={colors.mutedLight}
              style={styles.pickerSearchInput}
            />
            {pickerKeyword.length > 0 && (
              <TouchableOpacity onPress={() => setPickerKeyword('')}>
                <Ionicons name="close-circle" size={17} color={colors.mutedLight} />
              </TouchableOpacity>
            )}
          </View>

          {/* Bộ lọc sắp xếp giá */}
          <View style={styles.sortRow}>
            {(
              [
                { key: 'price_asc', label: 'Giá thấp → cao' },
                { key: 'price_desc', label: 'Giá cao → thấp' },
                { key: 'newest', label: 'Mới nhất' },
              ] as const
            ).map((opt) => {
              const active = pickerSort === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.sortPill, active && styles.sortPillActive]}
                  onPress={() => setPickerSort(opt.key)}
                >
                  <Text style={[styles.sortPillText, active && { color: '#fff' }]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Thanh thông báo lọc tự động tương thích */}
          {compatResult.reasons.length > 0 && (
            <View style={styles.compatFilterBar}>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons
                  name="checkmark-circle"
                  size={16}
                  color={onlyCompatible ? colors.sageText : colors.muted}
                />
                <Text style={styles.compatFilterText} numberOfLines={2}>
                  {onlyCompatible
                    ? `Đang lọc tương thích: ${compatResult.reasons.join(' · ')}`
                    : `Đang xem tất cả (gợi ý: ${compatResult.reasons.join(' · ')})`}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.compatToggleBtn}
                onPress={() => setOnlyCompatible((v) => !v)}
              >
                <Text style={styles.compatToggleText}>
                  {onlyCompatible ? 'Xem tất cả' : 'Chỉ tương thích'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {pickerQuery.isPending ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <FlatList<ListingSummary>
              data={displayedCandidates}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.pickerList}
              ListEmptyComponent={
                <View style={styles.center}>
                  <Text style={styles.emptyText}>
                    {onlyCompatible && compatResult.reasons.length > 0
                      ? 'Không có linh kiện tương thích khớp điều kiện. Bấm "Xem tất cả" để mở rộng.'
                      : 'Không tìm thấy linh kiện phù hợp.'}
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const img =
                  item.primaryImageUrl ||
                  item.images?.find((i) => i.isPrimary)?.url ||
                  item.images?.[0]?.url;
                return (
                  <TouchableOpacity
                    style={styles.candidateCard}
                    onPress={() => void handleSelectCandidate(item)}
                  >
                    {img ? (
                      <Image source={{ uri: img }} style={styles.partImg} />
                    ) : (
                      <View style={[styles.partImg, styles.imgFallback]}>
                        <Ionicons name="cube-outline" size={20} color={colors.mutedLight} />
                      </View>
                    )}
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.partTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.partPrice}>{formatPrice(item.price)}</Text>
                      <Text style={styles.partMeta}>
                        {conditionLabel(item.itemCondition)}
                        {item.city ? ` · ${item.city}` : ''}
                        {item.quantity && item.quantity > 1 ? ` · Còn ${item.quantity}` : ''}
                      </Text>
                    </View>
                    <Ionicons name="add-circle" size={24} color={colors.primary} />
                  </TouchableOpacity>
                );
              }}
            />
          )}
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  headerSub: { fontSize: 12, color: colors.muted, marginTop: 1 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  scroll: { padding: 14, gap: 12, paddingBottom: 28 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 12,
  },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  totalLabel: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  totalPrice: { fontSize: 22, fontWeight: '900', color: colors.ink, marginTop: 2 },
  budgetBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.sageBg,
  },
  budgetBadgeOver: { backgroundColor: '#fff1f2' },
  budgetBadgeText: { fontSize: 11, fontWeight: '700', color: colors.sageText },
  budgetRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  budgetInput: {
    flex: 1,
    minWidth: 130,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: colors.ink,
    backgroundColor: colors.surfaceMuted,
  },
  presetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  presetBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  presetText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
  },
  primaryCtaText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  slotCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 10,
  },
  slotHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  slotLabel: { fontSize: 13, fontWeight: '800', color: colors.ink },
  slotHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  changeLink: { fontSize: 12, fontWeight: '700', color: colors.lavenderText },
  partContent: { gap: 10 },
  partRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  partImg: { width: 54, height: 54, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  partTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  partPrice: { fontSize: 13, fontWeight: '800', color: colors.danger },
  partMeta: { fontSize: 11, color: colors.muted },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingTop: 8,
  },
  qtyLabel: { fontSize: 12, fontWeight: '600', color: colors.muted },
  qtyStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  qtyBtn: { paddingHorizontal: 10, paddingVertical: 5 },
  qtyValue: { minWidth: 26, textAlign: 'center', fontSize: 13, fontWeight: '800', color: colors.ink },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingVertical: 11,
    backgroundColor: colors.surfaceMuted,
  },
  pickBtnText: { fontSize: 13, fontWeight: '600', color: colors.inkSoft },
  modalTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, flex: 1, textAlign: 'center' },
  pickerSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pickerSearchInput: { flex: 1, fontSize: 14, color: colors.ink, padding: 0 },
  sortRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  sortPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  sortPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  sortPillText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  compatFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.sageBg,
    borderWidth: 1,
    borderColor: '#c9e4b9',
  },
  compatFilterText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.sageText },
  compatToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#c9e4b9',
  },
  compatToggleText: { fontSize: 11, fontWeight: '700', color: colors.sageText },
  pickerList: { paddingHorizontal: 12, paddingBottom: 24, gap: 10 },
  candidateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 20 },
});
