import { NativeModules } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_URL_STORAGE_KEY = 'techmarket_mobile_api_url';

function detectMetroLanApiUrl(): string | null {
  try {
    const scriptUrl = (NativeModules as { SourceCode?: { scriptURL?: string } })?.SourceCode
      ?.scriptURL;
    if (!scriptUrl) return null;
    const match = scriptUrl.match(/^https?:\/\/([^/:]+)(?::\d+)?/i);
    const host = match?.[1];
    if (!host || host === 'localhost' || host === '127.0.0.1') return null;
    return `http://${host}:8080/api`;
  } catch {
    return null;
  }
}

// Địa chỉ Backend triển khai mặc định trên Render (dùng cho bản build APK)
export const DEPLOYED_API_BASE_URL = 'https://techmarket-api-phup.onrender.com/api';

export const DEFAULT_API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL?.trim() ||
  detectMetroLanApiUrl() ||
  DEPLOYED_API_BASE_URL
).replace(/\/+$/, '');

let currentApiBaseUrl = DEFAULT_API_BASE_URL;

export function getApiBaseUrl(): string {
  return currentApiBaseUrl;
}

export function normalizeApiUrl(raw: string): string {
  let url = raw.trim().replace(/\/+$/, '');
  if (!url) return DEFAULT_API_BASE_URL;
  if (!/^https?:\/\//i.test(url)) {
    url = `http://${url}`;
  }
  if (!url.endsWith('/api')) {
    url = `${url}/api`;
  }
  return url;
}

export async function hydrateApiBaseUrl(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(API_URL_STORAGE_KEY);
    if (saved && saved.trim()) {
      currentApiBaseUrl = normalizeApiUrl(saved);
    } else {
      currentApiBaseUrl = DEFAULT_API_BASE_URL;
    }
  } catch {
    currentApiBaseUrl = DEFAULT_API_BASE_URL;
  }
  return currentApiBaseUrl;
}

export async function saveApiBaseUrl(raw: string): Promise<string> {
  const normalized = normalizeApiUrl(raw);
  currentApiBaseUrl = normalized;
  await AsyncStorage.setItem(API_URL_STORAGE_KEY, normalized);
  return normalized;
}

export async function resetApiBaseUrl(): Promise<string> {
  currentApiBaseUrl = DEFAULT_API_BASE_URL;
  await AsyncStorage.removeItem(API_URL_STORAGE_KEY);
  return currentApiBaseUrl;
}
