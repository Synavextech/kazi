import { create } from 'zustand';
import { api } from '../lib/api';
import { wsClient } from '../lib/wsClient';

function getSavedThreadId() {
  try {
    return localStorage.getItem('hiremetoday_active_chat_thread') || null;
  } catch {
    return null;
  }
}

function saveThreadId(id) {
  try {
    if (id) localStorage.setItem('hiremetoday_active_chat_thread', id);
    else localStorage.removeItem('hiremetoday_active_chat_thread');
  } catch {}
}

export const useChatStore = create((set, get) => ({
  isOpen: false,
  activeThread: null,
  messages: [],
  completedNotice: null,
  typingState: null,
  unreadCount: 0,
  loading: false,
  error: null,

  openChat: () => {
    set({ isOpen: true, unreadCount: 0 });
    get().restoreActiveThread();
  },

  closeChat: () => set({ isOpen: false }),

  toggleChat: () => {
    const open = !get().isOpen;
    set({ isOpen: open, unreadCount: open ? 0 : get().unreadCount });
    if (open) get().restoreActiveThread();
  },

  restoreActiveThread: async () => {
    const savedId = get().activeThread?.id || getSavedThreadId();
    try {
      const qs = savedId ? `?threadId=${encodeURIComponent(savedId)}` : '';
      const res = await api.get(`/api/chat/my-threads${qs}`);
      const firstActive = (res.active || [])[0];
      if (firstActive) {
        saveThreadId(firstActive.id);
        set({ activeThread: firstActive, completedNotice: null });
        const msgRes = await api.get(`/api/chat/threads/${firstActive.id}/messages`);
        set({ messages: msgRes.messages || [] });
        wsClient.send('chat:join', { threadId: firstActive.id });
      }
    } catch {
      // Ignore if Redis not yet started
    }
  },

  startNewThread: async ({ visitor_name, visitor_email, subject, initial_message }) => {
    set({ loading: true, error: null, completedNotice: null });
    try {
      const data = await api.post('/api/chat/threads', {
        visitor_name,
        visitor_email,
        subject,
        initial_message
      });
      saveThreadId(data.thread.id);
      set({
        activeThread: data.thread,
        messages: data.messages || [],
        loading: false
      });
      wsClient.send('chat:join', { threadId: data.thread.id });
      return data.thread;
    } catch (err) {
      set({ loading: false, error: err.message });
      throw err;
    }
  },

  sendMessage: (body, visitorName) => {
    const thread = get().activeThread;
    if (!thread || !body.trim()) return;
    wsClient.send('chat:message', {
      threadId: thread.id,
      body: body.trim(),
      visitorName
    });
  },

  sendTyping: (isTyping, senderName) => {
    const thread = get().activeThread;
    if (!thread) return;
    wsClient.send('chat:typing', {
      threadId: thread.id,
      isTyping,
      senderName
    });
  },

  resetCompletedChat: () => {
    saveThreadId(null);
    set({ activeThread: null, messages: [], completedNotice: null, error: null });
  },

  // Real-time WebSocket event handlers
  handleJoined: (payload) => {
    if (!payload) return;
    const currentId = get().activeThread?.id;
    if (currentId && payload.threadId === currentId && payload.messages) {
      set({
        activeThread: payload.thread || get().activeThread,
        messages: payload.messages
      });
    }
  },

  handleIncomingMessage: (payload) => {
    const { thread, message } = payload || {};
    if (!message) return;
    const current = get().activeThread;
    if (!current || current.id !== message.thread_id) return;

    set((state) => {
      const exists = state.messages.some((m) => m.id === message.id);
      return {
        activeThread: thread || state.activeThread,
        messages: exists ? state.messages : [...state.messages, message],
        unreadCount: state.isOpen ? 0 : state.unreadCount + (message.sender_role === 'admin' ? 1 : 0)
      };
    });
  },

  handleTyping: (payload) => {
    if (!payload || payload.threadId !== get().activeThread?.id) return;
    set({ typingState: payload.isTyping ? payload : null });
  },

  handleThreadCompleted: (payload) => {
    const { thread, completionMessage } = payload || {};
    if (!thread || thread.id !== get().activeThread?.id) return;
    saveThreadId(null);
    set((state) => ({
      activeThread: { ...thread, status: 'completed' },
      messages: completionMessage
        ? [...state.messages, completionMessage]
        : state.messages,
      completedNotice: thread.completion_note || 'This conversation has been marked complete by our support team.'
    }));
  },

  handleChatError: (payload) => {
    const msg = payload?.message || 'Unable to send message right now. Please try again.';
    set({ error: msg });
  },

  rejoinActiveThreadOnReconnect: () => {
    const thread = get().activeThread;
    if (thread?.id && thread.status !== 'completed') {
      wsClient.send('chat:join', { threadId: thread.id });
    }
  }
}));
