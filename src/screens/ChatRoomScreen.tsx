import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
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
import { chatApi, offerApi, type ChatConversationDto, type ChatMessageDto } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { extractErrorMessage, formatPrice } from '../utils/format';

export default function ChatRoomScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'ChatRoom'>>();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const scope = useAuthStore((s) => s.scope);

  const [conversation, setConversation] = useState<ChatConversationDto | null>(null);
  const [conversationId, setConversationId] = useState<string | undefined>(
    route.params.conversationId,
  );
  const [initializing, setInitializing] = useState(!route.params.conversationId);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList<ChatMessageDto> | null>(null);

  useEffect(() => {
    if (conversationId) {
      setInitializing(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const payload = route.params.listingId
          ? { listingId: route.params.listingId }
          : {
              partnerId: route.params.partnerId,
              partnerScope: route.params.partnerScope ?? 'PERSONAL',
            };
        const res = await chatApi.createConversation(payload, scope);
        if (!cancelled && res.data?.id) {
          setConversation(res.data);
          setConversationId(res.data.id);
        }
      } catch (err) {
        if (!cancelled) {
          Alert.alert('Không thể mở hội thoại', extractErrorMessage(err));
          navigation.goBack();
        }
      } finally {
        if (!cancelled) setInitializing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [conversationId, navigation, route.params.listingId, route.params.partnerId, route.params.partnerScope, scope]);

  const messagesQuery = useQuery({
    queryKey: ['chat-messages', conversationId ?? 'none', scope],
    enabled: Boolean(conversationId),
    refetchInterval: 4000,
    queryFn: async () => {
      const res = await chatApi.getMessages(conversationId!, scope);
      return [...(res.data?.content ?? [])].reverse();
    },
  });

  useEffect(() => {
    if (!conversationId) return;
    void chatApi.markRead(conversationId, scope).then(() => {
      void queryClient.invalidateQueries({ queryKey: ['chat-unread'] });
      void queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
    }).catch(() => undefined);
  }, [conversationId, messagesQuery.data?.length, queryClient, scope]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !conversationId || sending) return;
    setSending(true);
    try {
      await chatApi.sendMessage(conversationId, text, scope);
      setInput('');
      await messagesQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
    } catch (err) {
      Alert.alert('Lỗi gửi tin nhắn', extractErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const handleOfferAction = async (offerId: string, action: 'accept' | 'reject') => {
    try {
      if (action === 'accept') await offerApi.accept(offerId);
      else await offerApi.reject(offerId);
      await messagesQuery.refetch();
      Alert.alert(action === 'accept' ? 'Đã đồng ý giá đề nghị' : 'Đã từ chối đề nghị');
    } catch (err) {
      Alert.alert('Lỗi', extractErrorMessage(err));
    }
  };

  const title = conversation?.partner?.fullName || route.params.partnerName || 'Trao đổi';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.topTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.topSub}>
            Đang nhắn với tư cách: {scope === 'SHOP' ? 'Cửa hàng' : 'Cá nhân'}
          </Text>
        </View>
      </View>

      {initializing || messagesQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <FlatList<ChatMessageDto>
            ref={listRef}
            data={messagesQuery.data ?? []}
            keyExtractor={(m) => m.id}
            contentContainerStyle={styles.list}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <Text style={styles.emptyText}>Hãy gửi lời chào để bắt đầu trao đổi.</Text>
            }
            renderItem={({ item }) => {
              const mine = item.senderId === user?.id;
              const isOffer = item.type === 'OFFER' && item.offer;
              return (
                <View style={[styles.msgRow, mine ? styles.msgRight : styles.msgLeft]}>
                  {isOffer && item.offer ? (
                    <View style={styles.offerCard}>
                      <Text style={styles.offerHeader}>Đề nghị trả giá</Text>
                      <Text style={styles.offerPrice}>{formatPrice(item.offer.price)}</Text>
                      <Text style={styles.offerStatus}>Trạng thái: {item.offer.status}</Text>
                      {!mine && item.offer.status === 'PENDING' && (
                        <View style={styles.offerActions}>
                          <TouchableOpacity
                            style={styles.acceptBtn}
                            onPress={() => void handleOfferAction(item.offer!.id, 'accept')}
                          >
                            <Text style={styles.acceptText}>Đồng ý</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.rejectBtn}
                            onPress={() => void handleOfferAction(item.offer!.id, 'reject')}
                          >
                            <Text style={styles.rejectText}>Từ chối</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  ) : (
                    <View style={[styles.bubble, mine ? styles.myBubble : styles.theirBubble]}>
                      <Text style={[styles.bubbleText, mine && { color: '#fff' }]}>
                        {item.content || '[Tệp đính kèm]'}
                      </Text>
                    </View>
                  )}
                </View>
              );
            }}
          />

          <View style={styles.composer}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Nhập tin nhắn..."
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />
            <TouchableOpacity
              style={[styles.sendBtn, (!input.trim() || sending) && { opacity: 0.45 }]}
              disabled={!input.trim() || sending}
              onPress={() => void handleSend()}
            >
              <Ionicons name="send" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  topSub: { fontSize: 11, color: colors.muted },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: 14, gap: 8, flexGrow: 1 },
  emptyText: { textAlign: 'center', color: colors.muted, marginTop: 40, fontSize: 13 },
  msgRow: { flexDirection: 'row' },
  msgRight: { justifyContent: 'flex-end' },
  msgLeft: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '80%',
    borderRadius: radius.lg,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  myBubble: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  theirBubble: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  bubbleText: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  offerCard: {
    width: '78%',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lavenderBorder,
    padding: 12,
    gap: 4,
  },
  offerHeader: { fontSize: 11, fontWeight: '700', color: colors.lavenderText },
  offerPrice: { fontSize: 17, fontWeight: '800', color: colors.danger },
  offerStatus: { fontSize: 11, color: colors.muted },
  offerActions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  acceptBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: 7,
    alignItems: 'center',
  },
  acceptText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  rejectBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingVertical: 7,
    alignItems: 'center',
  },
  rejectText: { color: colors.inkSoft, fontSize: 12, fontWeight: '700' },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
