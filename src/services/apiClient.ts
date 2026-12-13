import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import { getApiBaseUrl } from './apiConfig';
import { useAuthStore, type ActorScope, type MobileUser } from '../stores/authStore';

declare module 'axios' {
  interface AxiosRequestConfig {
    actorScope?: ActorScope;
  }
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  timestamp?: string;
}

interface RetryConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let refreshPromise: Promise<string | null> | null = null;

export const apiClient = axios.create({
  // Tăng timeout lên 45s để xử lý tốt Render cold-start và phản hồi Trợ lý AI
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  config.baseURL = getApiBaseUrl();
  const { accessToken, scope } = useAuthStore.getState();
  if (accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  const resolvedScope = config.actorScope ?? scope ?? 'PERSONAL';
  config.headers['X-Actor-Scope'] = resolvedScope;
  return config;
});

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  const { refreshToken, logout, setAuth } = useAuthStore.getState();
  if (!refreshToken) return null;

  refreshPromise = (async () => {
    try {
      const res = await axios.post<
        ApiResponse<{
          accessToken: string;
          refreshToken: string;
          user: MobileUser;
        }>
      >(
        `${getApiBaseUrl()}/auth/refresh`,
        { refreshToken },
        { timeout: 15000 },
      );
      if (res.data?.success && res.data.data?.accessToken) {
        const auth = res.data.data;
        await setAuth(auth.user, auth.accessToken, auth.refreshToken);
        return auth.accessToken;
      }
      await logout();
      return null;
    } catch {
      await logout();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error?.config as RetryConfig | undefined;
    const status = error?.response?.status;
    if (
      status === 401 &&
      original &&
      !original._retry &&
      !original.url?.includes('/auth/login') &&
      !original.url?.includes('/auth/refresh')
    ) {
      original._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(original);
      }
    }
    return Promise.reject(error);
  },
);

export async function apiRequest<T>(config: AxiosRequestConfig): Promise<ApiResponse<T>> {
  const response = await apiClient.request<ApiResponse<T>>(config);
  return response.data;
}
