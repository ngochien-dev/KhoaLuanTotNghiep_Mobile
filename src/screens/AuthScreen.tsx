import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../services/api';
import { getApiBaseUrl } from '../services/apiConfig';
import { useAuthStore } from '../stores/authStore';
import ServerUrlModal from '../components/ServerUrlModal';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage } from '../utils/format';

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

export default function AuthScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Auth'>>();
  const setAuth = useAuthStore((s) => s.setAuth);
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<AuthMode>(route.params?.initialMode ?? 'login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverModalVisible, setServerModalVisible] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Vui lòng nhập email.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        if (!password) {
          setError('Vui lòng nhập mật khẩu.');
          return;
        }
        const res = await authApi.login(cleanEmail, password);
        if (!res.success || !res.data?.accessToken) {
          throw new Error(res.message || 'Đăng nhập thất bại.');
        }
        await setAuth(res.data.user, res.data.accessToken, res.data.refreshToken);
        queryClient.invalidateQueries();
        if (navigation.canGoBack()) {
          navigation.goBack();
        } else {
          navigation.replace('MainTabs', { screen: 'HomeTab' });
        }
        return;
      }

      if (mode === 'register') {
        if (!fullName.trim()) {
          setError('Vui lòng nhập họ và tên.');
          return;
        }
        if (password.length < 6) {
          setError('Mật khẩu cần tối thiểu 6 ký tự.');
          return;
        }
        await authApi.register(fullName.trim(), cleanEmail, password);
        Alert.alert('Đăng ký thành công', 'Vui lòng nhập mã OTP đã gửi về email để xác thực tài khoản.');
        setMode('verify');
        return;
      }

      if (mode === 'verify') {
        if (!otpCode.trim()) {
          setError('Vui lòng nhập mã OTP.');
          return;
        }
        const res = await authApi.verifyEmail(cleanEmail, otpCode.trim());
        if (res.data?.accessToken) {
          await setAuth(res.data.user, res.data.accessToken, res.data.refreshToken);
          queryClient.invalidateQueries();
          navigation.replace('MainTabs', { screen: 'HomeTab' });
        } else {
          Alert.alert('Xác thực thành công', 'Bạn có thể đăng nhập ngay bây giờ.');
          setMode('login');
        }
        return;
      }

      if (mode === 'forgot') {
        await authApi.forgotPassword(cleanEmail);
        Alert.alert('Đã gửi OTP', 'Kiểm tra email để lấy mã đặt lại mật khẩu.');
        setMode('reset');
        return;
      }

      if (mode === 'reset') {
        if (!otpCode.trim() || password.length < 6) {
          setError('Nhập mã OTP và mật khẩu mới (tối thiểu 6 ký tự).');
          return;
        }
        await authApi.resetPassword(cleanEmail, otpCode.trim(), password);
        Alert.alert('Đặt lại mật khẩu thành công', 'Hãy đăng nhập bằng mật khẩu mới.');
        setPassword('');
        setOtpCode('');
        setMode('login');
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const titles: Record<AuthMode, { title: string; subtitle: string; cta: string }> = {
    login: {
      title: 'Đăng nhập TechMarket.AI',
      subtitle: 'Mua bán linh kiện PC & nhận tư vấn cấu hình từ trợ lý AI.',
      cta: 'Đăng nhập',
    },
    register: {
      title: 'Tạo tài khoản mới',
      subtitle: 'Đồng bộ giỏ hàng, cấu hình PC và lịch sử tư vấn AI.',
      cta: 'Đăng ký',
    },
    verify: {
      title: 'Xác thực Email',
      subtitle: 'Nhập mã OTP vừa được gửi đến hộp thư của bạn.',
      cta: 'Xác thực',
    },
    forgot: {
      title: 'Quên mật khẩu',
      subtitle: 'Nhập email đăng ký để nhận mã OTP đặt lại mật khẩu.',
      cta: 'Gửi mã OTP',
    },
    reset: {
      title: 'Đặt lại mật khẩu',
      subtitle: 'Nhập mã OTP và mật khẩu mới cho tài khoản.',
      cta: 'Đổi mật khẩu',
    },
  };

  const currentMeta = titles[mode];

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            {navigation.canGoBack() ? (
              <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()}>
                <Ionicons name="arrow-back" size={20} color={colors.ink} />
              </TouchableOpacity>
            ) : (
              <View style={{ width: 38 }} />
            )}
            <TouchableOpacity
              style={styles.serverPill}
              onPress={() => setServerModalVisible(true)}
            >
              <Ionicons name="server-outline" size={14} color={colors.lavenderText} />
              <Text style={styles.serverPillText}>Máy chủ API</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.brandBlock}>
            <View style={styles.logoBox}>
              <Ionicons name="hardware-chip" size={28} color="#fff" />
            </View>
            <Text style={styles.brandName}>TechMarket.AI</Text>
            <Text style={styles.heading}>{currentMeta.title}</Text>
            <Text style={styles.subheading}>{currentMeta.subtitle}</Text>
          </View>

          {error && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={styles.form}>
            {mode === 'register' && (
              <View style={styles.field}>
                <Text style={styles.label}>Họ và tên</Text>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Nguyễn Văn A"
                  placeholderTextColor={colors.mutedLight}
                  style={styles.input}
                />
              </View>
            )}

            <View style={styles.field}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="email@example.com"
                placeholderTextColor={colors.mutedLight}
                style={styles.input}
              />
            </View>

            {(mode === 'verify' || mode === 'reset') && (
              <View style={styles.field}>
                <Text style={styles.label}>Mã OTP</Text>
                <TextInput
                  value={otpCode}
                  onChangeText={setOtpCode}
                  keyboardType="number-pad"
                  placeholder="Nhập mã 6 chữ số"
                  placeholderTextColor={colors.mutedLight}
                  style={styles.input}
                />
              </View>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'reset') && (
              <View style={styles.field}>
                <Text style={styles.label}>
                  {mode === 'reset' ? 'Mật khẩu mới' : 'Mật khẩu'}
                </Text>
                <View style={styles.passwordWrap}>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    placeholder="••••••••"
                    placeholderTextColor={colors.mutedLight}
                    style={styles.passwordInput}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={8}
                    style={{ paddingHorizontal: 10 }}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={colors.muted}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {mode === 'login' && (
              <TouchableOpacity
                style={styles.forgotLink}
                onPress={() => {
                  setError(null);
                  setMode('forgot');
                }}
              >
                <Text style={styles.forgotText}>Quên mật khẩu?</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.primaryBtn, submitting && styles.disabledBtn]}
              onPress={handleSubmit}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>{currentMeta.cta}</Text>
              )}
            </TouchableOpacity>

            <View style={styles.switchRow}>
              {mode === 'login' ? (
                <>
                  <Text style={styles.switchLabel}>Chưa có tài khoản? </Text>
                  <TouchableOpacity onPress={() => { setError(null); setMode('register'); }}>
                    <Text style={styles.switchLink}>Đăng ký ngay</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={styles.switchLabel}>Đã có tài khoản? </Text>
                  <TouchableOpacity onPress={() => { setError(null); setMode('login'); }}>
                    <Text style={styles.switchLink}>Quay lại đăng nhập</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>

          <Text style={styles.apiFoot}>API: {getApiBaseUrl()}</Text>
        </ScrollView>
      </KeyboardAvoidingView>

      <ServerUrlModal
        visible={serverModalVisible}
        onClose={() => setServerModalVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: 20, flexGrow: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serverPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.lavenderBg,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
  },
  serverPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.lavenderText,
  },
  brandBlock: {
    alignItems: 'center',
    marginVertical: 18,
  },
  logoBox: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  brandName: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: 0.3,
  },
  heading: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.ink,
    marginTop: 8,
    textAlign: 'center',
  },
  subheading: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 19,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: colors.danger,
  },
  form: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 14,
  },
  field: { gap: 6 },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.inkSoft,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.ink,
  },
  forgotLink: {
    alignSelf: 'flex-end',
  },
  forgotText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.lavenderText,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  disabledBtn: { opacity: 0.6 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 4,
  },
  switchLabel: { fontSize: 13, color: colors.muted },
  switchLink: { fontSize: 13, fontWeight: '700', color: colors.ink },
  apiFoot: {
    marginTop: 20,
    textAlign: 'center',
    fontSize: 11,
    color: colors.mutedLight,
  },
});
