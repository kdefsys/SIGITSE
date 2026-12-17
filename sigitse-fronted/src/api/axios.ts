import axios from 'axios';
import {
  AUTH_EXPIRED_EVENT,
  clearLegacyLocalSession,
  clearStoredSession,
  getSessionStorage,
  TOKEN_STORAGE_KEY,
} from '../context/auth-storage';

const configuredApiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.DEV ? 'http://localhost:3000' : undefined);

if (!configuredApiBaseUrl) {
  throw new Error('VITE_API_BASE_URL must be configured for this deployment.');
}

const parsedApiBaseUrl = new URL(configuredApiBaseUrl, window.location.origin);
const isLoopback =
  parsedApiBaseUrl.hostname === 'localhost' ||
  parsedApiBaseUrl.hostname === '127.0.0.1' ||
  parsedApiBaseUrl.hostname === '[::1]';

const allowInsecureLoopback =
  import.meta.env.DEV &&
  isLoopback &&
  parsedApiBaseUrl.protocol === 'http:';

if (parsedApiBaseUrl.protocol !== 'https:' && !allowInsecureLoopback) {
  throw new Error('The API must use HTTPS except for loopback development URLs.');
}

const api = axios.create({
  baseURL: configuredApiBaseUrl,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
  },
});

api.interceptors.request.use((config) => {
  const token = getSessionStorage().getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const requestUrl = error.config?.url ?? '';
      const isAuthEndpoint =
        requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');
      if (!isAuthEndpoint) {
        clearStoredSession(getSessionStorage());
        clearLegacyLocalSession();
        window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
      }
    }
    return Promise.reject(error);
  },
);

export default api;
