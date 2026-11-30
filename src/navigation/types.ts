import type { NavigatorScreenParams } from '@react-navigation/native';

export type MainTabParamList = {
  HomeTab: undefined;
  AiTab: { initialPrompt?: string; viewedListingId?: string } | undefined;
  PcBuilderTab: undefined;
  CommunityTab: undefined;
  AccountTab: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  ListingDetail: { listingId: string };
  CommunityThread: { postId: string };
  Cart: undefined;
  Auth: { initialMode?: 'login' | 'register' } | undefined;
  Orders: undefined;
  Favorites: undefined;
  Addresses: undefined;
  Compare: undefined;
  Notifications: undefined;
  ChatList: undefined;
  ChatRoom: {
    conversationId?: string;
    partnerId?: string;
    partnerScope?: 'PERSONAL' | 'SHOP';
    listingId?: string;
    partnerName?: string;
  };
  CreateListing: { defaultScope?: 'PERSONAL' | 'SHOP' } | undefined;
  MyListings: { scope?: 'PERSONAL' | 'SHOP' } | undefined;
  ShopDetail: { shopId: string };
  Shops: undefined;
  UserProfile: { userId: string };
  SellerCenter: undefined;
};
