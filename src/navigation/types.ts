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
};
