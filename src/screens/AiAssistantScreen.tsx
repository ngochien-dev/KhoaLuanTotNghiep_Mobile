import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { aiApi, cartApi, type BuildCard } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { usePcBuilderStore } from '../stores/pcBuilderStore';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatPrice, resolvePcBuilderSlot } from '../utils/format';

type AiNav = NativeStackNavigationProp<RootStackParamList>;

interface LocalMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  build?: BuildCard | null;
  quickReplies?: string[];
}

const STARTER_PROMPTS = [
  'Build PC chơi game AAA tầm 20 triệu',
  'Gợi ý PC học tập văn phòng dưới 12 triệu',
  'Build PC dựng video & thiết kế đồ họa 25 triệu',
  'Tư vấn chọn VGA chơi game eSports dưới 8 triệu',
];

export default function AiAssistantScreen() {
  const navigation = useNavigation<AiNav>();
  const route = useRoute<RouteProp<RootStackParamList, 'AiAssistant'>>();
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const importFromAiItems = usePcBuilderStore((s) => s.importFromAiItems);

  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [addingBuildToCart, setAddingBuildToCart] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const listRef = useRef<FlatList<LocalMessage> | null>(null);
  const lastHandledPromptRef = useRef<string | null>(null);

  const historyQuery = useQuery({
    queryKey: ['ai-conversations'],
    enabled: isAuthenticated && historyOpen,
    queryFn: async () => (await aiApi.history()).data ?? [],
  });

  const sendMessage = async (text: string, viewedListingId?: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    if (!isAuthenticated) {
      Alert.alert(
        'Cần đăng nhập',
        'Vui lòng đăng nhập để trò chuyện với Trợ lý AI và lưu lịch sử tư vấn.',
        [
          { text: 'Hủy', style: 'cancel' },
          { text: 'Đăng nhập', onPress: () => navigation.navigate('Auth', { initialMode: 'login' }) },
        ],
      );
      return;
    }

    const userMsg: LocalMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await aiApi.chat(trimmed, conversationId, viewedListingId);
      const data = res.data;
      setConversationId(data.conversationId);
      const assistantMsg: LocalMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        build: data.build ?? null,
        quickReplies: data.quickReplies ?? [],
      };
      setMessages((prev) => [...prev, assistantMsg]);
      void queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Xin lỗi, mình gặp sự cố khi kết nối: ${extractErrorMessage(err)}`,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    const prompt = route.params?.initialPrompt;
    if (prompt && prompt !== lastHandledPromptRef.current) {
      lastHandledPromptRef.current = prompt;
      void sendMessage(prompt, route.params?.viewedListingId);
    }
  }, [route.params?.initialPrompt, route.params?.viewedListingId]);

  const loadConversation = async (id: string) => {
    try {
      const res = await aiApi.conversation(id);
      const detail = res.data;
      setConversationId(detail.id);
      setMessages(
        (detail.messages ?? []).map((m, idx) => ({
          id: `${detail.id}-${idx}`,
          role: m.role === 'user' ? 'user' : 'assistant',
          content: m.content,
          build: m.build ?? null,
          quickReplies: m.quickReplies ?? [],
        })),
      );
      setHistoryOpen(false);
    } catch (err) {
      Alert.alert('Lỗi', extractErrorMessage(err));
    }
  };

  const handleStartNewChat = () => {
    setConversationId(undefined);
    setMessages([]);
    setHistoryOpen(false);
  };

  const handleAddBuildToCart = async (build: BuildCard) => {
    if (!isAuthenticated) {
      navigation.navigate('Auth', { initialMode: 'login' });
      return;
    }
    setAddingBuildToCart(true);
    try {
      const res = await cartApi.addItemsBatch(
        build.items.map((i) => ({ listingId: i.listing.id, quantity: 1 })),
      );
      const data = res.data;
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] });
      const ok = (data?.addedCount ?? 0) + (data?.updatedCount ?? 0);
      if (ok > 0) {
        Alert.alert(
          'Đã thêm vào giỏ hàng',
          data?.skippedCount
            ? `Đã thêm ${ok} linh kiện (bỏ qua ${data.skippedCount} món không khả dụng).`
            : `Đã thêm trọn bộ ${ok} linh kiện vào giỏ hàng!`,
          [
            { text: 'Ở lại', style: 'cancel' },
            { text: 'Mở Giỏ hàng', onPress: () => navigation.navigate('Cart') },
          ],
        );
      } else {
        Alert.alert('Thông báo', data?.skippedReasons?.[0] || 'Không thể thêm các sản phẩm này.');
      }
    } catch (err) {
      Alert.alert('Lỗi', extractErrorMessage(err));
    } finally {
      setAddingBuildToCart(false);
    }
  };

  const handleCustomizeInBuilder = async (build: BuildCard) => {
    const imported = await importFromAiItems(build.items, build.budget);
    if (imported > 0) {
      navigation.navigate('MainTabs', { screen: 'PcBuilderTab' });
    } else {
      Alert.alert('Thông báo', 'Các sản phẩm gợi ý không thuộc khe linh kiện PC Builder.');
    }
  };

  const renderBuildCard = (build: BuildCard) => {
    const total = build.total;
    const overBudget = total !== null && build.budget > 0 && total > build.budget;
    const pct = total !== null && build.budget > 0 ? Math.min(100, (total / build.budget) * 100) : 0;
    const hasPcParts =
      total !== null && build.items.some((item) => resolvePcBuilderSlot(item.category) !== null);

    return (
      <View style={styles.buildCard}>
        <View style={styles.buildHeader}>
          <Text style={styles.buildTitle}>
            {total === null ? 'Gợi ý sản phẩm' : 'Cấu hình PC đề xuất'}
          </Text>
          {build.platform ? <Text style={styles.buildPlatform}>{build.platform}</Text> : null}
        </View>

        {build.items.map((item) => (
          <TouchableOpacity
            key={item.listing.id}
            style={styles.buildRow}
            onPress={() => navigation.navigate('ListingDetail', { listingId: item.listing.id })}
          >
            {item.listing.primaryImageUrl ? (
              <Image source={{ uri: item.listing.primaryImageUrl }} style={styles.buildThumb} />
            ) : (
              <View style={[styles.buildThumb, styles.thumbPlaceholder]}>
                <Ionicons name="hardware-chip-outline" size={16} color={colors.mutedLight} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <View style={styles.buildRowTop}>
                <Text style={styles.buildCat}>{item.categoryLabel}</Text>
                <Text style={styles.buildItemPrice}>{formatPrice(item.listing.price)}</Text>
              </View>
              <Text style={styles.buildItemTitle} numberOfLines={2}>
                {item.listing.title}
              </Text>
              {item.reason ? (
                <Text style={styles.buildReason} numberOfLines={2}>
                  {item.reason}
                </Text>
              ) : null}
            </View>
          </TouchableOpacity>
        ))}

        {total !== null && (
          <View style={styles.buildTotalBox}>
            <View style={styles.buildTotalRow}>
              <Text style={styles.buildCountText}>Tổng {build.items.length} linh kiện</Text>
              <Text style={[styles.buildTotalPrice, overBudget && { color: colors.danger }]}>
                {formatPrice(total)}
                {build.budget > 0 ? ` / ${formatPrice(build.budget)}` : ''}
              </Text>
            </View>
            {build.budget > 0 && (
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${pct}%`,
                      backgroundColor: overBudget ? colors.danger : colors.primary,
                    },
                  ]}
                />
              </View>
            )}
          </View>
        )}

        {build.warnings?.length > 0 && (
          <View style={styles.warningBox}>
            <Text style={styles.warningTitle}>Lưu ý từ AI:</Text>
            {build.warnings.map((w, i) => (
              <Text key={`${w}-${i}`} style={styles.warningItem}>
                • {w}
              </Text>
            ))}
          </View>
        )}

        {build.items.length > 0 && (
          <View style={styles.buildActions}>
            <TouchableOpacity
              style={styles.buildPrimaryBtn}
              disabled={addingBuildToCart}
              onPress={() => void handleAddBuildToCart(build)}
            >
              <Ionicons name="cart-outline" size={15} color="#fff" />
              <Text style={styles.buildPrimaryBtnText}>
                {total !== null ? 'Thêm cả bộ vào giỏ hàng' : 'Thêm tất cả vào giỏ'}
              </Text>
            </TouchableOpacity>
            {hasPcParts && (
              <TouchableOpacity
                style={styles.buildSecondaryBtn}
                onPress={() => void handleCustomizeInBuilder(build)}
              >
                <Ionicons name="construct-outline" size={15} color={colors.ink} />
                <Text style={styles.buildSecondaryBtnText}>Tùy chỉnh trong Tự Build PC</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.aiBadgeIcon}>
            <Ionicons name="sparkles" size={18} color={colors.lavenderText} />
          </View>
          <View>
            <Text style={styles.headerTitle}>Trợ lý AI TechMarket</Text>
            <Text style={styles.headerSub}>Gợi ý sản phẩm theo nhu cầu & ngân sách</Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity style={styles.headerBtn} onPress={handleStartNewChat}>
            <Ionicons name="add" size={20} color={colors.ink} />
          </TouchableOpacity>
          {isAuthenticated && (
            <TouchableOpacity style={styles.headerBtn} onPress={() => setHistoryOpen(true)}>
              <Ionicons name="time-outline" size={19} color={colors.ink} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.headerBtn}
            accessibilityLabel="Đóng Trợ lý AI"
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="close" size={20} color={colors.ink} />
          </TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={80}
      >
        <FlatList<LocalMessage>
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.chatList}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <View style={styles.welcomeBox}>
              <View style={styles.welcomeIcon}>
                <Ionicons name="sparkles" size={28} color={colors.lavenderText} />
              </View>
              <Text style={styles.welcomeTitle}>Bạn đang cần tìm cấu hình hay linh kiện gì?</Text>
              <Text style={styles.welcomeSub}>
                Chỉ cần nhập nhu cầu (chơi game, lập trình, dựng phim...) và ngân sách, AI sẽ chọn
                hàng thật đang bán trên TechMarket và kiểm tra tương thích cho bạn.
              </Text>
              <View style={styles.startersWrap}>
                {STARTER_PROMPTS.map((prompt) => (
                  <TouchableOpacity
                    key={prompt}
                    style={styles.starterChip}
                    onPress={() => void sendMessage(prompt)}
                  >
                    <Ionicons name="chatbubble-ellipses-outline" size={14} color={colors.lavenderText} />
                    <Text style={styles.starterText}>{prompt}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          }
          renderItem={({ item }) => {
            const isUser = item.role === 'user';
            return (
              <View style={[styles.msgBlock, isUser ? styles.msgRight : styles.msgLeft]}>
                <View style={[styles.bubble, isUser ? styles.userBubble : styles.aiBubble]}>
                  <Text style={[styles.bubbleText, isUser && { color: '#fff' }]}>
                    {item.content}
                  </Text>
                </View>

                {item.build && renderBuildCard(item.build)}

                {item.quickReplies && item.quickReplies.length > 0 && (
                  <View style={styles.quickReplies}>
                    {item.quickReplies.map((qr) => (
                      <TouchableOpacity
                        key={qr}
                        style={styles.quickReplyChip}
                        onPress={() => void sendMessage(qr)}
                      >
                        <Text style={styles.quickReplyText}>{qr}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            );
          }}
          ListFooterComponent={
            sending ? (
              <View style={styles.typingRow}>
                <ActivityIndicator size="small" color={colors.lavenderText} />
                <Text style={styles.typingText}>Trợ lý AI đang phân tích kho hàng...</Text>
              </View>
            ) : undefined
          }
        />

        {/* Composer */}
        <View style={styles.composer}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="VD: Build PC gaming 18 triệu có RTX 4060..."
            placeholderTextColor={colors.mutedLight}
            multiline
            style={styles.composerInput}
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!input.trim() || sending) && { opacity: 0.45 }]}
            disabled={!input.trim() || sending}
            onPress={() => void sendMessage(input)}
          >
            <Ionicons name="send" size={17} color="#fff" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* History Modal */}
      <Modal
        visible={historyOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setHistoryOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Lịch sử tư vấn AI</Text>
              <TouchableOpacity onPress={() => setHistoryOpen(false)}>
                <Ionicons name="close" size={22} color={colors.muted} />
              </TouchableOpacity>
            </View>
            {historyQuery.isPending ? (
              <ActivityIndicator style={{ marginVertical: 24 }} color={colors.primary} />
            ) : (historyQuery.data ?? []).length === 0 ? (
              <Text style={styles.emptyHistory}>Chưa có phiên tư vấn nào.</Text>
            ) : (
              <FlatList
                data={historyQuery.data ?? []}
                keyExtractor={(c) => c.id}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.historyRow}
                    onPress={() => void loadConversation(item.id)}
                  >
                    <Ionicons name="chatbox-outline" size={16} color={colors.lavenderText} />
                    <Text style={styles.historyTitle} numberOfLines={1}>
                      {item.title || 'Phiên tư vấn AI'}
                    </Text>
                  </TouchableOpacity>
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
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  aiBadgeIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.lavenderBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  headerSub: { fontSize: 11, color: colors.muted },
  headerRight: { flexDirection: 'row', gap: 8 },
  headerBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatList: { padding: 14, gap: 12, flexGrow: 1 },
  welcomeBox: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 8,
  },
  welcomeIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.lavenderBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  welcomeTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
  },
  welcomeSub: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 6,
    marginBottom: 18,
  },
  startersWrap: { width: '100%', gap: 8 },
  starterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  starterText: { fontSize: 13, fontWeight: '600', color: colors.ink, flex: 1 },
  msgBlock: { gap: 8, maxWidth: '100%' },
  msgRight: { alignItems: 'flex-end' },
  msgLeft: { alignItems: 'flex-start' },
  bubble: {
    maxWidth: '88%',
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  userBubble: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  aiBubble: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  bubbleText: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  buildCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  buildHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.lavenderBg,
  },
  buildTitle: { fontSize: 13, fontWeight: '800', color: colors.lavenderText },
  buildPlatform: { fontSize: 11, fontWeight: '700', color: colors.lavenderText },
  buildRow: {
    flexDirection: 'row',
    gap: 10,
    padding: 10,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  buildThumb: { width: 46, height: 46, borderRadius: 8, backgroundColor: colors.surfaceMuted },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  buildRowTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  buildCat: { fontSize: 11, fontWeight: '600', color: colors.muted },
  buildItemPrice: { fontSize: 12, fontWeight: '800', color: colors.danger },
  buildItemTitle: { fontSize: 13, fontWeight: '600', color: colors.ink, marginTop: 2 },
  buildReason: { fontSize: 11, color: colors.muted, marginTop: 2 },
  buildTotalBox: {
    padding: 12,
    borderTopWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  buildTotalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  buildCountText: { fontSize: 12, color: colors.muted },
  buildTotalPrice: { fontSize: 14, fontWeight: '800', color: colors.ink },
  progressTrack: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: radius.full },
  warningBox: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.warningBg,
    borderTopWidth: 1,
    borderColor: colors.warningBorder,
    gap: 3,
  },
  warningTitle: { fontSize: 12, fontWeight: '700', color: colors.warning },
  warningItem: { fontSize: 11, color: colors.inkSoft },
  buildActions: {
    padding: 10,
    gap: 8,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  buildPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: 10,
  },
  buildPrimaryBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  buildSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingVertical: 9,
  },
  buildSecondaryBtnText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  quickReplies: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  quickReplyChip: {
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.full,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  quickReplyText: { fontSize: 12, fontWeight: '600', color: colors.lavenderText },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  typingText: { fontSize: 12, color: colors.lavenderText, fontWeight: '600' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  composerInput: {
    flex: 1,
    maxHeight: 96,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.ink,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '72%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  emptyHistory: { textAlign: 'center', color: colors.muted, paddingVertical: 24, fontSize: 13 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  historyTitle: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink },
});
