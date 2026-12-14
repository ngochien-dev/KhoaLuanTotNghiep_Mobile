import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addressApi, type UserAddress } from '../services/api';
import { fetchVnProvinces, fetchVnProvinceWards } from '../services/locationApi';
import LocationPickerModal from '../components/LocationPickerModal';
import { colors, radius } from '../theme';
import { extractErrorMessage } from '../utils/format';

export default function AddressesScreen() {
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [addressDetail, setAddressDetail] = useState('');
  const [selectedProvince, setSelectedProvince] = useState<{ code: number; name: string } | null>(null);
  const [selectedWard, setSelectedWard] = useState<string>('');
  const [provincePickerOpen, setProvincePickerOpen] = useState(false);
  const [wardPickerOpen, setWardPickerOpen] = useState(false);

  const listQuery = useQuery({
    queryKey: ['addresses'],
    queryFn: async () => (await addressApi.list()).data ?? [],
  });

  const provincesQuery = useQuery({
    queryKey: ['vn-provinces-v2'],
    staleTime: 24 * 60 * 60_000,
    queryFn: fetchVnProvinces,
  });

  const wardsQuery = useQuery({
    queryKey: ['vn-wards-v2', selectedProvince?.code ?? 0],
    enabled: Boolean(selectedProvince?.code),
    staleTime: 24 * 60 * 60_000,
    queryFn: () => fetchVnProvinceWards(selectedProvince!.code),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      addressApi.create({
        addressDetail: addressDetail.trim(),
        ward: selectedWard.trim(),
        city: selectedProvince?.name ?? '',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['addresses'] });
      setAddOpen(false);
      setAddressDetail('');
      setSelectedProvince(null);
      setSelectedWard('');
    },
    onError: (err) => Alert.alert('Lỗi thêm địa chỉ', extractErrorMessage(err)),
  });

  const defaultMutation = useMutation({
    mutationFn: (id: string) => addressApi.setDefault(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['addresses'] }),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => addressApi.remove(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['addresses'] }),
  });

  const handleCreate = () => {
    if (!selectedProvince) {
      Alert.alert('Thiếu tỉnh/thành phố', 'Vui lòng chọn Tỉnh / Thành phố từ danh sách.');
      return;
    }
    if (!selectedWard.trim()) {
      Alert.alert('Thiếu phường/xã', 'Vui lòng chọn Phường / Xã từ danh sách.');
      return;
    }
    if (!addressDetail.trim()) {
      Alert.alert('Thiếu địa chỉ chi tiết', 'Vui lòng nhập số nhà, tên đường.');
      return;
    }
    createMutation.mutate();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Sổ địa chỉ nhận hàng</Text>
        <TouchableOpacity style={styles.addHeaderBtn} onPress={() => setAddOpen(true)}>
          <Ionicons name="add" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      {listQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList<UserAddress>
          data={listQuery.data ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.center}>
              <View style={styles.emptyIcon}>
                <Ionicons name="location-outline" size={32} color={colors.lavenderText} />
              </View>
              <Text style={styles.emptyTitle}>Chưa có địa chỉ nhận hàng</Text>
              <Text style={styles.emptyText}>
                Thêm địa chỉ chuẩn Tỉnh/Thành và Phường/Xã để tính phí giao hàng chính xác.
              </Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => setAddOpen(true)}>
                <Ionicons name="add-circle-outline" size={16} color="#fff" />
                <Text style={styles.primaryBtnText}>Thêm địa chỉ mới</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.card, item.defaultAddress && styles.cardDefault]}>
              <View style={styles.cardTop}>
                <View style={styles.pinIcon}>
                  <Ionicons
                    name={item.defaultAddress ? 'location' : 'location-outline'}
                    size={17}
                    color={item.defaultAddress ? colors.lavenderText : colors.inkSoft}
                  />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.addrHeaderRow}>
                    <Text style={styles.addrCity} numberOfLines={1}>
                      {item.city || 'Việt Nam'}
                    </Text>
                    {item.defaultAddress && (
                      <View style={styles.defaultBadge}>
                        <Text style={styles.defaultBadgeText}>Mặc định</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.addrTitle}>
                    {[item.addressDetail, item.ward].filter(Boolean).join(', ')}
                  </Text>
                </View>
              </View>
              <View style={styles.cardActions}>
                {!item.defaultAddress && (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => defaultMutation.mutate(item.id)}
                  >
                    <Text style={styles.actionText}>Đặt làm mặc định</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.deleteBtn}
                  onPress={() =>
                    Alert.alert('Xóa địa chỉ?', 'Bạn có chắc muốn xóa địa chỉ này?', [
                      { text: 'Hủy', style: 'cancel' },
                      {
                        text: 'Xóa',
                        style: 'destructive',
                        onPress: () => removeMutation.mutate(item.id),
                      },
                    ])
                  }
                >
                  <Ionicons name="trash-outline" size={15} color={colors.danger} />
                  <Text style={styles.deleteText}>Xóa</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}

      {/* Modal thêm địa chỉ chuẩn hành chính 2 cấp Việt Nam (Tỉnh/Thành -> Phường/Xã) */}
      <Modal
        visible={addOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAddOpen(false)}
      >
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <View style={styles.dialogHeader}>
              <Text style={styles.dialogTitle}>Thêm địa chỉ nhận hàng</Text>
              <TouchableOpacity onPress={() => setAddOpen(false)}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </TouchableOpacity>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Tỉnh / Thành phố *</Text>
              <TouchableOpacity
                style={styles.selectBox}
                onPress={() => setProvincePickerOpen(true)}
              >
                <Text
                  style={[styles.selectText, !selectedProvince && styles.selectPlaceholder]}
                  numberOfLines={1}
                >
                  {selectedProvince?.name || 'Chọn Tỉnh / Thành phố'}
                </Text>
                <Ionicons name="chevron-down" size={17} color={colors.muted} />
              </TouchableOpacity>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Phường / Xã *</Text>
              <TouchableOpacity
                style={[styles.selectBox, !selectedProvince && styles.selectDisabled]}
                disabled={!selectedProvince}
                onPress={() => setWardPickerOpen(true)}
              >
                <Text
                  style={[styles.selectText, !selectedWard && styles.selectPlaceholder]}
                  numberOfLines={1}
                >
                  {selectedWard ||
                    (selectedProvince ? 'Chọn Phường / Xã' : 'Vui lòng chọn Tỉnh / Thành phố trước')}
                </Text>
                <Ionicons name="chevron-down" size={17} color={colors.muted} />
              </TouchableOpacity>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Số nhà, tên đường *</Text>
              <TextInput
                value={addressDetail}
                onChangeText={setAddressDetail}
                placeholder="VD: 12 Nguyễn Văn Bảo"
                placeholderTextColor={colors.mutedLight}
                style={styles.input}
              />
            </View>

            <View style={styles.dialogActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setAddOpen(false)}>
                <Text style={styles.cancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.okBtn}
                disabled={createMutation.isPending}
                onPress={handleCreate}
              >
                <Text style={styles.okText}>
                  {createMutation.isPending ? 'Đang lưu...' : 'Lưu địa chỉ'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <LocationPickerModal
        visible={provincePickerOpen}
        title="Chọn Tỉnh / Thành phố"
        placeholder="Tìm tỉnh, thành phố (VD: Ho Chi Minh, Ha Noi)..."
        items={(provincesQuery.data ?? []).map((p) => ({ code: p.code, name: p.name }))}
        loading={provincesQuery.isPending}
        selectedName={selectedProvince?.name}
        onSelect={(item) => {
          setSelectedProvince({ code: Number(item.code), name: item.name });
          setSelectedWard('');
        }}
        onClose={() => setProvincePickerOpen(false)}
      />

      <LocationPickerModal
        visible={wardPickerOpen}
        title={selectedProvince ? `Phường / Xã · ${selectedProvince.name}` : 'Chọn Phường / Xã'}
        placeholder="Tìm phường, xã..."
        items={(wardsQuery.data ?? []).map((w) => ({ code: w.code, name: w.name }))}
        loading={wardsQuery.isPending}
        selectedName={selectedWard}
        onSelect={(item) => setSelectedWard(item.name)}
        onClose={() => setWardPickerOpen(false)}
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
  addHeaderBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: colors.lavenderBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
  primaryBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 13.5 },
  list: { padding: 14, gap: 10 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
    elevation: 1,
  },
  cardDefault: {
    borderColor: colors.lavenderBorder,
    backgroundColor: '#fdfcff',
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  pinIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.lavenderBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addrHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addrCity: { fontSize: 14, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  addrTitle: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  defaultBadge: {
    backgroundColor: colors.sageBg,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  defaultBadgeText: { fontSize: 10, fontWeight: '700', color: colors.sageText },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  actionBtn: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  actionText: { fontSize: 12, fontWeight: '700', color: colors.inkSoft },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerBg,
  },
  deleteText: { fontSize: 12, fontWeight: '700', color: colors.danger },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'center',
    padding: 18,
  },
  dialog: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: 18,
    gap: 12,
  },
  dialogHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dialogTitle: { fontSize: 16.5, fontWeight: '800', color: colors.ink },
  field: { gap: 5 },
  fieldLabel: { fontSize: 12.5, fontWeight: '700', color: colors.inkSoft },
  selectBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: colors.bg,
  },
  selectDisabled: { opacity: 0.55 },
  selectText: { fontSize: 14, color: colors.ink, fontWeight: '600', flex: 1 },
  selectPlaceholder: { color: colors.mutedLight, fontWeight: '400' },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  cancelText: { fontSize: 13.5, fontWeight: '600', color: colors.muted },
  okBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  okText: { color: '#fff', fontSize: 13.5, fontWeight: '700' },
});
