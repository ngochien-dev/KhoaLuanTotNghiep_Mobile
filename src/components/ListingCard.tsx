import React from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ListingSummary } from '../services/api';
import { colors, radius } from '../theme';
import { conditionLabel, formatPrice } from '../utils/format';

interface ListingCardProps {
  item: ListingSummary;
  onPress: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onAddToCart?: () => void;
  isAddingToCart?: boolean;
  justAddedToCart?: boolean;
}

export default function ListingCard({
  item,
  onPress,
  isFavorite,
  onToggleFavorite,
  onAddToCart,
  isAddingToCart,
  justAddedToCart,
}: ListingCardProps) {
  const imageUrl =
    item.primaryImageUrl ||
    item.images?.find((img) => img.isPrimary)?.url ||
    item.images?.[0]?.url;
  const isShop = item.listingScope === 'SHOP';
  const isAvailable = item.status === 'ACTIVE' && (item.quantity ?? 1) > 0;

  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.88} onPress={onPress}>
      <View style={styles.imageWrap}>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.image} resizeMode="cover" />
        ) : (
          <View style={styles.placeholder}>
            <Ionicons name="hardware-chip-outline" size={28} color={colors.mutedLight} />
          </View>
        )}

        <View style={[styles.scopeBadge, isShop ? styles.shopBadge : styles.personalBadge]}>
          <Ionicons
            name={isShop ? 'storefront' : 'person'}
            size={10}
            color={isShop ? '#fff' : colors.inkSoft}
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

        <View style={styles.priceCartRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.price} numberOfLines={1}>
              {formatPrice(item.price)}
            </Text>
            <Text style={styles.metaText} numberOfLines={1}>
              {conditionLabel(item.itemCondition)}
              {item.city ? ` · ${item.city.split(',').pop()?.trim()}` : ''}
            </Text>
          </View>

          {onAddToCart && isAvailable ? (
            <TouchableOpacity
              style={[
                styles.quickCartBtn,
                justAddedToCart && styles.quickCartBtnDone,
              ]}
              onPress={onAddToCart}
              disabled={isAddingToCart}
              hitSlop={6}
              accessibilityLabel="Thêm nhanh vào giỏ hàng"
            >
              {isAddingToCart ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons
                  name={justAddedToCart ? 'checkmark' : 'cart-outline'}
                  size={16}
                  color="#fff"
                />
              )}
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },
  imageWrap: {
    aspectRatio: 1.06,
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
    backgroundColor: 'rgba(61, 42, 99, 0.9)',
  },
  personalBadge: {
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
  scopeText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  shopBadgeText: {
    color: '#fff',
  },
  personalBadgeText: {
    color: colors.inkSoft,
  },
  favBtn: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 30,
    height: 30,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 1,
  },
  body: {
    padding: 10,
    gap: 6,
  },
  title: {
    fontSize: 12.8,
    fontWeight: '700',
    color: colors.ink,
    lineHeight: 17.5,
    minHeight: 35,
  },
  priceCartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  price: {
    fontSize: 14.5,
    fontWeight: '900',
    color: colors.danger,
  },
  metaText: {
    fontSize: 10.5,
    color: colors.muted,
    marginTop: 2,
  },
  quickCartBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickCartBtnDone: {
    backgroundColor: colors.success,
  },
});
