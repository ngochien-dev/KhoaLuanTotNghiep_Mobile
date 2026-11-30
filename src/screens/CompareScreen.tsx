import React, { useMemo } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCompareStore } from '../stores/compareStore';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { conditionLabel, formatPrice } from '../utils/format';

export default function CompareScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const items = useCompareStore((s) => s.items);
  const remove = useCompareStore((s) => s.remove);
  const clear = useCompareStore((s) => s.clear);

  const minPrice = useMemo(() => {
    if (items.length === 0) return 0;
    return Math.min(...items.map((i) => Number(i.price || 0)));
  }, [items]);

  const allSpecKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const item of items) {
      for (const [k, v] of Object.entries(item.specifications ?? {})) {
        if (v !== null && v !== undefined && String(v).trim() !== '') {
          keys.add(k);
        }
      }
    }
    return Array.from(keys);
  }, [items]);

  const handleAskAiCompare = () => {
    const desc = items
      .map((item, idx) => `${idx + 1}. ${item.title} (${formatPrice(item.price)}, ${conditionLabel(item.itemCondition)})`)
      .join('; ');
    navigation.navigate('MainTabs', {
      screen: 'AiTab',
      params: {
        initialPrompt: `Hãy so sánh chi tiết và tư vấn giúp mình nên chọn sản phẩm nào trong các món sau: ${desc}`,
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>So sánh sản phẩm ({items.length}/3)</Text>
        {items.length > 0 ? (
          <TouchableOpacity onPress={clear}>
            <Text style={styles.clearLink}>Xóa hết</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 48 }} />
        )}
      </View>

      {items.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="git-compare-outline" size={48} color={colors.mutedLight} />
          <Text style={styles.emptyTitle}>Chưa có sản phẩm để so sánh</Text>
          <Text style={styles.emptySub}>
            Mở chi tiết 2–3 sản phẩm cùng danh mục rồi bấm nút "So sánh" để đối chiếu giá và thông số.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => navigation.navigate('MainTabs', { screen: 'HomeTab' })}
          >
            <Text style={styles.primaryBtnText}>Khám phá sản phẩm</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {items.length >= 2 && (
            <TouchableOpacity style={styles.aiBanner} onPress={handleAskAiCompare}>
              <Ionicons name="sparkles" size={18} color={colors.lavenderText} />
              <View style={{ flex: 1 }}>
                <Text style={styles.aiBannerTitle}>Nhờ AI phân tích nên chọn con nào</Text>
                <Text style={styles.aiBannerSub}>
                  So sánh hiệu năng/giá thành theo nhu cầu của bạn
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.lavenderText} />
            </TouchableOpacity>
          )}

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.table}>
              {/* Header product cards */}
              <View style={styles.row}>
                <View style={styles.labelCol}>
                  <Text style={styles.labelHeader}>Sản phẩm</Text>
                </View>
                {items.map((item) => {
                  const img =
                    item.primaryImageUrl ||
                    item.images?.find((x) => x.isPrimary)?.url ||
                    item.images?.[0]?.url;
                  return (
                    <View key={item.id} style={styles.valCol}>
                      <TouchableOpacity
                        style={styles.removeChip}
                        onPress={() => remove(item.id)}
                      >
                        <Ionicons name="close" size={14} color={colors.muted} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => navigation.navigate('ListingDetail', { listingId: item.id })}
                      >
                        {img ? (
                          <Image source={{ uri: img }} style={styles.thumb} />
                        ) : (
                          <View style={[styles.thumb, styles.imgFallback]}>
                            <Ionicons name="image-outline" size={22} color={colors.mutedLight} />
                          </View>
                        )}
                        <Text style={styles.prodTitle} numberOfLines={2}>
                          {item.title}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>

              {/* Price row */}
              <View style={styles.row}>
                <View style={styles.labelCol}>
                  <Text style={styles.rowLabel}>Giá bán</Text>
                </View>
                {items.map((item) => {
                  const best = items.length > 1 && Number(item.price || 0) === minPrice;
                  return (
                    <View key={item.id} style={[styles.valCol, best && styles.bestCell]}>
                      <Text style={styles.priceVal}>{formatPrice(item.price)}</Text>
                      {best && <Text style={styles.bestTag}>Giá tốt nhất</Text>}
                    </View>
                  );
                })}
              </View>

              {/* Condition row */}
              <View style={styles.row}>
                <View style={styles.labelCol}>
                  <Text style={styles.rowLabel}>Tình trạng</Text>
                </View>
                {items.map((item) => (
                  <View key={item.id} style={styles.valCol}>
                    <Text style={styles.cellVal}>{conditionLabel(item.itemCondition)}</Text>
                  </View>
                ))}
              </View>

              {/* Scope / Seller row */}
              <View style={styles.row}>
                <View style={styles.labelCol}>
                  <Text style={styles.rowLabel}>Người bán</Text>
                </View>
                {items.map((item) => (
                  <View key={item.id} style={styles.valCol}>
                    <Text style={styles.cellVal}>
                      {item.listingScope === 'SHOP'
                        ? item.shop?.shopName || 'Cửa hàng'
                        : item.seller?.fullName || item.sellerName || 'Cá nhân'}
                    </Text>
                    <Text style={styles.cellSub}>
                      {item.listingScope === 'SHOP' ? 'Cửa hàng' : 'Cá nhân'}
                    </Text>
                  </View>
                ))}
              </View>

              {/* City row */}
              <View style={styles.row}>
                <View style={styles.labelCol}>
                  <Text style={styles.rowLabel}>Khu vực</Text>
                </View>
                {items.map((item) => (
                  <View key={item.id} style={styles.valCol}>
                    <Text style={styles.cellVal}>{item.city || '—'}</Text>
                  </View>
                ))}
              </View>

              {/* Specifications rows */}
              {allSpecKeys.map((specKey) => (
                <View key={specKey} style={styles.row}>
                  <View style={styles.labelCol}>
                    <Text style={styles.rowLabel}>{specKey.replace(/_/g, ' ')}</Text>
                  </View>
                  {items.map((item) => {
                    const val = item.specifications?.[specKey];
                    return (
                      <View key={item.id} style={styles.valCol}>
                        <Text style={styles.cellVal}>
                          {val !== null && val !== undefined && String(val).trim() !== ''
                            ? String(val)
                            : '—'}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </ScrollView>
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
  clearLink: { fontSize: 12, fontWeight: '700', color: colors.danger },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  emptySub: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
  primaryBtn: {
    marginTop: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700' },
  scroll: { padding: 14, gap: 12 },
  aiBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    padding: 12,
  },
  aiBannerTitle: { fontSize: 13, fontWeight: '800', color: colors.lavenderText },
  aiBannerSub: { fontSize: 11, color: colors.lavenderText, opacity: 0.85 },
  table: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  labelCol: {
    width: 110,
    padding: 10,
    backgroundColor: colors.bg,
    justifyContent: 'center',
    borderRightWidth: 1,
    borderColor: colors.border,
  },
  labelHeader: { fontSize: 12, fontWeight: '800', color: colors.ink },
  rowLabel: { fontSize: 12, fontWeight: '700', color: colors.inkSoft, textTransform: 'capitalize' },
  valCol: {
    width: 165,
    padding: 10,
    borderRightWidth: 1,
    borderColor: colors.surfaceMuted,
    position: 'relative',
  },
  bestCell: { backgroundColor: colors.successBg },
  removeChip: {
    position: 'absolute',
    right: 6,
    top: 6,
    zIndex: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: { width: '100%', height: 96, borderRadius: 8, backgroundColor: colors.surfaceMuted, marginBottom: 6 },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  prodTitle: { fontSize: 12, fontWeight: '700', color: colors.ink, lineHeight: 17 },
  priceVal: { fontSize: 14, fontWeight: '800', color: colors.danger },
  bestTag: { marginTop: 3, fontSize: 10, fontWeight: '700', color: colors.success },
  cellVal: { fontSize: 12, fontWeight: '600', color: colors.ink, lineHeight: 17 },
  cellSub: { fontSize: 10, color: colors.muted, marginTop: 2 },
});
