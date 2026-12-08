import React, { useState } from 'react';
import {
  ActivityIndicator,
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
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);
  const [webOnlyNotice, setWebOnlyNotice] = useState<'SHOP' | 'ADMIN' | null>(null);

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const openEditProfile = async () => {
    setEditProfileOpen(true);
    setLoadingProfile(true);
    try {
      const res = await authApi.getProfile();
      const d = res.data;
      if (d) {
        setFullName(d.fullName || '');
        setPhone(d.phone || '');
        setBio(d.bio || '');
      }
    } catch {
      setFullName(user?.fullName ?? '');
      setPhone(user?.phone ?? '');
      setBio(user?.bio ?? '');
    } finally {
      setLoadingProfile(false);
    }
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
      await updateUser(
        res.data ?? {
          fullName: fullName.trim(),
          phone: phone.trim(),
          bio: bio.trim(),
        },
      );
      void queryClient.invalidateQueries({ queryKey: ['my-profile'] });
      setEditProfileOpen(false);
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
                        ? 'Cá nhân · Có cửa hàng'
                        : 'Thành viên TechMarket'}
                  </Text>
                </View>
                {user.phone ? <Text style={styles.phoneText}>{user.phone}</Text> : null}
              </View>
            </View>
            <TouchableOpacity
              style={styles.editIconBtn}
              onPress={() => void openEditProfile()}
              accessibilityLabel="Sửa hồ sơ"
            >
              <Ionicons name="create-outline" size={18} color={colors.ink} />
            </TouchableOpacity>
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

        {/* Chuyển chế độ Cửa hàng / Quản trị (thông báo dùng bản Web để tránh người dùng hiểu nhầm mất shop) */}
        {isAuthenticated && user?.role === 'SELLER' && (
          <View style={styles.shopCard}>
            <View style={styles.shopCardHeader}>
              <View style={styles.webModeIcon}>
                <Ionicons name="storefront-outline" size={18} color={colors.lavenderText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.shopCardTitle}>Chế độ Cửa hàng</Text>
                <Text style={styles.shopCardSub}>
                  Đang dùng chế độ Cá nhân · Gian hàng của bạn vẫn đang hoạt động
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.shopPrimaryBtn}
              activeOpacity={0.85}
              onPress={() => setWebOnlyNotice('SHOP')}
            >
              <Ionicons name="swap-horizontal" size={15} color="#fff" />
              <Text style={styles.shopPrimaryText}>Chuyển sang chế độ Cửa hàng</Text>
            </TouchableOpacity>
          </View>
        )}

        {isAuthenticated && user?.role === 'ADMIN' && (
          <View style={styles.adminCard}>
            <View style={styles.shopCardHeader}>
              <View style={styles.adminModeIcon}>
                <Ionicons name="shield-checkmark-outline" size={18} color={colors.cyan} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.adminCardTitle}>Quản trị hệ thống (Admin)</Text>
                <Text style={styles.adminCardSub}>
                  Ứng dụng di động hiển thị vai trò thành viên · Quản trị dùng bản Web
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.adminPrimaryBtn}
              activeOpacity={0.85}
              onPress={() => setWebOnlyNotice('ADMIN')}
            >
              <Ionicons name="desktop-outline" size={15} color="#fff" />
              <Text style={styles.shopPrimaryText}>Mở trang Quản trị</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Buying & Selling Menu — chỉ dành cho vai trò Người dùng cá nhân */}
        {isAuthenticated && (
          <View style={styles.menuCard}>
            <MenuRow
              icon="add-circle-outline"
              label="Đăng tin bán sản phẩm"
              onPress={() => navigation.navigate('CreateListing')}
            />
            <MenuRow
              icon="albums-outline"
              label="Tin đăng"
              onPress={() => navigation.navigate('MyListings')}
            />
            <MenuRow
              icon="cart-outline"
              label="Giỏ hàng"
              onPress={() => navigation.navigate('Cart')}
            />
            <MenuRow
              icon="receipt-outline"
              label="Đơn mua"
              onPress={() => navigation.navigate('Orders')}
            />
            <MenuRow
              icon="chatbubble-ellipses-outline"
              label="Tin nhắn"
              onPress={() => navigation.navigate('ChatList')}
            />
            <MenuRow
              icon="notifications-outline"
              label="Thông báo"
              onPress={() => navigation.navigate('Notifications')}
            />
            <MenuRow
              icon="heart-outline"
              label="Tin đăng yêu thích"
              onPress={() => navigation.navigate('Favorites')}
            />
            <MenuRow
              icon="git-compare-outline"
              label="So sánh sản phẩm"
              onPress={() => navigation.navigate('Compare')}
            />
            <MenuRow
              icon="storefront-outline"
              label="Khám phá Cửa hàng"
              onPress={() => navigation.navigate('Shops')}
              last
            />
          </View>
        )}

        {/* Profile & Security Menu */}
        {isAuthenticated && (
          <View style={styles.menuCard}>
            <MenuRow
              icon="person-outline"
              label="Chỉnh sửa hồ sơ cá nhân"
              onPress={() => void openEditProfile()}
            />
            <MenuRow
              icon="location-outline"
              label="Sổ địa chỉ nhận hàng"
              onPress={() => navigation.navigate('Addresses')}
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

      {/* Full Edit Profile Modal */}
      <Modal
        visible={editProfileOpen}
        animationType="slide"
        onRequestClose={() => setEditProfileOpen(false)}
      >
        <SafeAreaView style={styles.safe}>
          <View style={styles.modalTopBar}>
            <TouchableOpacity onPress={() => setEditProfileOpen(false)}>
              <Ionicons name="close" size={24} color={colors.ink} />
            </TouchableOpacity>
            <Text style={styles.modalTopTitle}>Chỉnh sửa hồ sơ cá nhân</Text>
            <TouchableOpacity
              disabled={savingProfile || loadingProfile}
              onPress={() => void handleSaveProfile()}
            >
              <Text style={styles.modalSaveLink}>
                {savingProfile ? 'Đang lưu...' : 'Lưu'}
              </Text>
            </TouchableOpacity>
          </View>

          {loadingProfile ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Họ và tên *</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Nguyễn Văn A"
                placeholderTextColor={colors.mutedLight}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Số điện thoại cá nhân</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholder="09xxxxxxxx"
                placeholderTextColor={colors.mutedLight}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Giới thiệu bản thân</Text>
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder="Mô tả ngắn về bạn..."
                placeholderTextColor={colors.mutedLight}
                multiline
                style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
              />

              <TouchableOpacity
                style={styles.addrShortcutBtn}
                onPress={() => {
                  setEditProfileOpen(false);
                  navigation.navigate('Addresses');
                }}
              >
                <Ionicons name="location-outline" size={16} color={colors.lavenderText} />
                <Text style={styles.addrShortcutText}>Quản lý Sổ địa chỉ nhận hàng</Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </SafeAreaView>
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

      {/* Modal thông báo tính năng Cửa hàng / Admin chỉ hỗ trợ trên bản Web */}
      <Modal
        visible={webOnlyNotice !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setWebOnlyNotice(null)}
      >
        <View style={styles.overlay}>
          <View style={styles.webNoticeDialog}>
            <View
              style={[
                styles.webNoticeHeroIcon,
                webOnlyNotice === 'ADMIN' && {
                  backgroundColor: colors.cyanBg,
                  borderColor: '#bae6fd',
                },
              ]}
            >
              <Ionicons
                name={webOnlyNotice === 'ADMIN' ? 'desktop-outline' : 'laptop-outline'}
                size={28}
                color={webOnlyNotice === 'ADMIN' ? colors.cyan : colors.lavenderText}
              />
            </View>

            <Text style={styles.webNoticeTitle}>
              {webOnlyNotice === 'ADMIN'
                ? 'Trang Quản trị chỉ hỗ trợ bản Web'
                : 'Chế độ Cửa hàng chỉ hỗ trợ bản Web'}
            </Text>

            <Text style={styles.webNoticeDesc}>
              {webOnlyNotice === 'ADMIN'
                ? 'Tài khoản Quản trị viên của bạn vẫn hoạt động bình thường. Các tính năng duyệt tin, duyệt cửa hàng, xử lý báo cáo và thống kê hệ thống hiện chỉ hỗ trợ trên phiên bản Web TechMarket.AI.'
                : 'Gian hàng của bạn vẫn đang hoạt động bình thường trên hệ thống. Để quản lý Kênh Cửa hàng (đăng sản phẩm gian hàng, xử lý đơn bán, báo cáo doanh thu), vui lòng truy cập phiên bản Web TechMarket.AI trên trình duyệt.'}
            </Text>

            <View style={styles.webNoticeTip}>
              <Ionicons name="globe-outline" size={15} color={colors.inkSoft} />
              <Text style={styles.webNoticeTipText}>
                Trên ứng dụng di động, bạn vẫn có thể mua sắm, chat, Build PC và đăng tin cá nhân bình thường.
              </Text>
            </View>

            <View style={styles.webNoticeActions}>
              {webOnlyNotice === 'SHOP' && user?.id ? (
                <TouchableOpacity
                  style={styles.webNoticeSecondaryBtn}
                  onPress={() => {
                    setWebOnlyNotice(null);
                    navigation.navigate('ShopDetail', { shopId: user.id });
                  }}
                >
                  <Ionicons name="storefront-outline" size={15} color={colors.lavenderText} />
                  <Text style={styles.webNoticeSecondaryText}>Xem gian hàng công khai</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                style={styles.webNoticePrimaryBtn}
                onPress={() => setWebOnlyNotice(null)}
              >
                <Text style={styles.webNoticePrimaryText}>Đã hiểu</Text>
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
  scroll: { padding: 14, gap: 12, paddingBottom: 92 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 15,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 20, fontWeight: '800', color: '#fff' },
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
  editIconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shopCard: {
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    padding: 14,
    gap: 10,
  },
  adminCard: {
    backgroundColor: colors.cyanBg,
    borderWidth: 1,
    borderColor: '#bae6fd',
    borderRadius: radius.md,
    padding: 14,
    gap: 10,
  },
  webModeIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminModeIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shopCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  shopCardTitle: { fontSize: 14, fontWeight: '800', color: colors.lavenderText },
  shopCardSub: { fontSize: 11, color: colors.lavenderText, opacity: 0.85, marginTop: 2, lineHeight: 15 },
  adminCardTitle: { fontSize: 14, fontWeight: '800', color: '#075985' },
  adminCardSub: { fontSize: 11, color: '#0369a1', opacity: 0.9, marginTop: 2, lineHeight: 15 },
  shopCardBtns: { flexDirection: 'row', gap: 8 },
  shopPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  adminPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0369a1',
    borderRadius: radius.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  shopPrimaryText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  webNoticeDialog: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: 20,
    gap: 12,
    alignItems: 'center',
  },
  webNoticeHeroIcon: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webNoticeTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
  },
  webNoticeDesc: {
    fontSize: 13.5,
    color: colors.inkSoft,
    textAlign: 'center',
    lineHeight: 20,
  },
  webNoticeTip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 11,
    width: '100%',
  },
  webNoticeTipText: {
    flex: 1,
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
  },
  webNoticeActions: {
    width: '100%',
    gap: 8,
    marginTop: 2,
  },
  webNoticeSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    paddingVertical: 11,
  },
  webNoticeSecondaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.lavenderText,
  },
  webNoticePrimaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  webNoticePrimaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
  shopOutlineBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
  },
  shopOutlineText: { color: colors.lavenderText, fontSize: 12, fontWeight: '700' },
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
    paddingVertical: 13,
  },
  menuBorder: { borderBottomWidth: 1, borderColor: colors.surfaceMuted },
  menuLabel: { fontSize: 14, fontWeight: '600', color: colors.ink },
  menuSub: { fontSize: 11, color: colors.muted, marginTop: 2 },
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
  modalTopTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  modalSaveLink: { fontSize: 15, fontWeight: '800', color: colors.primary },
  modalBody: { padding: 16, gap: 10, paddingBottom: 36 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: colors.inkSoft, marginTop: 4 },
  genderRow: { flexDirection: 'row', gap: 8 },
  genderBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingVertical: 9,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  genderBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  genderText: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
  cccdToggle: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
  },
  cccdToggleText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  cccdBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 8,
  },
  addrShortcutBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    paddingVertical: 12,
  },
  addrShortcutText: { fontSize: 13, fontWeight: '700', color: colors.lavenderText },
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
    backgroundColor: colors.surface,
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
