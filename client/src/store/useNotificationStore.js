import { create } from 'zustand';
import { api } from '../lib/api';
import { wsClient } from '../lib/wsClient';

export const useNotificationStore = create((set, get) => ({
  notifications: [],
  unreadCount: 0,
  profileCompleteness: null,
  pendingDrafts: [],
  loading: false,

  fetchNotifications: async () => {
    set({ loading: true });
    try {
      const data = await api.get('/api/notifications');
      set({
        notifications: data.notifications || [],
        unreadCount: Number(data.unreadCount || 0),
        profileCompleteness: data.profileCompleteness || null,
        pendingDrafts: data.pendingDrafts || [],
        loading: false
      });
    } catch {
      set({ loading: false });
    }
  },

  markRead: async (id) => {
    if (!id) return;
    set((state) => {
      let decremented = false;
      const notifications = state.notifications.map((n) => {
        if (n.id === id && !n.is_read) {
          decremented = true;
          return { ...n, is_read: true, read_at: new Date().toISOString() };
        }
        return n;
      });
      return {
        notifications,
        unreadCount: decremented ? Math.max(0, state.unreadCount - 1) : state.unreadCount
      };
    });
    try {
      await api.patch(`/api/notifications/${id}/read`);
    } catch {
      // Ignore network hiccup
    }
  },

  markAllRead: async () => {
    set((state) => ({
      notifications: state.notifications.map((n) => ({
        ...n,
        is_read: true,
        read_at: n.read_at || new Date().toISOString()
      })),
      unreadCount: 0
    }));
    try {
      await api.patch('/api/notifications/read-all');
    } catch {
      // Ignore network hiccup
    }
  },

  handleIncomingNotification: (payload) => {
    const incoming = payload?.notification;
    if (!incoming) return;
    set((state) => {
      const exists = incoming.id && state.notifications.some((n) => n.id === incoming.id);
      if (exists) return state;
      return {
        notifications: [incoming, ...state.notifications].slice(0, 40),
        unreadCount: state.unreadCount + (incoming.is_read ? 0 : 1)
      };
    });
  },

  saveDraft: async (job, formState) => {
    if (!job?.id) return null;
    const payload = {
      job_id: job.id,
      job_title: job.title,
      job_location: job.location,
      deadline: job.deadline || null,
      academic_qualification: formState.academic_qualification || '',
      qualifications_summary: formState.qualifications_summary || '',
      attached_profile_doc_paths: formState.attached_profile_doc_paths || []
    };

    // Real-time background save over uWebSockets.js + REST persistence
    wsClient.send('application:draft_save', payload);
    try {
      const res = await api.put(`/api/applications/drafts/${job.id}`, payload);
      if (res.draft) {
        set((state) => ({
          pendingDrafts: [
            res.draft,
            ...state.pendingDrafts.filter((d) => d.job_id !== job.id)
          ]
        }));
      }
      return res.draft || null;
    } catch {
      return null;
    }
  },

  discardDraft: async (jobId) => {
    if (!jobId) return;
    set((state) => ({
      pendingDrafts: state.pendingDrafts.filter((d) => d.job_id !== jobId)
    }));
    try {
      await api.delete(`/api/applications/drafts/${jobId}`);
    } catch {
      // Ignore network hiccup
    }
  },

  reset: () => {
    set({
      notifications: [],
      unreadCount: 0,
      profileCompleteness: null,
      pendingDrafts: [],
      loading: false
    });
  }
}));
