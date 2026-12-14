import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { normalizeVi } from '../services/locationApi';
import { colors, radius } from '../theme';

export interface SelectableOption {
  code: number | string;
  name: string;
}

interface LocationPickerModalProps {
  visible: boolean;
  title: string;
  placeholder?: string;
  items: SelectableOption[];
  loading?: boolean;
  selectedName?: string;
  onSelect: (item: SelectableOption) => void;
  onClose: () => void;
}

// Modal chọn Tỉnh/Thành phố hoặc Phường/Xã có tìm kiếm không dấu tiếng Việt
export default function LocationPickerModal({
  visible,
  title,
  placeholder = 'Tìm kiếm...',
  items,
  loading,
  selectedName,
  onSelect,
  onClose,
}: LocationPickerModalProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = normalizeVi(query);
    if (!q) return items;
    return items.filter((item) => normalizeVi(item.name).includes(q));
  }, [items, query]);

  const handleClose = () => {
    setQuery('');
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.closeBtn} onPress={handleClose}>
            <Ionicons name="close" size={20} color={colors.ink} />
          </TouchableOpacity>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <View style={{ width: 36 }} />
        </View>

        <View style={styles.searchWrap}>
          <Ionicons name="search" size={17} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={placeholder}
            placeholderTextColor={colors.mutedLight}
            style={styles.searchInput}
          />
          {query.length > 0 ? (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={colors.mutedLight} />
            </TouchableOpacity>
          ) : null}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.hint}>Đang tải danh sách địa chỉ...</Text>
          </View>
        ) : (
          <FlatList<SelectableOption>
            data={filtered}
            keyExtractor={(item) => String(item.code)}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <View style={styles.center}>
                <Ionicons name="location-outline" size={34} color={colors.mutedLight} />
                <Text style={styles.hint}>Không tìm thấy địa chỉ phù hợp.</Text>
              </View>
            }
            renderItem={({ item }) => {
              const active = selectedName === item.name;
              return (
                <TouchableOpacity
                  style={[styles.row, active && styles.rowActive]}
                  onPress={() => {
                    onSelect(item);
                    setQuery('');
                    onClose();
                  }}
                >
                  <Text style={[styles.rowText, active && styles.rowTextActive]}>
                    {item.name}
                  </Text>
                  {active ? (
                    <Ionicons name="checkmark-circle" size={19} color={colors.primary} />
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color={colors.mutedLight} />
                  )}
                </TouchableOpacity>
              );
            }}
          />
        )}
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10 },
  hint: { fontSize: 13, color: colors.muted },
  list: { paddingHorizontal: 14, paddingBottom: 24, gap: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  rowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.lavenderBg,
  },
  rowText: { fontSize: 14, fontWeight: '600', color: colors.ink, flex: 1 },
  rowTextActive: { fontWeight: '800', color: colors.lavenderText },
});
