import axios from 'axios';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api';

let mobileToken: string | null = null;

export function setMobileToken(token: string | null) {
  mobileToken = token;
}

export const mobileApi = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

mobileApi.interceptors.request.use((config) => {
  if (mobileToken) {
    config.headers.Authorization = `Bearer ${mobileToken}`;
  }
  return config;
});
