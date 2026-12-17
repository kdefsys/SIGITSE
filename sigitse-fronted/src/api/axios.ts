import axios from 'axios';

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
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export default api;
