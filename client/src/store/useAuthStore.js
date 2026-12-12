import { create } from 'zustand';
import { api } from '../lib/api';
import { wsClient } from '../lib/wsClient';
import { useChatStore } from './useChatStore';
import { useDashboardStore } from './useDashboardStore';
import { useNotificationStore } from './useNotificationStore';

export const useAuthStore = create((set) => ({
  user: null,
  authenticated: false,
  initialized: false,
  loading: false,
  error: null,

  checkAuth: async () => {
    set({ loading: true, error: null });
    try {
      const data = await api.get('/api/auth/me');
      set({
        user: data.user || null,
        authenticated: Boolean(data.authenticated && data.user),
        initialized: true,
        loading: false
      });
    } catch (err) {
      set({
        user: null,
        authenticated: false,
        initialized: true,
        loading: false,
        error: err.message
      });
    }
  },

  login: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const data = await api.post('/api/auth/login', { email, password });
      set({
        user: data.user,
        authenticated: true,
        loading: false,
        error: null
      });
      // Reconnect WebSocket so uWS upgrades with the authenticated session cookie
      wsClient.reconnect();
      return data.user;
    } catch (err) {
      set({ loading: false, error: err.message });
      throw err;
    }
  },

  register: async (formDataOrPayload) => {
    set({ loading: true, error: null });
    try {
      const data = await api.post('/api/auth/register', formDataOrPayload);
      set({
        user: data.user,
        authenticated: true,
        loading: false,
        error: null
      });
      wsClient.reconnect();
      return data.user;
    } catch (err) {
      set({ loading: false, error: err.message });
      throw err;
    }
  },

  logout: async () => {
    try {
      await api.post('/api/auth/logout');
    } finally {
      set({ user: null, authenticated: false, error: null });
      useChatStore.getState().resetCompletedChat();
      useDashboardStore.getState().reset();
      useNotificationStore.getState().reset();
      wsClient.reconnect();
    }
  },

  clearError: () => set({ error: null }),

  setUser: (user) => set({ user, authenticated: Boolean(user) }),

  refreshProfile: async () => {
    try {
      const data = await api.get('/api/profile');
      if (data.profile) {
        set({ user: data.profile, authenticated: true });
      }
    } catch {
      // Ignore if logged out
    }
  }
}));
