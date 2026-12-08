import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { authApi, listingApi, reviewApi, type ListingSummary, type ReviewItem } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import ListingCard from '../components/ListingCard';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import { formatDateTime } from '../utils/format';

// Trang hồ sơ công khai người dùng: 2 tab Tin đăng & Đánh giá gắn gọn ở đáy khung hồ sơ
export default function UserProfileScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'UserProfile'>>();
  const { userId } = route.params;
  const currentUser = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isOwn = currentUser?.id === userId;

  const [tab, setTab] = useState<'listings' | 'reviews'>('listings');

  const profileQuery = useQuery({
    queryKey: ['public-profile', userId],
    queryFn: async () => (await authApi.getPublicProfile(userId)).data,
  });

  const listingsQuery = useQuery({
    queryKey: ['user-public-listings', userId],
    queryFn: async () =>
      (
        await listingApi.getListings({
          sellerId: userId,
          listingScope: 'PERSONAL',
          page: 0,
          size: 30,
        })
      ).data?.content ?? [],
  });

  const ratingQuery = useQuery({
    queryKey: ['user-rating', userId],
    queryFn: async () => (await reviewApi.getSellerRating(userId, 'PERSONAL')).data,
  });

  const reviewsQuery = useQuery({
    queryKey: ['user-reviews', userId],
    enabled: tab === 'reviews',
    queryFn: async () => (await reviewApi.getSellerReviews(userId, 'PERSONAL')).data?.content ?? [],
  });

  const profile = profileQuery.data;
  const rawListings = listingsQuery.data ?? [];
  const gridListings = useMemo(() => {
    if (rawListings.length % 2 === 1) {
      return [...rawListings, { id: '__spacer__' } as ListingSummary];
    }
    return rawListings;
  }, [rawListings]);

  const avg = ratingQuery.data?.averageRating ?? ratingQuery.data?.average ?? 0;
  const count = ratingQuery.data?.totalReviews ?? ratingQuery.data?.count ?? 0;

  const renderHeader = () => {
    if (!profile) return undefined;
    return (
      <View style={styles.headerCard}>
        <View style={styles.headerBody}>
          <View style={styles.topRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {(profile.fullName || 'U').charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{profile.fullName}</Text>
              <Text style={styles.meta}>
                {count > 0 ? `${avg.toFixed(1)} ★ (${count} đánh giá)` : 'Chưa có đánh giá'}
                {profile.createdAt
                  ? ` · Tham gia ${new Date(profile.createdAt).toLocaleDateString('vi-VN')}`
                  : ''}
              </Text>
            </View>
          </View>
          {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
          {!isOwn && (
            <TouchableOpacity
              style={styles.chatBtn}
              onPress={() => {
                if (!isAuthenticated) {
                  navigation.navigate('Auth', { initialMode: 'login' });
                  return;
                }
                navigation.navigate('ChatRoom', {
                  partnerId: profile.id,
                  partnerScope: 'PERSONAL',
                  partnerName: profile.fullName,
                });
              }}
            >
              <Ionicons name="chatbubble-outline" size={16} color="#fff" />
              <Text style={styles.chatBtnText}>Nhắn tin cá nhân</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 2 tab Tin đăng & Đánh giá tích hợp ở chân card (đồng nhất bản Web) */}
        <View style={styles.tabsRow}>
          <TouchableOpacity
            style={[styles.tabBtn, tab === 'listings' && styles.tabBtnActive]}
            onPress={() => setTab('listings')}
          >
            <Text style={[styles.tabText, tab === 'listings' && styles.tabTextActive]}>
              Tin đăng ({rawListings.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, tab === 'reviews' && styles.tabBtnActive]}
            onPress={() => setTab('reviews')}
          >
            <Text style={[styles.tabText, tab === 'reviews' && styles.tabTextActive]}>
              Đánh giá ({count})
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle} numberOfLines={1}>
          Trang cá nhân
        </Text>
        <View style={{ width: 36 }} />
      </View>

      {profileQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : tab === 'listings' ? (
        <FlatList<ListingSummary>
          key="profile-listings-grid"
          data={gridListings}
          keyExtractor={(i) => i.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={{ paddingBottom: 28 }}
          ListHeaderComponent={renderHeader()}
          ListEmptyComponent={
            <Text style={styles.emptyText}>Người dùng này chưa có tin đăng cá nhân nào.</Text>
          }
          renderItem={({ item }) =>
            item.id === '__spacer__' ? (
              <View style={{ flex: 1 }} />
            ) : (
              <ListingCard
                item={item}
                onPress={() => navigation.navigate('ListingDetail', { listingId: item.id })}
              />
            )
          }
        />
      ) : (
        <FlatList<ReviewItem>
          key="profile-reviews-list"
          data={reviewsQuery.data ?? []}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ paddingBottom: 28 }}
          ListHeaderComponent={renderHeader()}
          ListEmptyComponent={
            <Text style={styles.emptyText}>Người dùng này chưa có đánh giá nào.</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.reviewCard}>
              <View style={styles.reviewTop}>
                <Text style={styles.reviewerName}>
                  {item.reviewerFullName || item.reviewerName || 'Người mua'}
                </Text>
                <Text style={styles.reviewRating}>{'★'.repeat(Math.round(item.rating))}</Text>
              </View>
              {item.comment ? <Text style={styles.reviewBody}>{item.comment}</Text> : null}
              <Text style={styles.reviewDate}>{formatDateTime(item.createdAt)}</Text>
            </View>
          )}
        />
      )}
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
  topTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerCard: {
    margin: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  headerBody: { padding: 16, gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 20, fontWeight: '800', color: '#fff' },
  name: { fontSize: 17, fontWeight: '800', color: colors.ink },
  meta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  bio: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  chatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 11,
  },
  chatBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  tabsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderColor: 'transparent',
  },
  tabBtnActive: {
    backgroundColor: colors.surface,
    borderColor: colors.primary,
  },
  tabText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  tabTextActive: { color: colors.ink },
  gridRow: { paddingHorizontal: 14, gap: 10, marginBottom: 10 },
  emptyText: { textAlign: 'center', color: colors.muted, paddingVertical: 28, fontSize: 13 },
  reviewCard: {
    marginHorizontal: 14,
    marginBottom: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 13,
    gap: 5,
  },
  reviewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewerName: { fontSize: 13, fontWeight: '700', color: colors.ink },
  reviewRating: { fontSize: 13, color: '#f59e0b' },
  reviewBody: { fontSize: 13, color: colors.inkSoft, lineHeight: 19 },
  reviewDate: { fontSize: 11, color: colors.mutedLight },
});
