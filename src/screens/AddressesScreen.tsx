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
import { colors, radius } from '../theme';
import { extractErrorMessage } from '../utils/format';

export default function AddressesScreen() {
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [addressDetail, setAddressDetail] = useState('');
  const [ward, setWard] = useState('');
  const [city, setCity] = useState('');

  const listQuery = useQuery({
    queryKey: ['addresses'],
    queryFn: async () => (await addressApi.list()).data ?? [],
  });

  const createMutation = useMutation({
    mutationFn: () =>
      addressApi.create({
        addressDetail: addressDetail.trim(),
        ward: ward.trim(),
        city: city.trim(),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['addresses'] });
      setAddOpen(false);
      setAddressDetail('');
      setWard('');
      setCity('');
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
    if (!addressDetail.trim() || !ward.trim() || !city.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập đầy đủ số nhà/đường, phường/xã và tỉnh/thành phố.');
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
        <Text style={styles.topTitle}>Sổ địa chỉ</Text>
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
              <Ionicons name="location-outline" size={44} color={colors.mutedLight} />
              <Text style={styles.emptyText}>Chưa có địa chỉ nhận hàng nào.</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => setAddOpen(true)}>
                <Text style={styles.primaryBtnText}>Thêm địa chỉ mới</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.addrTitle}>
                  {[item.addressDetail, item.ward, item.city].filter(Boolean).join(', ')}
                </Text>
                {item.defaultAddress && (
                  <View style={styles.defaultBadge}>
                    <Text style={styles.defaultBadgeText}>Mặc định</Text>
                  </View>
                )}
              </View>
              <View style={styles.cardActions}>
                {!item.defaultAddress && (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => defaultMutation.mutate(item.id)}
                  >
                    <Text style={styles.actionText}>Đặt mặc định</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.deleteBtn}
                  onPress={() => removeMutation.mutate(item.id)}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  <Text style={styles.deleteText}>Xóa</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}

      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => setAddOpen(false)}>
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>Thêm địa chỉ nhận hàng</Text>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="Tỉnh / Thành phố (VD: Thành phố Hồ Chí Minh)"
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />
            <TextInput
              value={ward}
              onChangeText={setWard}
              placeholder="Phường / Xã (VD: Phường 4, Quận Gò Vấp)"
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />
            <TextInput
              value={addressDetail}
              onChangeText={setAddressDetail}
              placeholder="Số nhà, tên đường (VD: 12 Nguyễn Văn Bảo)"
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />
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
  emptyText: { fontSize: 14, color: colors.muted },
  primaryBtn: {
    marginTop: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700' },
  list: { padding: 14, gap: 10 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  addrTitle: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink, lineHeight: 20 },
  defaultBadge: {
    backgroundColor: colors.sageBg,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  defaultBadgeText: { fontSize: 10, fontWeight: '700', color: colors.sageText },
  cardActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  actionBtn: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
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
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  dialog: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 18,
    gap: 12,
  },
  dialogTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.ink,
  },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 9 },
  cancelText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  okBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  okText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
