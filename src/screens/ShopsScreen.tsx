import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { shopApi, type ShopData } from '../services/api';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';

export default function ShopsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [keyword, setKeyword] = useState('');

  const shopsQuery = useQuery({
    queryKey: ['shops-list', keyword],
    queryFn: async () => (await shopApi.getShops(keyword, 0, 30)).data?.content ?? [],
  });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Cửa hàng trên TechMarket</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={17} color={colors.muted} />
        <TextInput
          value={keyword}
          onChangeText={setKeyword}
          placeholder="Tìm tên cửa hàng..."
          placeholderTextColor={colors.mutedLight}
          style={styles.searchInput}
        />
      </View>

      {shopsQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList<ShopData>
          data={shopsQuery.data ?? []}
          keyExtractor={(s) => s.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={shopsQuery.isRefetching}
              onRefresh={() => void shopsQuery.refetch()}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="storefront-outline" size={44} color={colors.mutedLight} />
              <Text style={styles.emptyText}>Không tìm thấy cửa hàng nào.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              onPress={() => navigation.navigate('ShopDetail', { shopId: item.id })}
            >
              {item.avatarUrl ? (
                <Image source={{ uri: item.avatarUrl }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Text style={styles.avatarText}>
                    {(item.shopName || 'S').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.titleRow}>
                  <Text style={styles.shopName} numberOfLines={1}>
                    {item.shopName}
                  </Text>
                  <View style={styles.verifiedTag}>
                    <Text style={styles.verifiedText}>Cửa hàng</Text>
                  </View>
                </View>
                {item.description || item.bio ? (
                  <Text style={styles.desc} numberOfLines={2}>
                    {item.description || item.bio}
                  </Text>
                ) : null}
                <Text style={styles.meta}>
                  {item.contactPhone || item.phone || 'Gian hàng đã xác minh'}
                  {item.addressDetail ? ` · ${item.addressDetail}` : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.mutedLight} />
            </TouchableOpacity>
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
  topTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 14,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10 },
  emptyText: { fontSize: 14, color: colors.muted },
  list: { padding: 14, gap: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  avatar: { width: 52, height: 52, borderRadius: 14 },
  avatarFallback: {
    backgroundColor: colors.lavenderBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 20, fontWeight: '800', color: colors.lavenderText },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shopName: { fontSize: 15, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  verifiedTag: {
    backgroundColor: colors.lavenderBg,
    borderRadius: radius.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  verifiedText: { fontSize: 10, fontWeight: '700', color: colors.lavenderText },
  desc: { fontSize: 12, color: colors.inkSoft },
  meta: { fontSize: 11, color: colors.muted },
});
