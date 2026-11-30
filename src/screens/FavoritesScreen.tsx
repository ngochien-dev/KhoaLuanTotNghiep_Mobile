import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { favoriteApi, type ListingSummary } from '../services/api';
import ListingCard from '../components/ListingCard';
import type { RootStackParamList } from '../navigation/types';
import { colors, radius } from '../theme';

export default function FavoritesScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();

  const favQuery = useQuery({
    queryKey: ['favorites'],
    queryFn: async () => {
      const res = await favoriteApi.getFavorites(0, 40);
      return (res.data?.content ?? [])
        .map((row) => row.listing)
        .filter((l): l is ListingSummary => Boolean(l?.id));
    },
  });

  const removeMutation = useMutation({
    mutationFn: (listingId: string) => favoriteApi.remove(listingId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
      void queryClient.invalidateQueries({ queryKey: ['favorite-ids'] });
    },
  });

  const gridData = React.useMemo(() => {
    const items = favQuery.data ?? [];
    if (items.length % 2 === 1) {
      return [...items, { id: '__spacer__' } as ListingSummary];
    }
    return items;
  }, [favQuery.data]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Tin đăng yêu thích</Text>
        <View style={{ width: 36 }} />
      </View>

      {favQuery.isPending ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList<ListingSummary>
          data={gridData}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={favQuery.isRefetching}
              onRefresh={() => void favQuery.refetch()}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="heart-outline" size={44} color={colors.mutedLight} />
              <Text style={styles.emptyText}>Chưa có tin đăng yêu thích nào.</Text>
            </View>
          }
          renderItem={({ item }) =>
            item.id === '__spacer__' ? (
              <View style={{ flex: 1 }} />
            ) : (
              <ListingCard
                item={item}
                isFavorite
                onToggleFavorite={() => removeMutation.mutate(item.id)}
                onPress={() => navigation.navigate('ListingDetail', { listingId: item.id })}
              />
            )
          }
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 10 },
  emptyText: { fontSize: 14, color: colors.muted },
  list: { padding: 14 },
  gridRow: { gap: 10, marginBottom: 10 },
});
