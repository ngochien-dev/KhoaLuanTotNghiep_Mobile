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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cartApi,
  listingApi,
  pcBuilderApi,
  type ListingSummary,
  type SavedPcBuildDto,
} from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { usePcBuilderStore, type SelectedPcPart } from '../stores/pcBuilderStore';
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

const QUICK_BUDGETS = [
  { label: '12tr', value: '12000000' },
  { label: '18tr', value: '18000000' },
  { label: '25tr', value: '25000000' },
  { label: '35tr', value: '35000000' },
];

export default function PcBuilderScreen() {
  const navigation = useNavigation<BuilderNav>();
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const parts = usePcBuilderStore((s) => s.parts);
  const budget = usePcBuilderStore((s) => s.budget);
  const setPart = usePcBuilderStore((s) => s.setPart);
  const removePart = usePcBuilderStore((s) => s.removePart);
  const setBudget = usePcBuilderStore((s) => s.setBudget);
  const setPartsMap = usePcBuilderStore((s) => s.setPartsMap);
  const clearAll = usePcBuilderStore((s) => s.clearAll);

  const [pickingSlot, setPickingSlot] = useState<PcSlotConfig | null>(null);
  const [pickerKeyword, setPickerKeyword] = useState('');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [buildNameInput, setBuildNameInput] = useState('');
  const [savedListOpen, setSavedListOpen] = useState(false);
  const [addingToCart, setAddingToCart] = useState(false);

  const selectedEntries = useMemo(
    () =>
      PC_SLOTS.map((slot) => ({ slot, part: parts[slot.slug] })).filter(
        (e): e is { slot: PcSlotConfig; part: SelectedPcPart } => Boolean(e.part),
      ),
    [parts],
  );

  const listingIds = useMemo(() => selectedEntries.map((e) => e.part.id), [selectedEntries]);
  const totalAmount = useMemo(
    () => selectedEntries.reduce((sum, e) => sum + Number(e.part.price || 0), 0),
    [selectedEntries],
  );
  const budgetNum = Number(budget) > 0 ? Number(budget) : null;
  const overBudget = Boolean(budgetNum && totalAmount > budgetNum);

  const checkQuery = useQuery({
    queryKey: ['pc-builder-check', listingIds.join(','), budgetNum ?? 0],
    enabled: listingIds.length > 0,
    queryFn: async () => (await pcBuilderApi.checkBuild(listingIds, budgetNum)).data,
  });

  const pickerQuery = useQuery({
    queryKey: ['pc-builder-picker', pickingSlot?.slug ?? '', pickerKeyword],
    enabled: Boolean(pickingSlot),
    queryFn: async () => {
      const res = await listingApi.getListings({
        categorySlug: pickingSlot?.slug,
        search: pickerKeyword.trim() || undefined,
        sortBy: 'createdAt',
        sortDirection: 'DESC',
        page: 0,
        size: 30,
      });
      return res.data?.content ?? [];
    },
  });

  const savedBuildsQuery = useQuery({
    queryKey: ['saved-pc-builds'],
    enabled: isAuthenticated && savedListOpen,
    queryFn: async () => (await pcBuilderApi.getSavedBuilds()).data ?? [],
  });

  const saveBuildMutation = useMutation({
    mutationFn: (name: string) => {
      const slots: Record<string, string> = {};
      for (const entry of selectedEntries) {
        slots[entry.slot.slug] = entry.part.id;
      }
      return pcBuilderApi.createSavedBuild({ name, budget: budgetNum, slots });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['saved-pc-builds'] });
      setSaveModalOpen(false);
      setBuildNameInput('');
      Alert.alert('Đã lưu cấu hình', 'Cấu hình đã được đồng bộ với tài khoản TechMarket của bạn.');
    },
    onError: (err) => Alert.alert('Lỗi lưu cấu hình', extractErrorMessage(err)),
  });

  const deleteSavedMutation = useMutation({
    mutationFn: (id: string) => pcBuilderApi.deleteSavedBuild(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['saved-pc-builds'] }),
  });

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
    });
    setPickingSlot(null);
    setPickerKeyword('');
  };

  const handleLoadSavedBuild = async (saved: SavedPcBuildDto) => {
    const map: Record<string, SelectedPcPart> = {};
    for (const [slot, dto] of Object.entries(saved.parts ?? {})) {
      map[slot] = {
        id: dto.id,
        title: dto.title,
        price: Number(dto.price || 0),
        primaryImageUrl: dto.primaryImageUrl,
        categoryName: dto.categoryName,
        categorySlug: dto.categorySlug || slot,
        itemCondition: dto.itemCondition,
        city: dto.city,
        sellerName: dto.sellerName,
      };
    }
    await setPartsMap(map, saved.budget ? String(saved.budget) : '', saved.id);
    setSavedListOpen(false);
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
        selectedEntries.map((e) => ({ listingId: e.part.id, quantity: 1 })),
      );
      const data = res.data;
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] });
      const ok = (data?.addedCount ?? 0) + (data?.updatedCount ?? 0);
      if (ok > 0) {
        Alert.alert(
          'Đã thêm cả bộ vào giỏ hàng',
          data?.skippedCount
            ? `Đã thêm ${ok} linh kiện (bỏ qua ${data.skippedCount} món không khả dụng).`
            : `Đã thêm trọn bộ ${ok} linh kiện vào giỏ hàng!`,
          [
            { text: 'Ở lại', style: 'cancel' },
            { text: 'Mở Giỏ hàng', onPress: () => navigation.navigate('Cart') },
          ],
        );
      } else {
        Alert.alert('Thông báo', data?.skippedReasons?.[0] || 'Không thể thêm cấu hình vào giỏ.');
      }
    } catch (err) {
      Alert.alert('Lỗi', extractErrorMessage(err));
    } finally {
      setAddingToCart(false);
    }
  };

  const handleAskAiComplete = () => {
    const prompt =
      selectedEntries.length === 0
        ? `Hãy gợi ý cho mình một cấu hình PC hoàn chỉnh${budgetNum ? ` tầm ${formatPrice(budgetNum)}` : ''}.`
        : `Mình đã chọn ${selectedEntries.map((e) => `${e.slot.shortLabel}: ${e.part.title}`).join(', ')}. Hãy điền nốt các linh kiện còn thiếu và kiểm tra tương thích giúp mình${budgetNum ? ` trong tầm ${formatPrice(budgetNum)}` : ''}!`;
    navigation.navigate('AiTab', { initialPrompt: prompt });
  };

  const report = checkQuery.data;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Tự Build PC</Text>
          <Text style={styles.headerSub}>Kiểm tra 10 luật tương thích theo kho hàng thật</Text>
        </View>
        <View style={styles.headerActions}>
          {isAuthenticated && (
            <TouchableOpacity style={styles.iconBtn} onPress={() => setSavedListOpen(true)}>
              <Ionicons name="folder-open-outline" size={18} color={colors.ink} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => {
              if (!isAuthenticated) {
                navigation.navigate('Auth', { initialMode: 'login' });
                return;
              }
              if (selectedEntries.length === 0) {
                Alert.alert('Chưa có linh kiện', 'Hãy chọn ít nhất 1 linh kiện trước khi lưu.');
                return;
              }
              setSaveModalOpen(true);
            }}
          >
            <Ionicons name="bookmark-outline" size={18} color={colors.ink} />
          </TouchableOpacity>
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
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Summary & Budget Card */}
        <View style={styles.card}>
          <View style={styles.totalRow}>
            <View>
              <Text style={styles.totalLabel}>Tổng chi phí ({selectedEntries.length}/8 linh kiện)</Text>
              <Text style={[styles.totalPrice, overBudget && { color: colors.danger }]}>
                {formatPrice(totalAmount)}
              </Text>
            </View>
            {report?.recommendedPsuWattage ? (
              <View style={styles.psuPill}>
                <Ionicons name="flash" size={13} color={colors.warning} />
                <Text style={styles.psuText}>Nguồn ≥ {report.recommendedPsuWattage}W</Text>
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

          {/* Primary Actions */}
          <View style={styles.ctaRow}>
            <TouchableOpacity
              style={[styles.primaryCta, (selectedEntries.length === 0 || addingToCart) && { opacity: 0.45 }]}
              disabled={selectedEntries.length === 0 || addingToCart}
              onPress={() => void handleAddFullBuildToCart()}
            >
              <Ionicons name="cart-outline" size={16} color="#fff" />
              <Text style={styles.primaryCtaText}>
                {addingToCart ? 'Đang thêm...' : 'Thêm cả bộ vào giỏ'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.aiCta} onPress={handleAskAiComplete}>
              <Ionicons name="sparkles" size={15} color={colors.lavenderText} />
              <Text style={styles.aiCtaText}>Nhờ AI</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Live 10-rule Compatibility Checker */}
        {selectedEntries.length > 0 && (
          <View style={styles.card}>
            <View style={styles.compatHeader}>
              <Text style={styles.sectionTitle}>Kiểm tra tương thích (10 luật)</Text>
              {checkQuery.isFetching && <ActivityIndicator size="small" color={colors.primary} />}
            </View>
            {report ? (
              <View style={{ gap: 8 }}>
                <View
                  style={[
                    styles.compatBanner,
                    report.compatible ? styles.compatOk : styles.compatBad,
                  ]}
                >
                  <Ionicons
                    name={report.compatible ? 'shield-checkmark' : 'alert-circle'}
                    size={18}
                    color={report.compatible ? colors.success : colors.danger}
                  />
                  <Text
                    style={[
                      styles.compatBannerText,
                      { color: report.compatible ? colors.success : colors.danger },
                    ]}
                  >
                    {report.compatible
                      ? 'Các linh kiện đã chọn tương thích tốt!'
                      : 'Phát hiện lỗi xung đột tương thích — xem chi tiết bên dưới'}
                  </Text>
                </View>

                {report.checks.map((chk, idx) => {
                  const isFail = chk.status === 'FAIL';
                  const isWarn = chk.status === 'WARN';
                  const isPass = chk.status === 'PASS';
                  return (
                    <View key={`${chk.rule}-${idx}`} style={styles.checkItem}>
                      <Ionicons
                        name={
                          isFail
                            ? 'close-circle'
                            : isWarn
                              ? 'warning'
                              : isPass
                                ? 'checkmark-circle'
                                : 'help-circle'
                        }
                        size={16}
                        color={
                          isFail
                            ? colors.danger
                            : isWarn
                              ? colors.warning
                              : isPass
                                ? colors.success
                                : colors.muted
                        }
                      />
                      <Text style={styles.checkText}>{chk.message}</Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        )}

        {/* 8 Part Slots */}
        <View style={styles.slotsContainer}>
          {PC_SLOTS.map((slot) => {
            const chosen = parts[slot.slug];
            return (
              <View key={slot.slug} style={styles.slotCard}>
                <View style={styles.slotLeft}>
                  <View style={[styles.slotIcon, chosen && { backgroundColor: colors.primary }]}>
                    <Ionicons
                      name={slot.icon as keyof typeof Ionicons.glyphMap}
                      size={18}
                      color={chosen ? '#fff' : colors.inkSoft}
                    />
                  </View>
                  {chosen ? (
                    <TouchableOpacity
                      style={{ flex: 1 }}
                      onPress={() => navigation.navigate('ListingDetail', { listingId: chosen.id })}
                    >
                      <Text style={styles.slotNameSmall}>{slot.shortLabel}</Text>
                      <Text style={styles.chosenTitle} numberOfLines={2}>
                        {chosen.title}
                      </Text>
                      <Text style={styles.chosenPrice}>{formatPrice(chosen.price)}</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={{ flex: 1 }}>
                      <Text style={styles.slotLabel}>{slot.label}</Text>
                      <Text style={styles.slotHint}>{slot.hint}</Text>
                    </View>
                  )}
                </View>

                <View style={styles.slotActions}>
                  {chosen ? (
                    <>
                      <TouchableOpacity
                        style={styles.changeBtn}
                        onPress={() => setPickingSlot(slot)}
                      >
                        <Text style={styles.changeBtnText}>Đổi</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.removeBtn}
                        onPress={() => void removePart(slot.slug)}
                      >
                        <Ionicons name="close" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    </>
                  ) : (
                    <TouchableOpacity
                      style={styles.pickBtn}
                      onPress={() => setPickingSlot(slot)}
                    >
                      <Ionicons name="add" size={15} color="#fff" />
                      <Text style={styles.pickBtnText}>Chọn</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Part Picker Modal */}
      <Modal
        visible={Boolean(pickingSlot)}
        animationType="slide"
        onRequestClose={() => {
          setPickingSlot(null);
          setPickerKeyword('');
        }}
      >
        <SafeAreaView style={styles.safe}>
          <View style={styles.pickerHeader}>
            <Text style={styles.pickerTitle}>Chọn {pickingSlot?.label}</Text>
            <TouchableOpacity
              onPress={() => {
                setPickingSlot(null);
                setPickerKeyword('');
              }}
            >
              <Ionicons name="close" size={24} color={colors.ink} />
            </TouchableOpacity>
          </View>
          <View style={styles.pickerSearchWrap}>
            <Ionicons name="search" size={17} color={colors.muted} />
            <TextInput
              value={pickerKeyword}
              onChangeText={setPickerKeyword}
              placeholder="Lọc theo tên linh kiện..."
              placeholderTextColor={colors.mutedLight}
              style={styles.pickerSearchInput}
            />
          </View>

          {pickerQuery.isPending ? (
            <ActivityIndicator style={{ marginTop: 32 }} size="large" color={colors.primary} />
          ) : (
            <FlatList<ListingSummary>
              data={pickerQuery.data ?? []}
              keyExtractor={(i) => i.id}
              contentContainerStyle={{ padding: 14, gap: 10 }}
              ListEmptyComponent={
                <Text style={styles.emptyModal}>Không có linh kiện nào đang bán trong mục này.</Text>
              }
              renderItem={({ item }) => {
                const img =
                  item.primaryImageUrl ||
                  item.images?.find((x) => x.isPrimary)?.url ||
                  item.images?.[0]?.url;
                return (
                  <TouchableOpacity
                    style={styles.candidateRow}
                    onPress={() => void handleSelectCandidate(item)}
                  >
                    {img ? (
                      <Image source={{ uri: img }} style={styles.candidateImg} />
                    ) : (
                      <View style={[styles.candidateImg, styles.imgFallback]}>
                        <Ionicons name="image-outline" size={20} color={colors.mutedLight} />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.candidateTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.candidatePrice}>{formatPrice(item.price)}</Text>
                      <Text style={styles.candidateMeta}>
                        {conditionLabel(item.itemCondition)}
                        {item.city ? ` · ${item.city.split(',').pop()?.trim()}` : ''}
                      </Text>
                    </View>
                    <View style={styles.selectChip}>
                      <Text style={styles.selectChipText}>Chọn</Text>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </SafeAreaView>
      </Modal>

      {/* Save Build Modal */}
      <Modal
        visible={saveModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSaveModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>Lưu cấu hình PC</Text>
            <TextInput
              value={buildNameInput}
              onChangeText={setBuildNameInput}
              placeholder="VD: PC Gaming RTX 4060 20 triệu"
              placeholderTextColor={colors.mutedLight}
              style={styles.dialogInput}
            />
            <View style={styles.dialogActions}>
              <TouchableOpacity style={styles.dialogCancel} onPress={() => setSaveModalOpen(false)}>
                <Text style={styles.dialogCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dialogOk}
                disabled={saveBuildMutation.isPending}
                onPress={() => {
                  const name = buildNameInput.trim() || `Cấu hình PC ${selectedEntries.length} món`;
                  saveBuildMutation.mutate(name);
                }}
              >
                <Text style={styles.dialogOkText}>
                  {saveBuildMutation.isPending ? 'Đang lưu...' : 'Lưu lại'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Saved Builds Modal */}
      <Modal
        visible={savedListOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSavedListOpen(false)}
      >
        <View style={styles.modalOverlayBottom}>
          <View style={styles.bottomSheet}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>Cấu hình PC đã lưu</Text>
              <TouchableOpacity onPress={() => setSavedListOpen(false)}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </TouchableOpacity>
            </View>
            {savedBuildsQuery.isPending ? (
              <ActivityIndicator style={{ marginVertical: 24 }} color={colors.primary} />
            ) : (savedBuildsQuery.data ?? []).length === 0 ? (
              <Text style={styles.emptyModal}>Bạn chưa lưu cấu hình PC nào.</Text>
            ) : (
              <FlatList<SavedPcBuildDto>
                data={savedBuildsQuery.data ?? []}
                keyExtractor={(b) => b.id}
                contentContainerStyle={{ gap: 10, paddingVertical: 8 }}
                renderItem={({ item }) => (
                  <View style={styles.savedRow}>
                    <TouchableOpacity
                      style={{ flex: 1 }}
                      onPress={() => void handleLoadSavedBuild(item)}
                    >
                      <Text style={styles.savedName}>{item.name}</Text>
                      <Text style={styles.savedMeta}>
                        {Object.keys(item.parts ?? {}).length} linh kiện · {formatPrice(item.totalPrice)}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => deleteSavedMutation.mutate(item.id)}
                      style={{ padding: 6 }}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </TouchableOpacity>
                  </View>
                )}
              />
            )}
          </View>
        </View>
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
  headerTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
  headerSub: { fontSize: 11, color: colors.muted },
  headerActions: { flexDirection: 'row', gap: 8 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { padding: 14, gap: 12, paddingBottom: 32 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 12,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalLabel: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  totalPrice: { fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: 2 },
  psuPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warningBg,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  psuText: { fontSize: 11, fontWeight: '700', color: colors.warning },
  budgetRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  budgetInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  presetBtn: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  presetBtnActive: { backgroundColor: colors.primary },
  presetText: { fontSize: 11, fontWeight: '700', color: colors.inkSoft },
  ctaRow: { flexDirection: 'row', gap: 8 },
  primaryCta: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 11,
  },
  primaryCtaText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  aiCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  aiCtaText: { color: colors.lavenderText, fontSize: 13, fontWeight: '700' },
  compatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: colors.ink },
  compatBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radius.sm,
  },
  compatOk: { backgroundColor: colors.successBg },
  compatBad: { backgroundColor: colors.dangerBg },
  compatBannerText: { flex: 1, fontSize: 12, fontWeight: '700' },
  checkItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  checkText: { flex: 1, fontSize: 12, color: colors.inkSoft, lineHeight: 17 },
  slotsContainer: { gap: 8 },
  slotCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  slotLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  slotIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotNameSmall: { fontSize: 10, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  chosenTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  chosenPrice: { fontSize: 12, fontWeight: '800', color: colors.danger, marginTop: 2 },
  slotLabel: { fontSize: 13, fontWeight: '700', color: colors.ink },
  slotHint: { fontSize: 11, color: colors.muted, marginTop: 1 },
  slotActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  pickBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  changeBtn: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  changeBtnText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  removeBtn: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pickerTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  pickerSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 14,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pickerSearchInput: { flex: 1, fontSize: 14, color: colors.ink },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  candidateImg: { width: 54, height: 54, borderRadius: 8, backgroundColor: colors.surfaceMuted },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  candidateTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  candidatePrice: { fontSize: 13, fontWeight: '800', color: colors.danger, marginTop: 2 },
  candidateMeta: { fontSize: 11, color: colors.muted, marginTop: 1 },
  selectChip: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  selectChipText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  emptyModal: { textAlign: 'center', color: colors.muted, paddingVertical: 32, fontSize: 13 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  dialogCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 18,
    gap: 12,
  },
  dialogTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  dialogInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
  },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  dialogCancel: { paddingHorizontal: 14, paddingVertical: 9 },
  dialogCancelText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  dialogOk: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  dialogOkText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  modalOverlayBottom: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  bottomSheet: {
    maxHeight: '72%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  savedName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  savedMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
});
