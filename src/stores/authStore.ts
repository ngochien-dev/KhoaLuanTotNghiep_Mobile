import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type UserRole = 'USER' | 'SELLER' | 'ADMIN';
export type ActorScope = 'PERSONAL';

export interface MobileUser {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  phone?: string | null;
  role: UserRole;
  bio?: string | null;
  address?: string | null;
  ward?: string | null;
  city?: string | null;
  isVerified?: boolean;
  createdAt?: string;
}

const AUTH_STORAGE_KEY = 'techmarket_mobile_auth';

interface PersistedAuth {
  accessToken: string | null;
  refreshToken: string | null;
  user: MobileUser | null;
  scope: ActorScope;
}

interface AuthState {
  hydrated: boolean;
  isAuthenticated: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  user: MobileUser | null;
  scope: ActorScope;
  hydrate: () => Promise<void>;
  setAuth: (user: MobileUser, accessToken: string, refreshToken: string) => Promise<void>;
  updateUser: (partial: Partial<MobileUser>) => Promise<void>;
  setScope: (scope: ActorScope) => Promise<void>;
  logout: () => Promise<void>;
}

async function persist(data: PersistedAuth) {
  try {
    await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore persistence failure
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  hydrated: false,
  isAuthenticated: false,
  accessToken: null,
  refreshToken: null,
  user: null,
  scope: 'PERSONAL',

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedAuth>;
        if (parsed.accessToken && parsed.user) {
          set({
            hydrated: true,
            isAuthenticated: true,
            accessToken: parsed.accessToken,
            refreshToken: parsed.refreshToken ?? null,
            user: parsed.user,
            // Ứng dụng Mobile chỉ hoạt động ở chế độ Người dùng cá nhân (Quản trị & Cửa hàng dùng bản Web)
            scope: 'PERSONAL',
          });
          return;
        }
      }
    } catch {
      // Ignore parse error
    }
    set({ hydrated: true });
  },

  setAuth: async (user, accessToken, refreshToken) => {
    const next: PersistedAuth = {
      user,
      accessToken,
      refreshToken,
      scope: 'PERSONAL',
    };
    set({
      isAuthenticated: true,
      user,
      accessToken,
      refreshToken,
      scope: 'PERSONAL',
    });
    await persist(next);
  },

  updateUser: async (partial) => {
    const state = get();
    if (!state.user) return;
    const nextUser = { ...state.user, ...partial };
    set({ user: nextUser });
    await persist({
      user: nextUser,
      accessToken: state.accessToken,
      refreshToken: state.refreshToken,
      scope: state.scope,
    });
  },

  setScope: async (scope) => {
    const state = get();
    set({ scope });
    if (state.isAuthenticated) {
      await persist({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        scope,
      });
    }
  },

  logout: async () => {
    set({
      isAuthenticated: false,
      user: null,
      accessToken: null,
      refreshToken: null,
      scope: 'PERSONAL',
    });
    try {
      await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // Ignore
    }
  },
}));
