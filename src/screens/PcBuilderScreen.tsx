import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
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

// Bảng màu nhận diện riêng cho từng khe linh kiện giúp giao diện sinh động và dễ quét mắt
const SLOT_ACCENTS: Record<string, { bg: string; color: string; border: string }> = {
  cpu: { bg: '#eef2ff', color: '#4f46e5', border: '#c7d2fe' },
  mainboard: { bg: '#e0f2fe', color: '#0284c7', border: '#bae6fd' },
  ram: { bg: '#f3e8ff', color: '#7c3aed', border: '#ddd6fe' },
  vga: { bg: '#ffe4e6', color: '#e11d48', border: '#fecdd3' },
  storage: { bg: '#fef3c7', color: '#d97706', border: '#fde68a' },
  psu: { bg: '#d1fae5', color: '#059669', border: '#a7f3d0' },
  'case-vo-may-tinh': { bg: '#f1f5f9', color: '#334155', border: '#cbd5e1' },
  'tan-nhiet-cpu': { bg: '#cffafe', color: '#0891b2', border: '#a5f3fc' },
};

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

// Lấy nhanh 2-3 thông số nổi bật để hiển thị dưới tên linh kiện trong danh sách chọn
function extractSpecHighlights(specs: Record<string, unknown> | undefined): string[] {
  if (!specs) return [];
  const preferredKeys = [
    'socket',
    'ram_type',
    'type',
    'capacity_gb',
    'vram_gb',
    'wattage',
    'form_factor',
    'tdp',
    'speed_mhz',
    'interface',
  ];
  const out: string[] = [];
  for (const k of preferredKeys) {
    const val = specs[k];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      if (k === 'vram_gb') out.push(`${val}GB VRAM`);
      else if (k === 'capacity_gb') out.push(`${val}GB`);
      else if (k === 'wattage') out.push(`${val}W`);
      else if (k === 'tdp') out.push(`TDP ${val}W`);
      else if (k === 'speed_mhz') out.push(`${val}MHz`);
      else out.push(String(val));
      if (out.length >= 3) break;
    }
  }
  return out;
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

// Màn hình Tự Build PC thiết kế mới: Hero dashboard tối gọn mắt, 8 khe linh kiện tinh gọn có màu nhận diện & lọc tương thích tức thì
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
      <StatusBar barStyle="light-content" />

      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Dashboard tối sang trọng — đồng bộ ngôn ngữ thiết kế với Trang chủ */}
        <View style={styles.hero}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroBrand}>
              <View style={styles.heroLogoBox}>
                <Ionicons name="hardware-chip" size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.heroTitle}>Tự Build PC</Text>
                <Text style={styles.heroSub}>Tự động lọc linh kiện tương thích theo cấu hình</Text>
              </View>
            </View>
            {selectedEntries.length > 0 && (
              <TouchableOpacity
                style={styles.heroClearBtn}
                onPress={() =>
                  Alert.alert('Làm mới cấu hình?', 'Xóa toàn bộ linh kiện đã chọn?', [
                    { text: 'Hủy', style: 'cancel' },
                    { text: 'Xóa hết', style: 'destructive', onPress: () => void clearAll() },
                  ])
                }
                accessibilityLabel="Xóa cấu hình"
              >
                <Ionicons name="trash-outline" size={16} color="#fca5a5" />
              </TouchableOpacity>
            )}
          </View>

          {/* Tổng giá trị cấu hình + Thanh tiến độ 8 khe linh kiện */}
          <View style={styles.summaryRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryCaption}>TỔNG CẤU HÌNH</Text>
              <Text style={[styles.summaryPrice, overBudget && { color: '#fda4af' }]}>
                {formatPrice(totalAmount)}
              </Text>
            </View>
            <View style={styles.progressBadge}>
              <Text style={styles.progressBadgeNum}>
                {selectedEntries.length}/{PC_SLOTS.length}
              </Text>
              <Text style={styles.progressBadgeLabel}>linh kiện</Text>
            </View>
          </View>

          {/* 8 vạch tiến độ trực quan */}
          <View style={styles.segmentTrack}>
            {PC_SLOTS.map((s) => {
              const filled = Boolean(parts[s.slug]);
              return (
                <View
                  key={s.slug}
                  style={[styles.segmentBar, filled && styles.segmentBarFilled]}
                />
              );
            })}
          </View>

          {/* Hộp ngân sách mục tiêu gọn trên nền tối kính mờ */}
          <View style={styles.budgetGlass}>
            <View style={styles.budgetInputRow}>
              <Ionicons name="wallet-outline" size={15} color="#94a3b8" />
              <TextInput
                value={formatBudgetInput(budget)}
                onChangeText={(t) => void setBudget(t.replace(/\D/g, ''))}
                keyboardType="number-pad"
                placeholder="Đặt ngân sách mục tiêu (VNĐ)"
                placeholderTextColor="#64748b"
                style={styles.budgetInput}
              />
              {budgetNum ? (
                <View style={[styles.budgetChip, overBudget && styles.budgetChipOver]}>
                  <Text style={[styles.budgetChipText, overBudget && { color: '#fecdd3' }]}>
                    {overBudget
                      ? `Vượt ${formatPrice(totalAmount - budgetNum)}`
                      : `Còn ${formatPrice(budgetNum - totalAmount)}`}
                  </Text>
                </View>
              ) : null}
              {budget.length > 0 ? (
                <TouchableOpacity onPress={() => void setBudget('')}>
                  <Ionicons name="close-circle" size={16} color="#94a3b8" />
                </TouchableOpacity>
              ) : null}
            </View>

            {budgetNum ? (
              <View style={styles.budgetProgressTrack}>
                <View
                  style={[
                    styles.budgetProgressFill,
                    {
                      width: `${Math.round(budgetRatio * 100)}%`,
                      backgroundColor: overBudget ? '#fb7185' : '#34d399',
                    },
                  ]}
                />
              </View>
            ) : null}

            <View style={styles.presetRow}>
              {QUICK_BUDGETS.map((q) => {
                const active = budget === q.value;
                return (
                  <TouchableOpacity
                    key={q.value}
                    style={[styles.presetBtn, active && styles.presetBtnActive]}
                    onPress={() => void setBudget(active ? '' : q.value)}
                  >
                    <Text style={[styles.presetText, active && styles.presetTextActive]}>
                      {q.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Trạng thái tương thích / Công suất / Nút nhờ AI nhận xét */}
          {selectedEntries.length > 0 ? (
            <View style={styles.heroFooterRow}>
              <View
                style={[
                  styles.healthPill,
                  buildHealth.warnings.length > 0 && styles.healthPillWarn,
                ]}
              >
                <Ionicons
                  name={buildHealth.warnings.length > 0 ? 'warning' : 'checkmark-circle'}
                  size={14}
                  color={buildHealth.warnings.length > 0 ? '#fbbf24' : '#34d399'}
                />
                <Text style={styles.healthPillText} numberOfLines={2}>
                  {buildHealth.warnings.length > 0
                    ? buildHealth.warnings[0]
                    : buildHealth.estimatedWatt
                      ? `Tương thích tốt · ~${buildHealth.estimatedWatt}W (PSU ≥ ${buildHealth.recommendedPsu}W)`
                      : 'Linh kiện đã chọn tương thích tốt'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.aiReviewPill}
                activeOpacity={0.85}
                onPress={handleAskAiReview}
              >
                <Ionicons name="sparkles" size={14} color="#fff" />
                <Text style={styles.aiReviewPillText}>AI nhận xét</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.guideRow}>
              <Ionicons name="sparkles-outline" size={14} color="#a5b4fc" />
              <Text style={styles.guideText}>
                Mẹo: Chọn <Text style={{ fontWeight: '800', color: '#fff' }}>CPU</Text> trước để tự
                động lọc Mainboard, RAM & Nguồn khớp chuẩn.
              </Text>
            </View>
          )}
        </View>

        {/* Danh sách 8 khe linh kiện nhỏ gọn, trực quan, không còn khung nét đứt thô */}
        <View style={styles.slotsSection}>
          <View style={styles.slotsHeaderRow}>
            <Text style={styles.slotsSectionTitle}>Danh sách linh kiện</Text>
            <Text style={styles.slotsSectionMeta}>
              {selectedEntries.length > 0 ? `${totalUnits} sản phẩm` : '8 hạng mục'}
            </Text>
          </View>

          <View style={styles.slotsList}>
            {PC_SLOTS.map((slot, index) => {
              const selected = parts[slot.slug];
              const qty = getPartQuantity(selected);
              const isEssential = ESSENTIAL_SLOTS.has(slot.slug);
              const isRecommendedNext = !selected && nextRecommendedSlot?.slug === slot.slug;
              const accent = SLOT_ACCENTS[slot.slug] ?? {
                bg: colors.surfaceMuted,
                color: colors.inkSoft,
                border: colors.border,
              };
              const maxStock =
                typeof selected?.quantity === 'number' && selected.quantity > 0
                  ? selected.quantity
                  : 99;

              if (!selected) {
                return (
                  <TouchableOpacity
                    key={slot.slug}
                    activeOpacity={0.82}
                    onPress={() => handleOpenPicker(slot)}
                    style={[
                      styles.emptySlotRow,
                      isRecommendedNext && styles.emptySlotRowHighlight,
                    ]}
                  >
                    <View
                      style={[
                        styles.slotIconBox,
                        { backgroundColor: accent.bg, borderColor: accent.border },
                      ]}
                    >
                      <Ionicons
                        name={slot.icon as keyof typeof Ionicons.glyphMap}
                        size={19}
                        color={accent.color}
                      />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.slotNameLine}>
                        <Text style={styles.slotName} numberOfLines={1}>
                          {slot.shortLabel}
                        </Text>
                        <Text style={styles.slotStepDot}>· #{index + 1}</Text>
                        {isEssential ? (
                          <View style={styles.reqDotBadge}>
                            <Text style={styles.reqDotText}>Cần thiết</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.slotDesc,
                          isRecommendedNext && { color: '#4f46e5', fontWeight: '600' },
                        ]}
                        numberOfLines={1}
                      >
                        {isRecommendedNext ? `Gợi ý chọn bước này · ${slot.hint}` : slot.hint}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.pickChip,
                        isRecommendedNext && styles.pickChipHighlight,
                      ]}
                    >
                      <Ionicons
                        name="add"
                        size={15}
                        color={isRecommendedNext ? '#fff' : colors.ink}
                      />
                      <Text
                        style={[
                          styles.pickChipText,
                          isRecommendedNext && { color: '#fff' },
                        ]}
                      >
                        Chọn
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              }

              const specTags = extractSpecHighlights(selected.specifications);
              return (
                <View
                  key={slot.slug}
                  style={[styles.filledSlotCard, { borderLeftColor: accent.color }]}
                >
                  <View style={styles.filledSlotTop}>
                    <View style={[styles.slotTagPill, { backgroundColor: accent.bg }]}>
                      <Ionicons
                        name={slot.icon as keyof typeof Ionicons.glyphMap}
                        size={12}
                        color={accent.color}
                      />
                      <Text style={[styles.slotTagText, { color: accent.color }]}>
                        {slot.shortLabel}
                      </Text>
                    </View>
                    <View style={styles.slotHeaderActions}>
                      <TouchableOpacity
                        style={styles.changePill}
                        onPress={() => handleOpenPicker(slot)}
                      >
                        <Ionicons name="swap-horizontal" size={12} color="#4f46e5" />
                        <Text style={styles.changeLink}>Đổi</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.removeIconBtn}
                        onPress={() => void removePart(slot.slug)}
                      >
                        <Ionicons name="close" size={15} color={colors.muted} />
                      </TouchableOpacity>
                    </View>
                  </View>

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
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.partTitle} numberOfLines={2}>
                        {selected.title}
                      </Text>
                      {specTags.length > 0 ? (
                        <View style={styles.specChipRow}>
                          {specTags.map((tag) => (
                            <View key={tag} style={styles.specMiniChip}>
                              <Text style={styles.specMiniChipText}>{tag}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                      <View style={styles.partBottomLine}>
                        <Text style={styles.partPrice}>
                          {formatPrice(selected.price * qty)}
                        </Text>
                        <View style={styles.qtyStepper}>
                          <TouchableOpacity
                            style={[styles.qtyBtn, qty <= 1 && { opacity: 0.35 }]}
                            disabled={qty <= 1}
                            onPress={() => void setPartQuantity(slot.slug, qty - 1)}
                          >
                            <Ionicons name="remove" size={13} color={colors.ink} />
                          </TouchableOpacity>
                          <Text style={styles.qtyValue}>{qty}</Text>
                          <TouchableOpacity
                            style={[styles.qtyBtn, qty >= maxStock && { opacity: 0.35 }]}
                            disabled={qty >= maxStock}
                            onPress={() => void setPartQuantity(slot.slug, qty + 1)}
                          >
                            <Ionicons name="add" size={13} color={colors.ink} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* Thanh tổng tiền & Thêm cả bộ vào giỏ nền tối ghim ở đáy (chừa bên phải cho nút nổi ✨ AI) */}
      {selectedEntries.length > 0 && (
        <View style={styles.stickyCheckoutBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.stickyLabel}>
              {selectedEntries.length} khe · {totalUnits} món
            </Text>
            <Text
              style={[styles.stickyPrice, overBudget && { color: '#fda4af' }]}
              numberOfLines={1}
            >
              {formatPrice(totalAmount)}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.stickyCartBtn, addingToCart && { opacity: 0.6 }]}
            disabled={addingToCart}
            onPress={() => void handleAddFullBuildToCart()}
          >
            <Ionicons name="cart" size={15} color="#fff" />
            <Text style={styles.stickyCartBtnText}>
              {addingToCart ? 'Đang thêm...' : 'Thêm giỏ'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Part Picker Modal với thanh tìm kiếm, sắp xếp giá & lọc tự động tương thích */}
      <Modal
        visible={Boolean(pickingSlot)}
        animationType="slide"
        onRequestClose={() => setPickingSlot(null)}
      >
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom']}>
          <View style={styles.modalTopBar}>
            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setPickingSlot(null)}>
              <Ionicons name="close" size={19} color="#fff" />
            </TouchableOpacity>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                Chọn {pickingSlot?.shortLabel}
              </Text>
              <Text style={styles.modalSub} numberOfLines={1}>
                {pickingSlot?.hint}
              </Text>
            </View>
            <View style={{ width: 34 }} />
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
                  <Ionicons name="hardware-chip-outline" size={38} color={colors.mutedLight} />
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
                const specs = extractSpecHighlights(item.specifications);
                return (
                  <TouchableOpacity
                    style={styles.candidateCard}
                    activeOpacity={0.82}
                    onPress={() => void handleSelectCandidate(item)}
                  >
                    {img ? (
                      <Image source={{ uri: img }} style={styles.candidateImg} />
                    ) : (
                      <View style={[styles.candidateImg, styles.imgFallback]}>
                        <Ionicons name="cube-outline" size={22} color={colors.mutedLight} />
                      </View>
                    )}
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.partTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      {specs.length > 0 ? (
                        <View style={styles.specChipRow}>
                          {specs.map((tag) => (
                            <View key={tag} style={styles.specMiniChip}>
                              <Text style={styles.specMiniChipText}>{tag}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                      <Text style={styles.partPrice}>{formatPrice(item.price)}</Text>
                      <Text style={styles.partMeta}>
                        {conditionLabel(item.itemCondition)}
                        {item.city ? ` · ${item.city}` : ''}
                        {item.quantity && item.quantity > 1 ? ` · Còn ${item.quantity}` : ''}
                      </Text>
                    </View>
                    <View style={styles.candidateAddBtn}>
                      <Ionicons name="add" size={18} color="#fff" />
                    </View>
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
  safe: { flex: 1, backgroundColor: '#0f172a' },
  modalSafe: { flex: 1, backgroundColor: colors.bg },
  scroll: {
    backgroundColor: colors.bg,
    paddingBottom: 112,
    flexGrow: 1,
  },
  hero: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 18,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    gap: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroBrand: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  heroLogoBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 17, fontWeight: '800', color: '#fff', letterSpacing: -0.2 },
  heroSub: { fontSize: 11.5, color: '#94a3b8', marginTop: 1 },
  heroClearBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: 'rgba(248,113,113,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 2,
  },
  summaryCaption: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#94a3b8',
    letterSpacing: 0.7,
  },
  summaryPrice: {
    fontSize: 26,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -0.5,
    marginTop: 2,
  },
  progressBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: radius.full,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  progressBadgeNum: { fontSize: 13.5, fontWeight: '800', color: '#a5b4fc' },
  progressBadgeLabel: { fontSize: 11, fontWeight: '600', color: '#cbd5e1' },
  segmentTrack: { flexDirection: 'row', gap: 4 },
  segmentBar: {
    flex: 1,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  segmentBarFilled: { backgroundColor: '#6366f1' },
  budgetGlass: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: 11,
    gap: 9,
  },
  budgetInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  budgetInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#fff',
    fontWeight: '600',
    paddingVertical: 2,
  },
  budgetChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: 'rgba(52,211,153,0.16)',
  },
  budgetChipOver: { backgroundColor: 'rgba(251,113,133,0.2)' },
  budgetChipText: { fontSize: 10.5, fontWeight: '700', color: '#6ee7b7' },
  budgetProgressTrack: {
    height: 4,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  budgetProgressFill: { height: '100%', borderRadius: radius.full },
  presetRow: { flexDirection: 'row', gap: 6 },
  presetBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
  },
  presetBtnActive: { backgroundColor: '#4f46e5' },
  presetText: { fontSize: 11.5, fontWeight: '700', color: '#cbd5e1' },
  presetTextActive: { color: '#fff' },
  heroFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  healthPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(52,211,153,0.12)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  healthPillWarn: {
    backgroundColor: 'rgba(251,191,36,0.14)',
  },
  healthPillText: { flex: 1, fontSize: 11.5, fontWeight: '600', color: '#e2e8f0', lineHeight: 16 },
  aiReviewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#4f46e5',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  aiReviewPillText: { fontSize: 12, fontWeight: '800', color: '#fff' },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 4,
  },
  guideText: { flex: 1, fontSize: 11.5, color: '#cbd5e1', lineHeight: 16 },

  slotsSection: { padding: 14, gap: 10 },
  slotsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  slotsSectionTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  slotsSectionMeta: { fontSize: 12, fontWeight: '600', color: colors.muted },
  slotsList: { gap: 9 },

  emptySlotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 11,
    elevation: 1,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
  },
  emptySlotRowHighlight: {
    borderColor: '#a5b4fc',
    backgroundColor: '#fafaff',
    elevation: 2,
  },
  slotIconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotNameLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  slotName: { fontSize: 14, fontWeight: '800', color: colors.ink },
  slotStepDot: { fontSize: 11, fontWeight: '600', color: colors.mutedLight },
  reqDotBadge: {
    backgroundColor: '#f1f5f9',
    borderRadius: radius.full,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  reqDotText: { fontSize: 9.5, fontWeight: '700', color: colors.inkSoft },
  slotDesc: { fontSize: 11.5, color: colors.muted },
  pickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pickChipHighlight: {
    backgroundColor: '#4f46e5',
    borderColor: '#4f46e5',
  },
  pickChipText: { fontSize: 12, fontWeight: '800', color: colors.ink },

  filledSlotCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
    padding: 12,
    gap: 9,
    elevation: 2,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  filledSlotTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  slotTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: radius.full,
  },
  slotTagText: { fontSize: 11, fontWeight: '800' },
  slotHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  changePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: '#eef2ff',
  },
  changeLink: { fontSize: 11.5, fontWeight: '700', color: '#4f46e5' },
  removeIconBtn: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  partImg: { width: 60, height: 60, borderRadius: 12, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  partTitle: { fontSize: 13.5, fontWeight: '700', color: colors.ink, lineHeight: 18 },
  specChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  specMiniChip: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  specMiniChipText: { fontSize: 10, fontWeight: '700', color: colors.inkSoft },
  partBottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  partPrice: { fontSize: 14, fontWeight: '900', color: colors.danger },
  partMeta: { fontSize: 11, color: colors.muted },
  qtyStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  qtyBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  qtyValue: { minWidth: 22, textAlign: 'center', fontSize: 12.5, fontWeight: '800', color: colors.ink },

  stickyCheckoutBar: {
    position: 'absolute',
    left: 14,
    right: 102,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0f172a',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    elevation: 6,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
  },
  stickyLabel: { fontSize: 10.5, fontWeight: '600', color: '#94a3b8' },
  stickyPrice: { fontSize: 15, fontWeight: '900', color: '#ffffff' },
  stickyCartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#4f46e5',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  stickyCartBtnText: { fontSize: 12.5, fontWeight: '800', color: '#fff' },

  modalTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#0f172a',
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { fontSize: 15.5, fontWeight: '800', color: '#fff' },
  modalSub: { fontSize: 11, color: '#94a3b8', marginTop: 1 },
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
    borderRadius: 14,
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
    backgroundColor: '#0f172a',
    borderColor: '#0f172a',
  },
  sortPillText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  compatFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.sageBg,
    borderWidth: 1,
    borderColor: '#bbf7d0',
  },
  compatFilterText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.sageText },
  compatToggleBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  compatToggleText: { fontSize: 11, fontWeight: '700', color: colors.ink },
  pickerList: { padding: 14, paddingTop: 4, gap: 10 },
  candidateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    elevation: 1,
  },
  candidateImg: { width: 64, height: 64, borderRadius: 12, backgroundColor: colors.surfaceMuted },
  candidateAddBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10 },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
});
