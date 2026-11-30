import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import {
  DEFAULT_API_BASE_URL,
  getApiBaseUrl,
  normalizeApiUrl,
  resetApiBaseUrl,
  saveApiBaseUrl,
} from '../services/apiConfig';
import { colors, radius } from '../theme';

interface ServerUrlModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function ServerUrlModal({ visible, onClose }: ServerUrlModalProps) {
  const queryClient = useQueryClient();
  const [urlInput, setUrlInput] = useState(getApiBaseUrl());
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (visible) {
      setUrlInput(getApiBaseUrl());
      setTestResult(null);
    }
  }, [visible]);

  const handleTest = async () => {
    const candidate = normalizeApiUrl(urlInput);
    setTesting(true);
    setTestResult(null);
    try {
      const res = await axios.get(`${candidate}/categories`, { timeout: 6000 });
      const count = Array.isArray(res.data?.data) ? res.data.data.length : 0;
      setTestResult({
        ok: true,
        text: `Kết nối thành công tới ${candidate} (${count} danh mục)!`,
      });
    } catch {
      setTestResult({
        ok: false,
        text: `Không kết nối được ${candidate}. Kiểm tra Spring Boot đang chạy cổng 8080 và tường lửa Windows cho phép cổng 8080.`,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveApiBaseUrl(urlInput);
      queryClient.clear();
      Alert.alert('Đã lưu máy chủ API', `Địa chỉ hiện tại:\n${saved}`);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const fallback = await resetApiBaseUrl();
    setUrlInput(fallback);
    queryClient.clear();
    Alert.alert('Đã khôi phục mặc định', fallback);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="server-outline" size={20} color={colors.ink} />
              <Text style={styles.title}>Cấu hình địa chỉ Backend API</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </TouchableOpacity>
          </View>

          <Text style={styles.desc}>
            Nhập IP máy tính chạy Spring Boot (cùng Wi-Fi) hoặc link Cloudflare Tunnel / ngrok để
            kết nối ngay mà không cần build lại APK.
          </Text>

          <Text style={styles.label}>URL API Backend</Text>
          <TextInput
            value={urlInput}
            onChangeText={setUrlInput}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="http://192.168.1.10:8080/api"
            placeholderTextColor={colors.mutedLight}
            style={styles.input}
          />

          <Text style={styles.hint}>
            • Tự nhận theo Wi-Fi Expo: {DEFAULT_API_BASE_URL}{'\n'}
            • Điện thoại cùng Wi-Fi: http://192.168.1.162:8080/api{'\n'}
            • Máy ảo Android Emulator: http://10.0.2.2:8080/api
          </Text>

          {testResult && (
            <View
              style={[
                styles.testBox,
                testResult.ok ? styles.testBoxOk : styles.testBoxErr,
              ]}
            >
              <Text
                style={[
                  styles.testText,
                  { color: testResult.ok ? colors.success : colors.danger },
                ]}
              >
                {testResult.text}
              </Text>
            </View>
          )}

          <View style={styles.actions}>
            <TouchableOpacity style={styles.secondaryBtn} onPress={handleReset}>
              <Text style={styles.secondaryBtnText}>Mặc định</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => void handleTest()}
              disabled={testing}
            >
              {testing ? (
                <ActivityIndicator size="small" color={colors.ink} />
              ) : (
                <Text style={styles.secondaryBtnText}>Kiểm tra</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtn, saving && styles.disabledBtn]}
              onPress={handleSave}
              disabled={saving}
            >
              <Text style={styles.primaryBtnText}>{saving ? 'Đang lưu...' : 'Lưu'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink,
  },
  desc: {
    fontSize: 13,
    color: colors.muted,
    lineHeight: 19,
    marginBottom: 14,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.inkSoft,
    marginBottom: 6,
  },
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
  hint: {
    marginTop: 10,
    fontSize: 11,
    color: colors.muted,
    lineHeight: 17,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 18,
  },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.inkSoft,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#fff',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  testBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  testBoxOk: {
    backgroundColor: colors.successBg,
    borderColor: colors.successBorder,
  },
  testBoxErr: {
    backgroundColor: colors.dangerBg,
    borderColor: colors.dangerBorder,
  },
  testText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
});
