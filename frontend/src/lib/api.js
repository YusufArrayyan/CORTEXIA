import axios from 'axios';

const backendUrl = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8001';

export const api = axios.create({
  baseURL: `${backendUrl.replace(/\/+$/, '')}/api`,
});

api.interceptors.request.use(config => {
  const token = sessionStorage.getItem('cortexia-token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const message = error => {
  const detail = error.response?.data?.detail;
  if (typeof detail === 'string') {
    return detail;
  }
  if (Array.isArray(detail)) {
    return 'Periksa kembali isian formulir.';
  }
  return error.message || 'Terjadi kesalahan. Silakan coba lagi.';
};

export const dateLabel = value =>
  new Date(value).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
