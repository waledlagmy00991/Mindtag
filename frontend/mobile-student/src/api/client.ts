import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { store } from '../store';
import { logout, setTokens } from '../store/authSlice';

const SERVER_URL_STORAGE_KEY = 'mindtag_server_url';
const DEFAULT_LAN_IP = '172.18.5.106';

// Auto-detect Expo host IP in dev; on standalone physical Android APK, default to LAN IP instead of emulator-only 10.0.2.2
const expoHost = Constants.expoConfig?.hostUri?.split(':')[0];
export const DEFAULT_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (__DEV__ && expoHost
    ? `http://${expoHost}:5000`
    : __DEV__ && Platform.OS === 'android'
    ? Device.isDevice
      ? `http://${DEFAULT_LAN_IP}:5000`
      : 'http://10.0.2.2:5000'
    : __DEV__
    ? 'http://localhost:5000'
    : 'https://api.mindtag.invalid');

export let BASE_URL = DEFAULT_BASE_URL;

export const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_BASE_URL;
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  if (!__DEV__ && !normalized.startsWith('https://')) {
    throw new Error('Production API URLs must use HTTPS.');
  }
  return normalized;
}

export async function setApiBaseUrl(rawUrl: string): Promise<string> {
  const normalized = normalizeServerUrl(rawUrl);
  BASE_URL = normalized;
  apiClient.defaults.baseURL = normalized;
  await SecureStore.setItemAsync(SERVER_URL_STORAGE_KEY, normalized);
  return normalized;
}

export async function resetApiBaseUrl(): Promise<string> {
  BASE_URL = DEFAULT_BASE_URL;
  apiClient.defaults.baseURL = DEFAULT_BASE_URL;
  await SecureStore.deleteItemAsync(SERVER_URL_STORAGE_KEY);
  return DEFAULT_BASE_URL;
}

export async function loadSavedApiBaseUrl(): Promise<string> {
  try {
    const saved = await SecureStore.getItemAsync(SERVER_URL_STORAGE_KEY);
    if (saved) {
      const normalized = normalizeServerUrl(saved);
      BASE_URL = normalized;
      apiClient.defaults.baseURL = normalized;
      return normalized;
    }
  } catch {
    // Ignore storage read errors and keep default BASE_URL
  }
  return BASE_URL;
}

apiClient.interceptors.request.use(
  async (config) => {
    const token = await SecureStore.getItemAsync('accessToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let isRefreshing = false;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (err: any) => void }> = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach(prom => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token as string);
    }
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const requestUrl = String(originalRequest?.url ?? '');
    const isAuthEndpoint = /\/auth\/(login|register|refresh|device-reset-request)(\?|$)/i.test(requestUrl);

    if (error.response?.status === 401 && !isAuthEndpoint && !originalRequest?._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then(token => {
          originalRequest.headers.Authorization = 'Bearer ' + token;
          return apiClient(originalRequest);
        }).catch(err => {
          return Promise.reject(err);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = await SecureStore.getItemAsync('refreshToken');

      try {
        if (!refreshToken) {
          throw new Error('No refresh token available.');
        }
        const { data } = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken });
        const payload = data?.data ?? data;
        const accessToken = payload?.accessToken;
        const newRefreshToken = payload?.refreshToken;
        if (!accessToken || !newRefreshToken) {
          throw new Error('Malformed refresh token response.');
        }
        
        await SecureStore.setItemAsync('accessToken', accessToken);
        await SecureStore.setItemAsync('refreshToken', newRefreshToken);
        
        store.dispatch(setTokens({ accessToken, refreshToken: newRefreshToken }));
        
        apiClient.defaults.headers.common['Authorization'] = 'Bearer ' + accessToken;
        processQueue(null, accessToken);
        
        originalRequest.headers.Authorization = 'Bearer ' + accessToken;
        return apiClient(originalRequest);
      } catch (err) {
        processQueue(err, null);
        const refreshFailedWithAuthError =
          !refreshToken || (axios.isAxiosError(err) && [400, 401, 403].includes(err.response?.status ?? 0));
        if (refreshFailedWithAuthError) {
          await Promise.all([
            SecureStore.deleteItemAsync('accessToken').catch(() => undefined),
            SecureStore.deleteItemAsync('refreshToken').catch(() => undefined),
          ]);
          delete apiClient.defaults.headers.common.Authorization;
          store.dispatch(logout());
        }
        return Promise.reject(err);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  }
);
