import axios from 'axios';
import useAuthStore from '../store/authStore';

// For local dev, Vite proxy handles `/api` and strips it. 
// For production, the backend and frontend are on the same server, and the backend routes do NOT have an `/api` prefix.
export const apiClient = axios.create({
  baseURL: import.meta.env.PROD ? '' : '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().accessToken;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let isRefreshing = false;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (err: unknown) => void }> = [];

const processQueue = (error: unknown, token: string | null = null) => {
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
    if (error.response?.status === 401 && !isAuthEndpoint && !originalRequest._retry) {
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

      const refreshToken = useAuthStore.getState().refreshToken;

      try {
        if (!refreshToken) throw new Error('No refresh token is available.');
        const refreshUrl = import.meta.env.PROD ? '/auth/refresh' : '/api/auth/refresh';
        const { data } = await axios.post(refreshUrl, { refreshToken });
        const payload = data?.data ?? data;
        const nextAccessToken = payload?.accessToken;
        const nextRefreshToken = payload?.refreshToken;
        if (!nextAccessToken || !nextRefreshToken) {
          throw new Error('Malformed refresh token response.');
        }
        useAuthStore.getState().setTokens(nextAccessToken, nextRefreshToken);
        apiClient.defaults.headers.common['Authorization'] = 'Bearer ' + nextAccessToken;
        processQueue(null, nextAccessToken);
        
        originalRequest.headers.Authorization = 'Bearer ' + nextAccessToken;
        return apiClient(originalRequest);
      } catch (err) {
        processQueue(err, null);
        const refreshFailedWithAuthError = axios.isAxiosError(err) && [400, 401, 403].includes(err.response?.status ?? 0);
        if (refreshFailedWithAuthError) useAuthStore.getState().logout();
        return Promise.reject(err);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  }
);
