import React, { useMemo, useState } from 'react';
import {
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
import type { CategoryItem } from '../services/api';
import { normalizeVi } from '../services/locationApi';
import { colors, radius } from '../theme';

interface CategoryPickerModalProps {
  visible: boolean;
  categoriesTree: CategoryItem[];
  selectedSlug?: string;
  selectedId?: number | null;
  /** Chế độ 'browse' cho phép chọn cả danh mục cha & "Tất cả"; chế độ 'leaf' chỉ chọn danh mục lá (khi đăng tin) */
  mode?: 'browse' | 'leaf';
  title?: string;
  onSelect: (category: CategoryItem | null) => void;
  onClose: () => void;
}

export function getCategoryIconName(cat: Pick<CategoryItem, 'slug' | 'name'>): keyof typeof Ionicons.glyphMap {
  const key = `${cat.slug} ${cat.name}`.toLowerCase();
  if (key.includes('laptop')) return 'laptop-outline';
  if (key.includes('man-hinh') || key.includes('màn hình') || key.includes('monitor')) {
    return 'desktop-outline';
  }
  if (key.includes('vga') || key.includes('gpu') || key.includes('card')) {
    return 'videocam-outline';
  }
  if (key.includes('cpu') || key.includes('vi-xu-ly') || key.includes('linh-kien') || key.includes('linh kiện')) {
    return 'hardware-chip-outline';
  }
  if (key.includes('main')) return 'grid-outline';
  if (key.includes('ram')) return 'albums-outline';
  if (key.includes('o-cung') || key.includes('ssd') || key.includes('hdd') || key.includes('storage')) {
    return 'save-outline';
  }
  if (key.includes('nguon') || key.includes('psu')) return 'flash-outline';
  if (key.includes('case') || key.includes('vo-may')) return 'cube-outline';
  if (key.includes('tan-nhiet') || key.includes('tản nhiệt')) return 'snow-outline';
  if (key.includes('ban-phim') || key.includes('chuot') || key.includes('ngoai-vi') || key.includes('ngoại vi')) {
    return 'game-controller-outline';
  }
  if (key.includes('mang') || key.includes('wifi') || key.includes('router')) {
    return 'wifi-outline';
  }
  if (key.includes('pc')) return 'tv-outline';
  return 'pricetag-outline';
}

// Modal hiển thị đầy đủ cây danh mục (Cha -> Con) để chọn nhanh 1-2 chạm không cần kéo ngang
export default function CategoryPickerModal({
  visible,
  categoriesTree,
  selectedSlug,
  selectedId,
  mode = 'browse',
  title = 'Tất cả danh mục',
  onSelect,
  onClose,
}: CategoryPickerModalProps) {
  const [search, setSearch] = useState('');

  const filteredTree = useMemo(() => {
    const q = normalizeVi(search);
    if (!q) return categoriesTree;
    return categoriesTree
      .map((parent) => {
        const parentMatches = normalizeVi(parent.name).includes(q);
        const matchedChildren = (parent.children ?? []).filter((ch) =>
          normalizeVi(ch.name).includes(q),
        );
        if (parentMatches) return parent;
        if (matchedChildren.length > 0) {
          return { ...parent, children: matchedChildren };
        }
        return null;
      })
      .filter((x): x is CategoryItem => x !== null);
  }, [categoriesTree, search]);

  const isSelected = (cat: CategoryItem) =>
    (selectedSlug && cat.slug === selectedSlug) ||
    (selectedId != null && cat.id === selectedId);

  const handlePick = (cat: CategoryItem | null) => {
    onSelect(cat);
    setSearch('');
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Ionicons name="close" size={20} color={colors.ink} />
          </TouchableOpacity>
          <Text style={styles.title}>{title}</Text>
          <View style={{ width: 36 }} />
        </View>

        <View style={styles.searchWrap}>
          <Ionicons name="search" size={17} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm danh mục (VD: VGA, Laptop, Màn hình, RAM...)"
            placeholderTextColor={colors.mutedLight}
            style={styles.searchInput}
          />
          {search.length > 0 ? (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={colors.mutedLight} />
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {mode === 'browse' && !search.trim() && (
            <TouchableOpacity
              style={[styles.allRow, !selectedSlug && styles.allRowActive]}
              onPress={() => handlePick(null)}
            >
              <View style={[styles.parentIcon, !selectedSlug && styles.parentIconActive]}>
                <Ionicons
                  name="apps"
                  size={17}
                  color={!selectedSlug ? '#fff' : colors.primary}
                />
              </View>
              <Text style={[styles.allRowText, !selectedSlug && { color: colors.lavenderText }]}>
                Tất cả danh mục sản phẩm
              </Text>
              {!selectedSlug ? (
                <Ionicons name="checkmark-circle" size={19} color={colors.primary} />
              ) : null}
            </TouchableOpacity>
          )}

          {filteredTree.map((parent) => {
            const hasChildren = (parent.children?.length ?? 0) > 0;
            const parentActive = isSelected(parent);
            return (
              <View key={parent.id} style={styles.groupCard}>
                <TouchableOpacity
                  style={styles.parentRow}
                  disabled={mode === 'leaf' && hasChildren}
                  activeOpacity={mode === 'leaf' && hasChildren ? 1 : 0.75}
                  onPress={() => handlePick(parent)}
                >
                  <View style={[styles.parentIcon, parentActive && styles.parentIconActive]}>
                    <Ionicons
                      name={getCategoryIconName(parent)}
                      size={17}
                      color={parentActive ? '#fff' : colors.primary}
                    />
                  </View>
                  <Text style={styles.parentTitle}>{parent.name}</Text>
                  {mode === 'browse' || !hasChildren ? (
                    <View style={[styles.selectTag, parentActive && styles.selectTagActive]}>
                      <Text style={[styles.selectTagText, parentActive && { color: '#fff' }]}>
                        {parentActive ? 'Đang chọn' : hasChildren ? 'Xem nhóm' : 'Chọn'}
                      </Text>
                    </View>
                  ) : null}
                </TouchableOpacity>

                {hasChildren ? (
                  <View style={styles.childrenGrid}>
                    {parent.children!.map((child) => {
                      const active = isSelected(child);
                      return (
                        <TouchableOpacity
                          key={child.id}
                          style={[styles.childPill, active && styles.childPillActive]}
                          onPress={() => handlePick(child)}
                        >
                          <Ionicons
                            name={getCategoryIconName(child)}
                            size={14}
                            color={active ? '#fff' : colors.inkSoft}
                          />
                          <Text
                            style={[styles.childText, active && styles.childTextActive]}
                            numberOfLines={1}
                          >
                            {child.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          })}

          {filteredTree.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="search-outline" size={34} color={colors.mutedLight} />
              <Text style={styles.emptyText}>Không tìm thấy danh mục phù hợp.</Text>
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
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
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '800', color: colors.ink },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.ink },
  body: { padding: 14, paddingTop: 6, gap: 12, paddingBottom: 30 },
  allRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  allRowActive: {
    borderColor: colors.lavenderBorder,
    backgroundColor: colors.lavenderBg,
  },
  allRowText: { flex: 1, fontSize: 14, fontWeight: '800', color: colors.ink },
  groupCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 10,
    elevation: 1,
  },
  parentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  parentIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parentIconActive: {
    backgroundColor: colors.primary,
  },
  parentTitle: { flex: 1, fontSize: 14.5, fontWeight: '800', color: colors.ink },
  selectTag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  selectTagActive: {
    backgroundColor: colors.primary,
  },
  selectTagText: { fontSize: 11, fontWeight: '700', color: colors.inkSoft },
  childrenGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  childPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: '48.5%',
  },
  childPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  childText: { fontSize: 12.5, fontWeight: '600', color: colors.inkSoft, flexShrink: 1 },
  childTextActive: { color: '#fff', fontWeight: '700' },
  emptyBox: { padding: 36, alignItems: 'center', gap: 8 },
  emptyText: { fontSize: 13, color: colors.muted },
});
