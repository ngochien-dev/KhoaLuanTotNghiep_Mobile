import React, { useState } from 'react';
import {
  Alert,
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
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../services/api';
import { getApiBaseUrl } from '../services/apiConfig';
import { useAuthStore } from '../stores/authStore';
import ServerUrlModal from '../components/ServerUrlModal';
import type { MainTabParamList, RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage } from '../utils/format';

type AccountNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'AccountTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

export default function AccountScreen() {
  const navigation = useNavigation<AccountNav>();
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const logout = useAuthStore((s) => s.logout);

  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const openEditProfile = () => {
    setFullName(user?.fullName ?? '');
    setPhone(user?.phone ?? '');
    setBio(user?.bio ?? '');
    setEditProfileOpen(true);
  };

  const handleSaveProfile = async () => {
    if (!fullName.trim()) {
      Alert.alert('Thiếu thông tin', 'Họ tên không được để trống.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await authApi.updateProfile({
        fullName: fullName.trim(),
        phone: phone.trim(),
        bio: bio.trim(),
      });
      await updateUser(res.data ?? { fullName: fullName.trim(), phone: phone.trim(), bio: bio.trim() });
      void queryClient.invalidateQueries({ queryKey: ['my-profile'] });
      setEditProfileOpen(false);
      Alert.alert('Thành công', 'Đã cập nhật hồ sơ cá nhân.');
    } catch (err) {
      Alert.alert('Lỗi', extractErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (!oldPassword || newPassword.length < 6) {
      Alert.alert('Thiếu thông tin', 'Nhập mật khẩu hiện tại và mật khẩu mới (tối thiểu 6 ký tự).');
      return;
    }
    setSavingPw(true);
    try {
      await authApi.changePassword(oldPassword, newPassword);
      setOldPassword('');
      setNewPassword('');
      setChangePwOpen(false);
      Alert.alert('Thành công', 'Đã đổi mật khẩu.');
    } catch (err) {
      Alert.alert('Lỗi', extractErrorMessage(err));
    } finally {
      setSavingPw(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Đăng xuất', 'Bạn có chắc chắn muốn đăng xuất?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: async () => {
          await logout();
          queryClient.clear();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Tài khoản</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Profile Card */}
        {isAuthenticated && user ? (
          <View style={styles.profileCard}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {(user.fullName || user.email || 'U').charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.userName}>{user.fullName}</Text>
              <Text style={styles.userEmail}>{user.email}</Text>
              <View style={styles.roleRow}>
                <View style={styles.roleBadge}>
                  <Text style={styles.roleBadgeText}>
                    {user.role === 'ADMIN'
                      ? 'Quản trị viên'
                      : user.role === 'SELLER'
                        ? 'Tài khoản có Cửa hàng'
                        : 'Thành viên cá nhân'}
                  </Text>
                </View>
                {user.phone ? <Text style={styles.phoneText}>{user.phone}</Text> : null}
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.guestCard}>
            <Text style={styles.guestTitle}>Chào mừng đến với TechMarket.AI</Text>
            <Text style={styles.guestSub}>
              Đăng nhập để đồng bộ Giỏ hàng, Đơn mua, Trợ lý AI và Cấu hình PC đã lưu.
            </Text>
            <View style={styles.guestBtns}>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => navigation.navigate('Auth', { initialMode: 'login' })}
              >
                <Text style={styles.primaryBtnText}>Đăng nhập</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => navigation.navigate('Auth', { initialMode: 'register' })}
              >
                <Text style={styles.secondaryBtnText}>Đăng ký</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Menu List */}
        {isAuthenticated && (
          <View style={styles.menuCard}>
            <MenuRow
              icon="cart-outline"
              label="Giỏ hàng của tôi"
              onPress={() => navigation.navigate('Cart')}
            />
            <MenuRow
              icon="receipt-outline"
              label="Đơn mua của tôi"
              onPress={() => navigation.navigate('Orders')}
            />
            <MenuRow
              icon="heart-outline"
              label="Tin đăng yêu thích"
              onPress={() => navigation.navigate('Favorites')}
            />
            <MenuRow
              icon="location-outline"
              label="Sổ địa chỉ nhận hàng"
              onPress={() => navigation.navigate('Addresses')}
            />
            <MenuRow
              icon="person-outline"
              label="Chỉnh sửa hồ sơ cá nhân"
              onPress={openEditProfile}
            />
            <MenuRow
              icon="key-outline"
              label="Đổi mật khẩu"
              onPress={() => setChangePwOpen(true)}
              last
            />
          </View>
        )}

        {/* App Settings */}
        <View style={styles.menuCard}>
          <MenuRow
            icon="server-outline"
            label="Cấu hình địa chỉ Backend API"
            subtitle={getApiBaseUrl()}
            onPress={() => setServerModalOpen(true)}
            last={!isAuthenticated}
          />
          {isAuthenticated && (
            <MenuRow
              icon="log-out-outline"
              label="Đăng xuất"
              danger
              onPress={handleLogout}
              last
            />
          )}
        </View>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal
        visible={editProfileOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditProfileOpen(false)}
      >
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>Chỉnh sửa hồ sơ</Text>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="Họ và tên"
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />
            <TextInput
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="Số điện thoại"
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />
            <TextInput
              value={bio}
              onChangeText={setBio}
              placeholder="Giới thiệu ngắn"
              placeholderTextColor={colors.mutedLight}
              multiline
              style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
            />
            <View style={styles.dialogActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditProfileOpen(false)}>
                <Text style={styles.cancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.okBtn}
                disabled={savingProfile}
                onPress={() => void handleSaveProfile()}
              >
                <Text style={styles.okText}>{savingProfile ? 'Đang lưu...' : 'Lưu thay đổi'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        visible={changePwOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setChangePwOpen(false)}
      >
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>Đổi mật khẩu</Text>
            <TextInput
              value={oldPassword}
              onChangeText={setOldPassword}
              secureTextEntry
              placeholder="Mật khẩu hiện tại"
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />
            <TextInput
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
              placeholder="Mật khẩu mới (tối thiểu 6 ký tự)"
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />
            <View style={styles.dialogActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setChangePwOpen(false)}>
                <Text style={styles.cancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.okBtn}
                disabled={savingPw}
                onPress={() => void handleChangePassword()}
              >
                <Text style={styles.okText}>{savingPw ? 'Đang lưu...' : 'Cập nhật'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <ServerUrlModal visible={serverModalOpen} onClose={() => setServerModalOpen(false)} />
    </SafeAreaView>
  );
}

function MenuRow({
  icon,
  label,
  subtitle,
  danger,
  last,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  subtitle?: string;
  danger?: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.menuRow, !last && styles.menuBorder]}
      activeOpacity={0.75}
      onPress={onPress}
    >
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.inkSoft} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.menuLabel, danger && { color: colors.danger }]}>{label}</Text>
        {subtitle ? (
          <Text style={styles.menuSub} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.mutedLight} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  scroll: { padding: 14, gap: 14 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 22, fontWeight: '800', color: '#fff' },
  userName: { fontSize: 16, fontWeight: '800', color: colors.ink },
  userEmail: { fontSize: 12, color: colors.muted, marginTop: 2 },
  roleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  roleBadge: {
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.full,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  roleBadgeText: { fontSize: 11, fontWeight: '700', color: colors.lavenderText },
  phoneText: { fontSize: 12, color: colors.inkSoft, fontWeight: '600' },
  guestCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 8,
  },
  guestTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  guestSub: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  guestBtns: { flexDirection: 'row', gap: 10, marginTop: 6 },
  primaryBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingVertical: 11,
    alignItems: 'center',
  },
  secondaryBtnText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  menuCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  menuBorder: { borderBottomWidth: 1, borderColor: colors.surfaceMuted },
  menuLabel: { fontSize: 14, fontWeight: '600', color: colors.ink },
  menuSub: { fontSize: 11, color: colors.muted, marginTop: 2 },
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
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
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
