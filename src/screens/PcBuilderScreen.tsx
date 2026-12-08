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

const ESSENTIAL_SLOTS = new Set(['cpu', 'mainboard', 'ram', 'storage', 'psu', 'case-vo-may-tinh']);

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

// Định dạng hiển thị số tiền có dấu chấm ngăn cách hàng nghìn khi nhập ngân sách
function formatBudgetInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

// Kiểm tra tổng quan tương thích & ước tính công suất điện cho cấu hình hiện tại
function analyzeBuildHealth(parts: Record<string, SelectedPcPart>) {
  const warnings: string[] = [];
  const cpu = parts.cpu;
  const mainboard = parts.mainboard;
  const ram = parts.ram;
  const vga = parts.vga;
  const psu = parts.psu;
  const pcCase = parts['case-vo-may-tinh'];

  const cpuSocket = readSpecText(cpu?.specifications, 'socket');
  const boardSocket = readSpecText(mainboard?.specifications, 'socket');
  if (cpuSocket && boardSocket && normalizeSpecText(cpuSocket) !== normalizeSpecText(boardSocket)) {
    warnings.push(`CPU (${cpuSocket}) khác socket Mainboard (${boardSocket})`);
  }

  const ramType = readSpecText(ram?.specifications, 'type');
  const boardRamType = readSpecText(mainboard?.specifications, 'ram_type');
  if (ramType && boardRamType && normalizeSpecText(ramType) !== normalizeSpecText(boardRamType)) {
    warnings.push(`RAM (${ramType}) không khớp chuẩn Mainboard (${boardRamType})`);
  }

  const caseFF = readSpecText(pcCase?.specifications, 'form_factor');
  const boardFF = readSpecText(mainboard?.specifications, 'form_factor');
  if (caseFF && boardFF && !caseFitsMainboard(caseFF, boardFF)) {
    warnings.push(`Case (${caseFF}) có thể không lắp vừa Mainboard (${boardFF})`);
  }

  const cpuTdp = readSpecNumber(cpu?.specifications, 'tdp') ?? 0;
  const vgaTdp = readSpecNumber(vga?.specifications, 'tdp') ?? 0;
  const estimatedWatt = cpuTdp > 0 || vgaTdp > 0 ? Math.round(cpuTdp + vgaTdp + 80) : null;
  const recommendedPsu =
    cpuTdp > 0 || vgaTdp > 0 ? Math.ceil(((cpuTdp + vgaTdp) * 1.3 + 100) / 50) * 50 : null;
  const psuWatt = readSpecNumber(psu?.specifications, 'wattage');
  if (psuWatt && recommendedPsu && psuWatt < recommendedPsu) {
    warnings.push(`Nguồn ${psuWatt}W hơi thấp, nên dùng từ ${recommendedPsu}W`);
  }

  return { warnings, estimatedWatt, recommendedPsu };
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

// Màn hình Tự Build PC thân thiện: hướng dẫn từng bước, thanh ngân sách, kiểm tra tương thích, nhờ AI góp ý & thanh mua nhanh ghim đáy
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

  // Tìm khe linh kiện quan trọng tiếp theo chưa chọn để dẫn dắt người dùng mới
  const nextRecommendedSlot = useMemo(
    () => PC_SLOTS.find((s) => ESSENTIAL_SLOTS.has(s.slug) && !parts[s.slug]) ?? null,
    [parts],
  );

  const buildHealth = useMemo(() => analyzeBuildHealth(parts), [parts]);

  const budgetNum = Number(budget) > 0 ? Number(budget) : null;
  const overBudget = Boolean(budgetNum && totalAmount > budgetNum);
  const budgetRatio = budgetNum ? Math.min(1, totalAmount / budgetNum) : 0;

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

  // Gửi cấu hình đang chọn sang Trợ lý AI để nhận xét nghẽn cổ chai, nguồn & tối ưu ngân sách
  const handleAskAiReview = () => {
    const lines = selectedEntries.map(
      (e) => `- ${e.slot.shortLabel}: ${e.part.title} (SL: ${getPartQuantity(e.part)}, ${formatPrice(e.part.price * getPartQuantity(e.part))})`,
    );
    const budgetText = budgetNum ? `Ngân sách mục tiêu: ${formatPrice(budgetNum)}.` : '';
    const prompt = `Nhờ bạn đánh giá giúp cấu hình PC mình đang tự build (tổng ${formatPrice(totalAmount)}). ${budgetText}\n${lines.join('\n')}\nCho mình biết cấu hình này có tương thích tốt, có bị nghẽn cổ chai không và nên tối ưu món nào?`;
    navigation.navigate('AiAssistant', { initialPrompt: prompt });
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
        <View style={styles.headerLeft}>
          <View style={styles.headerIconBadge}>
            <Ionicons name="construct" size={17} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Tự Build PC</Text>
            <Text style={styles.headerSub}>Chọn từng món · Tự lọc linh kiện tương thích</Text>
          </View>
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
            accessibilityLabel="Xóa cấu hình"
          >
            <Ionicons name="trash-outline" size={17} color={colors.danger} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Thẻ tổng quan cấu hình, tiến độ & ngân sách */}
        <View style={styles.card}>
          <View style={styles.totalRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.totalLabel}>
                Cấu hình hiện tại · {selectedEntries.length}/{PC_SLOTS.length} khe ({totalUnits} món)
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

          {/* Thanh tiến độ ngân sách trực quan */}
          {budgetNum ? (
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.round(budgetRatio * 100)}%`,
                    backgroundColor: overBudget ? colors.danger : colors.success,
                  },
                ]}
              />
            </View>
          ) : null}

          {/* Dải tóm tắt tương thích & công suất ước tính */}
          {selectedEntries.length > 0 ? (
            <View
              style={[
                styles.healthBanner,
                buildHealth.warnings.length > 0 && styles.healthBannerWarn,
              ]}
            >
              <Ionicons
                name={buildHealth.warnings.length > 0 ? 'warning-outline' : 'checkmark-circle'}
                size={16}
                color={buildHealth.warnings.length > 0 ? colors.warning : colors.sageText}
              />
              <Text
                style={[
                  styles.healthText,
                  buildHealth.warnings.length > 0 && { color: colors.warning },
                ]}
              >
                {buildHealth.warnings.length > 0
                  ? buildHealth.warnings[0]
                  : buildHealth.estimatedWatt
                    ? `Tương thích tốt · Ước tính ~${buildHealth.estimatedWatt}W${
                        buildHealth.recommendedPsu ? ` (nên dùng nguồn ≥ ${buildHealth.recommendedPsu}W)` : ''
                      }`
                    : 'Các linh kiện đã chọn tương thích tốt'}
              </Text>
            </View>
          ) : null}

          {/* Ngân sách mục tiêu với định dạng dễ đọc + 4 nút chọn nhanh gọn trên 1 hàng */}
          <View style={styles.budgetSection}>
            <View style={styles.budgetInputWrap}>
              <Ionicons name="wallet-outline" size={16} color={colors.muted} />
              <TextInput
                value={formatBudgetInput(budget)}
                onChangeText={(t) => void setBudget(t.replace(/\D/g, ''))}
                keyboardType="number-pad"
                placeholder="Đặt ngân sách mục tiêu (VNĐ)"
                placeholderTextColor={colors.mutedLight}
                style={styles.budgetInput}
              />
              {budget.length > 0 ? (
                <TouchableOpacity onPress={() => void setBudget('')}>
                  <Ionicons name="close-circle" size={17} color={colors.mutedLight} />
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.presetRow}>
              {QUICK_BUDGETS.map((q) => {
                const active = budget === q.value;
                return (
                  <TouchableOpacity
                    key={q.value}
                    style={[styles.presetBtn, active && styles.presetBtnActive]}
                    onPress={() => void setBudget(active ? '' : q.value)}
                  >
                    <Text style={[styles.presetText, active && { color: '#fff' }]}>{q.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Gợi ý nhanh: Nhờ AI nhận xét cấu hình hoặc dẫn dắt bước chọn đầu tiên */}
          {selectedEntries.length > 0 ? (
            <TouchableOpacity
              style={styles.aiReviewBtn}
              activeOpacity={0.85}
              onPress={handleAskAiReview}
            >
              <Ionicons name="sparkles" size={15} color={colors.lavenderText} />
              <Text style={styles.aiReviewBtnText}>Nhờ Trợ lý AI nhận xét cấu hình này</Text>
              <Ionicons name="chevron-forward" size={15} color={colors.lavenderText} />
            </TouchableOpacity>
          ) : (
            <View style={styles.guideBox}>
              <Ionicons name="bulb-outline" size={16} color={colors.lavenderText} />
              <Text style={styles.guideText}>
                Mẹo cho người mới: Bắt đầu từ <Text style={{ fontWeight: '800' }}>CPU</Text>, hệ
                thống sẽ tự động lọc Mainboard, RAM và Nguồn tương thích cho bạn.
              </Text>
            </View>
          )}
        </View>

        {/* 8 Khe linh kiện kèm icon, nhãn Cần thiết / Tùy chọn & gợi ý bước tiếp theo */}
        <View style={{ gap: 10 }}>
          {PC_SLOTS.map((slot, index) => {
            const selected = parts[slot.slug];
            const qty = getPartQuantity(selected);
            const isEssential = ESSENTIAL_SLOTS.has(slot.slug);
            const isRecommendedNext = !selected && nextRecommendedSlot?.slug === slot.slug;
            const maxStock =
              typeof selected?.quantity === 'number' && selected.quantity > 0
                ? selected.quantity
                : 99;

            return (
              <View
                key={slot.slug}
                style={[
                  styles.slotCard,
                  isRecommendedNext && styles.slotCardHighlight,
                  selected && styles.slotCardSelected,
                ]}
              >
                <View style={styles.slotHeader}>
                  <View style={styles.slotTitleLeft}>
                    <View
                      style={[
                        styles.slotIconCircle,
                        selected && styles.slotIconSelected,
                        isRecommendedNext && styles.slotIconHighlight,
                      ]}
                    >
                      <Ionicons
                        name={
                          selected
                            ? 'checkmark'
                            : (slot.icon as keyof typeof Ionicons.glyphMap)
                        }
                        size={16}
                        color={
                          selected
                            ? colors.sageText
                            : isRecommendedNext
                              ? colors.lavenderText
                              : colors.inkSoft
                        }
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.slotLabelRow}>
                        <Text style={styles.slotLabel} numberOfLines={1}>
                          {index + 1}. {slot.label}
                        </Text>
                      </View>
                      <View style={styles.slotSubRow}>
                        <View
                          style={[
                            styles.reqBadge,
                            isEssential ? styles.reqBadgeEssential : styles.reqBadgeOptional,
                          ]}
                        >
                          <Text
                            style={[
                              styles.reqBadgeText,
                              isEssential
                                ? styles.reqBadgeTextEssential
                                : styles.reqBadgeTextOptional,
                            ]}
                          >
                            {isEssential ? 'Cần thiết' : 'Tùy chọn'}
                          </Text>
                        </View>
                        {isRecommendedNext ? (
                          <Text style={styles.nextStepTag}>· Gợi ý chọn tiếp</Text>
                        ) : !selected ? (
                          <Text style={styles.slotHint} numberOfLines={1}>
                            · {slot.hint}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  </View>

                  {selected ? (
                    <View style={styles.slotHeaderActions}>
                      <TouchableOpacity
                        style={styles.changePill}
                        onPress={() => handleOpenPicker(slot)}
                      >
                        <Text style={styles.changeLink}>Đổi</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => void removePart(slot.slug)}>
                        <Ionicons name="close-circle" size={19} color={colors.mutedLight} />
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
                    style={[styles.pickBtn, isRecommendedNext && styles.pickBtnHighlight]}
                    activeOpacity={0.82}
                    onPress={() => handleOpenPicker(slot)}
                  >
                    <Ionicons
                      name="add-circle"
                      size={17}
                      color={isRecommendedNext ? colors.lavenderText : colors.inkSoft}
                    />
                    <Text
                      style={[
                        styles.pickBtnText,
                        isRecommendedNext && { color: colors.lavenderText },
                      ]}
                    >
                      Chọn {slot.shortLabel}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Thanh tổng tiền & Thêm cả bộ vào giỏ ghim ở đáy (chừa bên phải cho nút nổi ✨ AI) */}
      {selectedEntries.length > 0 && (
        <View style={styles.stickyCheckoutBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.stickyLabel}>
              {selectedEntries.length} khe · {totalUnits} món
            </Text>
            <Text style={[styles.stickyPrice, overBudget && { color: colors.danger }]} numberOfLines={1}>
              {formatPrice(totalAmount)}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.stickyCartBtn, addingToCart && { opacity: 0.55 }]}
            disabled={addingToCart}
            onPress={() => void handleAddFullBuildToCart()}
          >
            <Ionicons name="cart-outline" size={16} color="#fff" />
            <Text style={styles.stickyCartBtnText}>
              {addingToCart ? 'Đang thêm...' : 'Thêm vào giỏ'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Part Picker Modal with Live Auto-Compatibility Filter + Price Sort */}
      <Modal
        visible={Boolean(pickingSlot)}
        animationType="slide"
        onRequestClose={() => setPickingSlot(null)}
      >
        <SafeAreaView style={styles.safe}>
          <View style={styles.modalTopBar}>
            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setPickingSlot(null)}>
              <Ionicons name="close" size={20} color={colors.ink} />
            </TouchableOpacity>
            <Text style={styles.modalTitle} numberOfLines={1}>
              Chọn {pickingSlot?.label}
            </Text>
            <View style={{ width: 36 }} />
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
              keyboardShouldPersistTaps="handled"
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
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  headerIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16.5, fontWeight: '800', color: colors.ink },
  headerSub: { fontSize: 11, color: colors.muted, marginTop: 1 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  scroll: { padding: 14, gap: 12, paddingBottom: 112 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 11,
    elevation: 1,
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
  budgetBadgeOver: { backgroundColor: colors.dangerBg },
  budgetBadgeText: { fontSize: 11, fontWeight: '700', color: colors.sageText },
  progressTrack: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.full,
  },
  healthBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.sageBg,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  healthBannerWarn: {
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
  },
  healthText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.sageText, lineHeight: 17 },
  budgetSection: { gap: 8 },
  budgetInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 11,
    paddingVertical: 7,
    backgroundColor: colors.bg,
  },
  budgetInput: {
    flex: 1,
    fontSize: 13.5,
    color: colors.ink,
    fontWeight: '600',
  },
  presetRow: { flexDirection: 'row', gap: 7 },
  presetBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  presetBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  presetText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  aiReviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  aiReviewBtnText: { fontSize: 12.5, fontWeight: '700', color: colors.lavenderText },
  guideBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.md,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  guideText: { flex: 1, fontSize: 12, color: colors.lavenderText, lineHeight: 17 },
  slotCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 10,
  },
  slotCardHighlight: {
    borderColor: colors.lavenderBorder,
    backgroundColor: '#fdfcff',
  },
  slotCardSelected: {
    borderColor: '#cbd5e1',
  },
  slotHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  slotTitleLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  slotIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotIconSelected: {
    backgroundColor: colors.sageBg,
  },
  slotIconHighlight: {
    backgroundColor: colors.lavenderBg,
  },
  slotLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  slotLabel: { fontSize: 13.5, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  slotSubRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  reqBadge: {
    borderRadius: radius.full,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  reqBadgeEssential: { backgroundColor: colors.surfaceMuted },
  reqBadgeOptional: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  reqBadgeText: { fontSize: 10, fontWeight: '700' },
  reqBadgeTextEssential: { color: colors.inkSoft },
  reqBadgeTextOptional: { color: colors.muted },
  nextStepTag: { fontSize: 11, fontWeight: '700', color: colors.lavenderText },
  slotHint: { fontSize: 11, color: colors.muted, flexShrink: 1 },
  slotHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  changePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.lavenderBg,
  },
  changeLink: { fontSize: 11.5, fontWeight: '700', color: colors.lavenderText },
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
    borderColor: colors.surfaceMuted,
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
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingVertical: 10,
    backgroundColor: colors.bg,
  },
  pickBtnHighlight: {
    borderColor: colors.lavenderBorder,
    backgroundColor: colors.lavenderBg,
    borderStyle: 'solid',
  },
  pickBtnText: { fontSize: 12.5, fontWeight: '700', color: colors.inkSoft },
  stickyCheckoutBar: {
    position: 'absolute',
    left: 14,
    right: 102,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 9,
    elevation: 5,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
  },
  stickyLabel: { fontSize: 10.5, fontWeight: '600', color: colors.muted },
  stickyPrice: { fontSize: 14.5, fontWeight: '900', color: colors.ink },
  stickyCartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  stickyCartBtnText: { fontSize: 12, fontWeight: '700', color: '#fff' },
  modalTopBar: {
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
  modalTitle: { fontSize: 15.5, fontWeight: '800', color: colors.ink, flex: 1, textAlign: 'center' },
  pickerSearchWrap: {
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
    borderRadius: radius.md,
  },
  pickerSearchInput: { flex: 1, fontSize: 14, color: colors.ink },
  sortRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  sortPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sortPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  sortPillText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
  compatFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.sageBg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  compatFilterText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.sageText },
  compatToggleBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  compatToggleText: { fontSize: 11, fontWeight: '700', color: colors.ink },
  pickerList: { padding: 14, paddingTop: 4, gap: 10 },
  candidateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36 },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
});
