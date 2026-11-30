import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ListingSummary } from '../services/api';
import { colors, radius } from '../theme';
import { conditionLabel, formatPrice } from '../utils/format';

interface ListingCardProps {
  item: ListingSummary;
  onPress: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}

export default function ListingCard({
  item,
  onPress,
  isFavorite,
  onToggleFavorite,
}: ListingCardProps) {
  const imageUrl =
    item.primaryImageUrl ||
    item.images?.find((img) => img.isPrimary)?.url ||
    item.images?.[0]?.url;
  const isShop = item.listingScope === 'SHOP';

  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={onPress}>
      <View style={styles.imageWrap}>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.image} resizeMode="cover" />
        ) : (
          <View style={styles.placeholder}>
            <Ionicons name="image-outline" size={28} color={colors.mutedLight} />
          </View>
        )}

        <View style={[styles.scopeBadge, isShop ? styles.shopBadge : styles.personalBadge]}>
          <Ionicons
            name={isShop ? 'storefront-outline' : 'person-outline'}
            size={10}
            color={isShop ? colors.lavenderText : colors.inkSoft}
          />
          <Text style={[styles.scopeText, isShop ? styles.shopBadgeText : styles.personalBadgeText]}>
            {isShop ? 'Cửa hàng' : 'Cá nhân'}
          </Text>
        </View>

        {onToggleFavorite && (
          <TouchableOpacity
            style={styles.favBtn}
            onPress={onToggleFavorite}
            hitSlop={8}
            accessibilityLabel="Yêu thích"
          >
            <Ionicons
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={16}
              color={isFavorite ? colors.danger : colors.inkSoft}
            />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.price}>{formatPrice(item.price)}</Text>
        <View style={styles.metaRow}>
          <Text style={styles.metaText} numberOfLines={1}>
            {conditionLabel(item.itemCondition)}
            {item.city ? ` · ${item.city.split(',').pop()?.trim()}` : ''}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  imageWrap: {
    aspectRatio: 1.05,
    backgroundColor: colors.surfaceMuted,
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeBadge: {
    position: 'absolute',
    left: 8,
    top: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  shopBadge: {
    backgroundColor: colors.lavenderBg,
  },
  personalBadge: {
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  scopeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  shopBadgeText: {
    color: colors.lavenderText,
  },
  personalBadgeText: {
    color: colors.inkSoft,
  },
  favBtn: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    padding: 10,
    gap: 4,
  },
  title: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.ink,
    lineHeight: 18,
    minHeight: 36,
  },
  price: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.danger,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metaText: {
    fontSize: 11,
    color: colors.muted,
  },
});
