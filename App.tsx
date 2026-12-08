import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { hydrateApiBaseUrl } from './src/services/apiConfig';
import { useAuthStore } from './src/stores/authStore';
import { usePcBuilderStore } from './src/stores/pcBuilderStore';
import type { MainTabParamList, RootStackParamList } from './src/navigation/types';
import { colors } from './src/theme';

import HomeScreen from './src/screens/HomeScreen';
import AiAssistantScreen from './src/screens/AiAssistantScreen';
import PcBuilderScreen from './src/screens/PcBuilderScreen';
import CommunityScreen from './src/screens/CommunityScreen';
import CommunityThreadScreen from './src/screens/CommunityThreadScreen';
import CartScreen from './src/screens/CartScreen';
import AccountScreen from './src/screens/AccountScreen';
import ListingDetailScreen from './src/screens/ListingDetailScreen';
import AuthScreen from './src/screens/AuthScreen';
import OrdersScreen from './src/screens/OrdersScreen';
import FavoritesScreen from './src/screens/FavoritesScreen';
import AddressesScreen from './src/screens/AddressesScreen';
import CompareScreen from './src/screens/CompareScreen';
import NotificationsScreen from './src/screens/NotificationsScreen';
import ChatListScreen from './src/screens/ChatListScreen';
import ChatRoomScreen from './src/screens/ChatRoomScreen';
import CreateListingScreen from './src/screens/CreateListingScreen';
import MyListingsScreen from './src/screens/MyListingsScreen';
import ShopDetailScreen from './src/screens/ShopDetailScreen';
import ShopsScreen from './src/screens/ShopsScreen';
import UserProfileScreen from './src/screens/UserProfileScreen';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 20_000,
    },
  },
});

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function MainTabs() {
  const insets = useSafeAreaInsets();
  const rootNav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomPad = Math.max(8, insets.bottom);
  const tabBarHeight = 58 + bottomPad;

  return (
    <View style={{ flex: 1 }}>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.muted,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            height: tabBarHeight,
            paddingBottom: bottomPad,
            paddingTop: 6,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '600',
          },
          tabBarIcon: ({ focused, color, size }) => {
            let iconName: keyof typeof Ionicons.glyphMap = 'home-outline';
            if (route.name === 'HomeTab') {
              iconName = focused ? 'home' : 'home-outline';
            } else if (route.name === 'PcBuilderTab') {
              iconName = focused ? 'hardware-chip' : 'hardware-chip-outline';
            } else if (route.name === 'CommunityTab') {
              iconName = focused ? 'chatbubbles' : 'chatbubbles-outline';
            } else if (route.name === 'AccountTab') {
              iconName = focused ? 'person' : 'person-outline';
            }
            return <Ionicons name={iconName} size={size} color={color} />;
          },
        })}
      >
        <Tab.Screen name="HomeTab" component={HomeScreen} options={{ title: 'Trang chủ' }} />
        <Tab.Screen name="PcBuilderTab" component={PcBuilderScreen} options={{ title: 'Build PC' }} />
        <Tab.Screen name="CommunityTab" component={CommunityScreen} options={{ title: 'Cộng đồng' }} />
        <Tab.Screen name="AccountTab" component={AccountScreen} options={{ title: 'Tài khoản' }} />
      </Tab.Navigator>

      {/* Nút nổi Trợ lý AI ở góc dưới phải (đồng bộ trải nghiệm với nút nổi Mortal trên Web) */}
      <TouchableOpacity
        activeOpacity={0.88}
        accessibilityLabel="Mở Trợ lý AI"
        onPress={() => rootNav.navigate('AiAssistant')}
        style={[styles.floatingAiBtn, { bottom: tabBarHeight + 14 }]}
      >
        <Ionicons name="sparkles" size={18} color={colors.lavenderText} />
        <Text style={styles.floatingAiText}>AI</Text>
      </TouchableOpacity>
    </View>
  );
}

function AppContent() {
  const [ready, setReady] = useState(false);
  const hydrateAuth = useAuthStore((s) => s.hydrate);
  const hydrateBuilder = usePcBuilderStore((s) => s.hydrate);

  useEffect(() => {
    void (async () => {
      await Promise.all([hydrateApiBaseUrl(), hydrateAuth(), hydrateBuilder()]);
      setReady(true);
    })();
  }, [hydrateAuth, hydrateBuilder]);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <StatusBar style="dark" />
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="MainTabs" component={MainTabs} />
        <Stack.Screen
          name="AiAssistant"
          component={AiAssistantScreen}
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="ListingDetail" component={ListingDetailScreen} />
        <Stack.Screen name="CommunityThread" component={CommunityThreadScreen} />
        <Stack.Screen name="Cart" component={CartScreen} />
        <Stack.Screen name="Auth" component={AuthScreen} />
        <Stack.Screen name="Orders" component={OrdersScreen} />
        <Stack.Screen name="Favorites" component={FavoritesScreen} />
        <Stack.Screen name="Addresses" component={AddressesScreen} />
        <Stack.Screen name="Compare" component={CompareScreen} />
        <Stack.Screen name="Notifications" component={NotificationsScreen} />
        <Stack.Screen name="ChatList" component={ChatListScreen} />
        <Stack.Screen name="ChatRoom" component={ChatRoomScreen} />
        <Stack.Screen name="CreateListing" component={CreateListingScreen} />
        <Stack.Screen name="MyListings" component={MyListingsScreen} />
        <Stack.Screen name="ShopDetail" component={ShopDetailScreen} />
        <Stack.Screen name="Shops" component={ShopsScreen} />
        <Stack.Screen name="UserProfile" component={UserProfileScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AppContent />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  floatingAiBtn: {
    position: 'absolute',
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: '#e2daf6',
    borderWidth: 1,
    borderColor: '#c4b7d7',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 6,
  },
  floatingAiText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.lavenderText,
  },
});
