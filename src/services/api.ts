import { apiRequest } from './apiClient';
import type { MobileUser } from '../stores/authStore';

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  user: MobileUser;
}

export interface CategorySpecField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'boolean';
  options?: string[];
  placeholder?: string;
  unit?: string;
  filterable?: boolean;
  filterOptions?: string[];
}

export interface CategorySpecTemplate {
  fields?: CategorySpecField[];
}

export interface CategoryItem {
  id: number;
  name: string;
  slug: string;
  parentId?: number | null;
  iconUrl?: string | null;
  sortOrder?: number | null;
  specTemplate?: CategorySpecTemplate | null;
  children?: CategoryItem[];
}

export interface ListingSummary {
  id: string;
  title: string;
  price: number;
  itemCondition?: string;
  primaryImageUrl?: string | null;
  images?: Array<{ id?: string; url: string; isPrimary?: boolean }>;
  city?: string | null;
  status: string;
  quantity?: number;
  viewCount?: number;
  listingScope?: 'PERSONAL' | 'SHOP';
  category?: { id: number; name: string; slug: string };
  categoryName?: string;
  categorySlug?: string;
  seller?: {
    id: string;
    fullName: string;
    avatarUrl?: string | null;
    phone?: string | null;
    city?: string | null;
  };
  sellerName?: string;
  shop?: {
    id: string;
    shopName: string;
    avatarUrl?: string | null;
    contactPhone?: string | null;
    addressDetail?: string | null;
  } | null;
  description?: string;
  specifications?: Record<string, unknown>;
  createdAt?: string;
}

export interface PagedResponse<T> {
  content: T[];
  page?: number;
  number?: number;
  size: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
}

export interface BuildCardItem {
  category: string;
  categoryLabel: string;
  reason?: string | null;
  listing: {
    id: string;
    title: string;
    price: number;
    itemCondition?: string;
    primaryImageUrl?: string | null;
    sellerName?: string;
    city?: string | null;
    listingScope?: 'PERSONAL' | 'SHOP';
  };
}

export interface BuildCard {
  platform?: string | null;
  budget: number;
  total: number | null;
  items: BuildCardItem[];
  warnings: string[];
}

export interface AiChatResponse {
  reply: string;
  conversationId: string;
  build?: BuildCard | null;
  quickReplies?: string[];
}

export interface AiConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface AiConversationDetail {
  id: string;
  title: string;
  messages: Array<{
    role: string;
    content: string;
    build?: BuildCard | null;
    quickReplies?: string[];
  }>;
}

export interface CartItemDto {
  id: string;
  listingId: string;
  title: string;
  price: number;
  quantity: number;
  availableStock: number;
  subtotal: number;
  primaryImageUrl?: string | null;
  categoryName?: string | null;
  itemCondition?: string | null;
  listingStatus: string;
  available: boolean;
  unavailableReason?: string | null;
  listingScope: 'PERSONAL' | 'SHOP';
  sellerId: string;
  sellerDisplayName: string;
}

export interface CartSellerGroup {
  groupKey: string;
  sellerId: string;
  listingScope: 'PERSONAL' | 'SHOP';
  displayName: string;
  avatarUrl?: string | null;
  profileUrl: string;
  groupSubtotal: number;
  items: CartItemDto[];
}

export interface CartData {
  totalQuantity: number;
  distinctItems: number;
  availableItems: number;
  unavailableItems: number;
  availableSubtotal: number;
  groups: CartSellerGroup[];
}

export interface BatchAddCartResult {
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  skippedReasons: string[];
  cart: CartData;
}

export interface UserAddress {
  id: string;
  addressDetail: string;
  ward: string;
  city: string;
  defaultAddress: boolean;
}

export interface OrderItemData {
  id: number;
  orderCode: string;
  status: string;
  paymentMethod: 'COD' | 'VNPAY';
  paymentStatus: string;
  shippingMethod: 'DELIVERY' | 'IN_PERSON';
  quantity: number;
  price: number;
  shippingFee: number;
  totalAmount: number;
  shippingAddress?: string | null;
  shippingWard?: string | null;
  shippingCity?: string | null;
  buyerNote?: string | null;
  createdAt: string;
  listing: {
    id: string;
    title: string;
    primaryImageUrl?: string | null;
    listingScope?: 'PERSONAL' | 'SHOP';
  };
  seller: {
    id: string;
    fullName: string;
  };
}

export interface CartCheckoutResult {
  orderCount: number;
  itemsSubtotal: number;
  totalShippingFee: number;
  grandTotal: number;
  paymentMethod: 'COD' | 'VNPAY';
  orders: OrderItemData[];
}

export interface CommunityChannel {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  categoryName: string;
  postCount: number;
}

export interface CommunityPost {
  id: string;
  channelId: string;
  channelName: string;
  authorId: string;
  authorFullName: string;
  authorAvatarUrl?: string | null;
  title: string;
  content: string;
  imageUrl?: string | null;
  linkedListing?: {
    id: string;
    title: string;
    price?: number | null;
    imageUrl?: string | null;
    categoryName?: string | null;
  } | null;
  viewCount: number;
  likeCount: number;
  isPinned: boolean;
  isLikedByCurrentUser?: boolean;
  commentCount: number;
  createdAt: string;
}

export interface CommunityComment {
  id: string;
  postId: string;
  parentCommentId?: string | null;
  replyToAuthorName?: string | null;
  authorId: string;
  authorFullName: string;
  authorAvatarUrl?: string | null;
  content: string;
  createdAt: string;
}

export interface OfferData {
  id: string;
  price: number;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'USED';
  createdBy: 'BUYER' | 'SELLER';
  expiresAt?: string | null;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  targetUrl?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface ChatConversationDto {
  id: string;
  type: 'DIRECT' | 'LISTING';
  identityScope?: 'PERSONAL' | 'SHOP';
  unreadCount: number;
  lastMessageAt?: string | null;
  partner?: {
    id: string;
    fullName: string;
    avatarUrl?: string | null;
    role: string;
    online?: boolean;
    profileUrl?: string;
  } | null;
  listing?: {
    id: string;
    title: string;
    price: number;
    primaryImageUrl?: string | null;
  } | null;
  lastMessage?: {
    id: string;
    senderId: string;
    preview: string;
    type: string;
    createdAt: string;
  } | null;
}

export interface ChatMessageDto {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string | null;
  content?: string | null;
  type: string;
  offer?: OfferData & { listingId?: string };
  createdAt: string;
}

export interface ShopData {
  id: string;
  shopName: string;
  description?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  contactPhone?: string | null;
  phone?: string | null;
  provinceCode?: string | null;
  districtCode?: string | null;
  wardCode?: string | null;
  addressDetail?: string | null;
  status?: string;
  ownerFullName?: string | null;
  activeListingCount?: number;
  totalProducts?: number;
  averageRating?: number;
  reviewCount?: number;
  totalReviews?: number;
  createdAt?: string;
}

export interface ReviewItem {
  id: string;
  rating: number;
  comment?: string | null;
  reviewerName?: string | null;
  reviewerFullName?: string | null;
  reviewerAvatarUrl?: string | null;
  createdAt: string;
}

export interface SellerRatingDto {
  averageRating?: number;
  average?: number;
  totalReviews?: number;
  count?: number;
}

export interface FullProfileDto {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  role: 'USER' | 'SELLER' | 'ADMIN';
  city?: string | null;
  ward?: string | null;
  address?: string | null;
  createdAt?: string;
}

export const authApi = {
  login: (email: string, password: string) =>
    apiRequest<AuthResponse>({ url: '/auth/login', method: 'POST', data: { email, password } }),
  register: (fullName: string, email: string, password: string) =>
    apiRequest<string>({ url: '/auth/register', method: 'POST', data: { fullName, email, password } }),
  verifyEmail: (email: string, otpCode: string) =>
    apiRequest<AuthResponse>({ url: '/auth/verify-email', method: 'POST', data: { email, otpCode } }),
  forgotPassword: (email: string) =>
    apiRequest<void>({ url: '/auth/forgot-password', method: 'POST', data: { email } }),
  resetPassword: (email: string, otpCode: string, newPassword: string) =>
    apiRequest<void>({ url: '/auth/reset-password', method: 'POST', data: { email, otpCode, newPassword } }),
  getProfile: () => apiRequest<FullProfileDto>({ url: '/users/me' }),
  getPublicProfile: (userId: string) => apiRequest<FullProfileDto>({ url: `/users/${userId}` }),
  googleLogin: (idToken: string) =>
    apiRequest<AuthResponse>({ url: '/auth/google', method: 'POST', data: { idToken } }),
  updateProfile: (payload: Record<string, unknown>) =>
    apiRequest<FullProfileDto>({ url: '/users/me', method: 'PUT', data: payload }),
  changePassword: (oldPassword: string, newPassword: string) =>
    apiRequest<void>({ url: '/users/me/password', method: 'PUT', data: { oldPassword, newPassword } }),
};

export const listingApi = {
  getCategories: () => apiRequest<CategoryItem[]>({ url: '/categories' }),
  getListings: (params: Record<string, string | number | undefined>) =>
    apiRequest<PagedResponse<ListingSummary>>({ url: '/listings', params }),
  getMyListings: (params: Record<string, string | number | undefined>) =>
    apiRequest<PagedResponse<ListingSummary>>({ url: '/listings/mine', params, actorScope: 'PERSONAL' }),
  getListing: (id: string) => apiRequest<ListingSummary>({ url: `/listings/${id}` }),
  createListing: (payload: Record<string, unknown>) =>
    apiRequest<ListingSummary>({ url: '/listings', method: 'POST', data: payload, actorScope: 'PERSONAL' }),
  hideListing: (id: string) =>
    apiRequest<void>({ url: `/listings/${id}/hide`, method: 'POST', actorScope: 'PERSONAL' }),
  restoreListing: (id: string) =>
    apiRequest<void>({ url: `/listings/${id}/restore`, method: 'POST', actorScope: 'PERSONAL' }),
  markSold: (id: string) =>
    apiRequest<void>({ url: `/listings/${id}/sold`, method: 'POST', actorScope: 'PERSONAL' }),
  archiveListing: (id: string) =>
    apiRequest<void>({ url: `/listings/${id}`, method: 'DELETE', actorScope: 'PERSONAL' }),
};

export interface ListingFactCheckData {
  listingId: string;
  listingTitle: string;
  productRecognized?: string | null;
  verdict: 'VERIFIED' | 'WARNING' | 'HIGH_RISK' | 'UNVERIFIABLE' | string;
  trustScore: number;
  groundedWithGoogle: boolean;
  summary?: string | null;
  priceAssessment?: {
    verdict: 'FAIR' | 'SUSPICIOUSLY_LOW' | 'HIGH' | 'UNKNOWN' | string;
    marketMinVnd?: number | null;
    marketMaxVnd?: number | null;
    comment?: string | null;
  } | null;
  specChecks?: Array<{
    fieldLabel: string;
    sellerValue?: string | null;
    officialValue?: string | null;
    status: 'MATCH' | 'MISMATCH' | 'SUSPICIOUS' | 'UNVERIFIED' | string;
    note?: string | null;
  }>;
  redFlags?: string[];
  buyerTips?: string[];
  sources?: Array<{ title: string; url: string }>;
  googleSearchSpecsUrl?: string | null;
  googleSearchPriceUrl?: string | null;
  checkedAt?: string | null;
  cached?: boolean;
}

export interface ListingAiAnalysisData {
  id: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | string;
  result?: {
    title?: string | null;
    description?: string | null;
    categoryId?: number | null;
    specifications?: Record<string, unknown> | null;
    extraSpecifications?: Record<string, string> | null;
  } | null;
  error?: {
    code?: string | null;
    message?: string | null;
  } | null;
}

export const aiApi = {
  history: () => apiRequest<AiConversationSummary[]>({ url: '/ai/conversations' }),
  conversation: (id: string) =>
    apiRequest<AiConversationDetail>({ url: `/ai/conversations/${encodeURIComponent(id)}` }),
  deleteConversation: (id: string) =>
    apiRequest<void>({ url: `/ai/conversations/${encodeURIComponent(id)}`, method: 'DELETE' }),
  chat: (message: string, conversationId?: string, viewedListingId?: string) =>
    apiRequest<AiChatResponse>({
      url: '/ai/chat',
      method: 'POST',
      data: {
        message,
        conversationId,
        uiContext: viewedListingId ? { listingId: viewedListingId } : undefined,
      },
    }),
  factCheckListing: (listingId: string, refresh = false) =>
    apiRequest<ListingFactCheckData>({
      url: `/ai/listings/${listingId}/fact-check`,
      method: 'POST',
      params: { refresh },
    }),
  createListingAnalysis: (publicIds: string[], categoryId?: number | null) =>
    apiRequest<ListingAiAnalysisData>({
      url: '/ai/listing-analyses',
      method: 'POST',
      data: { publicIds, ...(categoryId ? { categoryId } : {}) },
    }),
  getListingAnalysis: (id: string) =>
    apiRequest<ListingAiAnalysisData>({
      url: `/ai/listing-analyses/${id}`,
    }),
};

export const cartApi = {
  getCart: () => apiRequest<CartData>({ url: '/cart', actorScope: 'PERSONAL' }),
  getCount: () => apiRequest<number>({ url: '/cart/count', actorScope: 'PERSONAL' }),
  addItem: (listingId: string, quantity = 1) =>
    apiRequest<CartData>({ url: '/cart/items', method: 'POST', data: { listingId, quantity }, actorScope: 'PERSONAL' }),
  addItemsBatch: (items: Array<{ listingId: string; quantity?: number }>) =>
    apiRequest<BatchAddCartResult>({
      url: '/cart/items/batch',
      method: 'POST',
      data: { items: items.map((i) => ({ listingId: i.listingId, quantity: i.quantity ?? 1 })) },
      actorScope: 'PERSONAL',
    }),
  updateQuantity: (itemId: string, quantity: number) =>
    apiRequest<CartData>({ url: `/cart/items/${itemId}`, method: 'PUT', data: { quantity }, actorScope: 'PERSONAL' }),
  removeItem: (itemId: string) =>
    apiRequest<CartData>({ url: `/cart/items/${itemId}`, method: 'DELETE', actorScope: 'PERSONAL' }),
  removeUnavailable: () =>
    apiRequest<CartData>({ url: '/cart/items/unavailable', method: 'DELETE', actorScope: 'PERSONAL' }),
  quoteShipping: (payload: {
    cartItemIds: string[];
    addressId?: string;
    shippingMethod: 'DELIVERY' | 'IN_PERSON';
  }) =>
    apiRequest<{ totalShippingFee: number; shippingFeeByItemId: Record<string, number> }>({
      url: '/cart/quote',
      method: 'POST',
      data: payload,
      actorScope: 'PERSONAL',
    }),
  checkout: (
    payload: {
      cartItemIds: string[];
      addressId?: string;
      shippingMethod: 'DELIVERY' | 'IN_PERSON';
      paymentMethod: 'COD' | 'VNPAY';
      buyerNote?: string;
    },
    idempotencyKey: string,
  ) =>
    apiRequest<CartCheckoutResult>({
      url: '/cart/checkout',
      method: 'POST',
      data: payload,
      headers: { 'Idempotency-Key': idempotencyKey },
      actorScope: 'PERSONAL',
    }),
};

export const orderApi = {
  createOrder: (
    payload: {
      listingId: string;
      quantity: number;
      addressId?: string;
      shippingMethod: 'DELIVERY' | 'IN_PERSON';
      paymentMethod: 'COD' | 'VNPAY';
      buyerNote?: string;
    },
    idempotencyKey: string,
  ) =>
    apiRequest<OrderItemData>({
      url: '/orders',
      method: 'POST',
      data: payload,
      headers: { 'Idempotency-Key': idempotencyKey },
      actorScope: 'PERSONAL',
    }),
  createVnPayUrl: (orderId: number) =>
    apiRequest<{ paymentUrl: string }>({
      url: `/payments/vnpay/orders/${orderId}`,
      method: 'POST',
      actorScope: 'PERSONAL',
    }),
  getBoughtOrders: (params?: Record<string, string | number | undefined>) =>
    apiRequest<PagedResponse<OrderItemData>>({
      url: '/orders/bought',
      params,
      actorScope: 'PERSONAL',
    }),
  cancelOrder: (orderId: number, reason: string) =>
    apiRequest<OrderItemData>({
      url: `/orders/${orderId}/status`,
      method: 'PATCH',
      data: { status: 'CANCELLED', reason },
      actorScope: 'PERSONAL',
    }),
};

export const favoriteApi = {
  getIds: () => apiRequest<string[]>({ url: '/favorites/ids', actorScope: 'PERSONAL' }),
  getFavorites: (page = 0, size = 30) =>
    apiRequest<PagedResponse<{ id: string; listing: ListingSummary }>>({
      url: '/favorites',
      params: { page, size },
      actorScope: 'PERSONAL',
    }),
  add: (listingId: string) =>
    apiRequest<void>({ url: `/favorites/${listingId}`, method: 'POST', actorScope: 'PERSONAL' }),
  remove: (listingId: string) =>
    apiRequest<void>({ url: `/favorites/${listingId}`, method: 'DELETE', actorScope: 'PERSONAL' }),
};

export const addressApi = {
  list: () => apiRequest<UserAddress[]>({ url: '/users/me/addresses' }),
  create: (payload: { addressDetail: string; ward: string; city: string }) =>
    apiRequest<UserAddress>({ url: '/users/me/addresses', method: 'POST', data: payload }),
  remove: (id: string) => apiRequest<void>({ url: `/users/me/addresses/${id}`, method: 'DELETE' }),
  setDefault: (id: string) =>
    apiRequest<UserAddress>({ url: `/users/me/addresses/${id}/default`, method: 'PATCH' }),
};

export const communityApi = {
  getChannels: () => apiRequest<CommunityChannel[]>({ url: '/community/channels', actorScope: 'PERSONAL' }),
  getPosts: (params: {
    channelId?: string;
    keyword?: string;
    sort?: 'latest' | 'popular';
    page?: number;
    size?: number;
  }) =>
    apiRequest<PagedResponse<CommunityPost>>({
      url: '/community/posts',
      params: {
        ...(params.channelId ? { channelId: params.channelId } : {}),
        ...(params.keyword?.trim() ? { keyword: params.keyword.trim() } : {}),
        sort: params.sort ?? 'latest',
        page: params.page ?? 0,
        size: params.size ?? 30,
      },
      actorScope: 'PERSONAL',
    }),
  getPost: (postId: string) =>
    apiRequest<CommunityPost>({ url: `/community/posts/${postId}`, actorScope: 'PERSONAL' }),
  getComments: (postId: string) =>
    apiRequest<CommunityComment[]>({ url: `/community/posts/${postId}/comments`, actorScope: 'PERSONAL' }),
  createPost: (payload: {
    channelId: string;
    title: string;
    content: string;
    imageUrl?: string | null;
    linkedListingId?: string | null;
  }) =>
    apiRequest<CommunityPost>({
      url: '/community/posts',
      method: 'POST',
      data: {
        channelId: payload.channelId,
        title: payload.title,
        content: payload.content,
        imageUrl: payload.imageUrl ?? null,
        linkedListingId: payload.linkedListingId ?? null,
      },
      actorScope: 'PERSONAL',
    }),
  updatePost: (
    postId: string,
    payload: {
      channelId?: string;
      title: string;
      content: string;
      imageUrl?: string | null;
      linkedListingId?: string | null;
    },
  ) =>
    apiRequest<CommunityPost>({
      url: `/community/posts/${postId}`,
      method: 'PUT',
      data: {
        ...(payload.channelId ? { channelId: payload.channelId } : {}),
        title: payload.title,
        content: payload.content,
        imageUrl: payload.imageUrl ?? null,
        linkedListingId: payload.linkedListingId ?? null,
      },
      actorScope: 'PERSONAL',
    }),
  deletePost: (postId: string) =>
    apiRequest<void>({
      url: `/community/posts/${postId}`,
      method: 'DELETE',
      actorScope: 'PERSONAL',
    }),
  toggleLike: (postId: string) =>
    apiRequest<{ liked?: boolean; likeCount?: number }>({
      url: `/community/posts/${postId}/like`,
      method: 'POST',
      actorScope: 'PERSONAL',
    }),
  createComment: (postId: string, content: string, parentCommentId?: string | null) =>
    apiRequest<CommunityComment>({
      url: `/community/posts/${postId}/comments`,
      method: 'POST',
      data: {
        content,
        ...(parentCommentId ? { parentCommentId } : {}),
      },
      actorScope: 'PERSONAL',
    }),
  updateComment: (commentId: string, content: string) =>
    apiRequest<CommunityComment>({
      url: `/community/comments/${commentId}`,
      method: 'PUT',
      data: { content },
      actorScope: 'PERSONAL',
    }),
  deleteComment: (commentId: string) =>
    apiRequest<void>({
      url: `/community/comments/${commentId}`,
      method: 'DELETE',
      actorScope: 'PERSONAL',
    }),
};

export const offerApi = {
  getCurrent: (listingId: string) =>
    apiRequest<OfferData | null>({ url: '/offers/current', params: { listingId }, actorScope: 'PERSONAL' }),
  create: (listingId: string, price: number) =>
    apiRequest<OfferData>({ url: '/offers', method: 'POST', data: { listingId, price }, actorScope: 'PERSONAL' }),
  accept: (offerId: string) =>
    apiRequest<OfferData>({ url: `/offers/${offerId}/accept`, method: 'POST' }),
  reject: (offerId: string) =>
    apiRequest<OfferData>({ url: `/offers/${offerId}/reject`, method: 'POST' }),
  counter: (offerId: string, price: number) =>
    apiRequest<OfferData>({ url: `/offers/${offerId}/counter`, method: 'POST', data: { price } }),
};

// Mobile luôn dùng hộp thư thông báo cá nhân (scope = PERSONAL)
export const notificationApi = {
  getNotifications: (page = 0, size = 30) =>
    apiRequest<PagedResponse<NotificationItem>>({
      url: '/notifications',
      params: { page, size, scope: 'PERSONAL' },
    }),
  getUnreadCount: () =>
    apiRequest<{ unreadCount: number }>({
      url: '/notifications/unread-count',
      params: { scope: 'PERSONAL' },
    }),
  markAsRead: (id: number) =>
    apiRequest<void>({ url: `/notifications/${id}/read`, method: 'PATCH' }),
  markAllAsRead: () =>
    apiRequest<void>({
      url: '/notifications/read-all',
      method: 'PATCH',
      params: { scope: 'PERSONAL' },
    }),
};

export const chatApi = {
  getConversations: (keyword = '') =>
    apiRequest<PagedResponse<ChatConversationDto>>({
      url: '/chat/conversations',
      params: { keyword: keyword || undefined, page: 0, size: 30 },
      actorScope: 'PERSONAL',
    }),
  createConversation: (payload: { listingId?: string; partnerId?: string; partnerScope?: 'PERSONAL' | 'SHOP' }) =>
    apiRequest<ChatConversationDto>({
      url: '/chat/conversations',
      method: 'POST',
      data: payload,
      actorScope: 'PERSONAL',
    }),
  getMessages: (conversationId: string) =>
    apiRequest<PagedResponse<ChatMessageDto>>({
      url: `/chat/conversations/${conversationId}/messages`,
      params: { page: 0, size: 50 },
      actorScope: 'PERSONAL',
    }),
  sendMessage: (conversationId: string, content: string) =>
    apiRequest<ChatMessageDto>({
      url: `/chat/conversations/${conversationId}/messages`,
      method: 'POST',
      data: { content },
      actorScope: 'PERSONAL',
    }),
  markRead: (conversationId: string) =>
    apiRequest<ChatConversationDto>({
      url: `/chat/conversations/${conversationId}/read`,
      method: 'PUT',
      actorScope: 'PERSONAL',
    }),
  getUnreadCount: () =>
    apiRequest<number>({ url: '/chat/unread-count', actorScope: 'PERSONAL' }),
};

export const shopApi = {
  getShops: (keyword = '', page = 0, size = 20) =>
    apiRequest<PagedResponse<ShopData>>({
      url: '/shops',
      params: { page, size, ...(keyword.trim() ? { keyword: keyword.trim() } : {}) },
    }),
  getShop: (shopId: string) => apiRequest<ShopData>({ url: `/shops/${shopId}` }),
};

export const reviewApi = {
  getSellerReviews: (sellerId: string, targetScope: 'PERSONAL' | 'SHOP') =>
    apiRequest<PagedResponse<ReviewItem>>({
      url: `/reviews/seller/${sellerId}`,
      params: { page: 0, size: 20, targetScope },
    }),
  getSellerRating: (sellerId: string, targetScope: 'PERSONAL' | 'SHOP') =>
    apiRequest<SellerRatingDto>({
      url: `/reviews/seller/${sellerId}/rating`,
      params: { targetScope },
    }),
};

export const uploadApi = {
  uploadImage: async (uri: string, folder = 'listings') => {
    const filename = uri.split('/').pop() || `photo-${Date.now()}.jpg`;
    const match = /\.(\w+)$/.exec(filename);
    const mimeType = match ? `image/${match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase()}` : 'image/jpeg';
    const form = new FormData();
    form.append('file', { uri, name: filename, type: mimeType } as unknown as Blob);
    form.append('folder', folder);
    return apiRequest<{ url: string; publicId?: string }>({
      url: '/upload/image',
      method: 'POST',
      data: form,
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};
