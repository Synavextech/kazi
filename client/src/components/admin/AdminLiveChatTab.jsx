import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, MessageSquare, Send } from 'lucide-react';
import { api } from '../../lib/api';
import { wsClient } from '../../lib/wsClient';
import { StatusBadge } from '../common/StatusBadge';
import { EmptyState } from '../common/EmptyState';

export function AdminLiveChatTab({ onNotify }) {
  const [activeThreads, setActiveThreads] = useState([]);
  const [completedThreads, setCompletedThreads] = useState([]);
  const [selectedThread, setSelectedThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [replyText, setReplyText] = useState('');
  const [completing, setCompleting] = useState(false);
  const [typingState, setTypingState] = useState(null);
  const bottomRef = useRef(null);
  const selectedThreadRef = useRef(null);
  const onNotifyRef = useRef(onNotify);

  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  useEffect(() => {
    selectedThreadRef.current = selectedThread;
  }, [selectedThread]);

  const loadThreads = useCallback(async () => {
    try {
      const res = await api.get('/api/chat/admin/threads');
      setActiveThreads(res.active || []);
      setCompletedThreads(res.completed || []);
    } catch (err) {
      onNotifyRef.current?.('error', err.message);
    }
  }, []);

  async function selectThread(thread) {
    setSelectedThread(thread);
    setTypingState(null);
    try {
      const res = await api.get(`/api/chat/threads/${thread.id}/messages`);
      setMessages(res.messages || []);
      if (thread.source === 'redis') {
        wsClient.send('chat:join', { threadId: thread.id });
      }
    } catch (err) {
      onNotifyRef.current?.('error', err.message);
    }
  }

  useEffect(() => {
    loadThreads();

    const unsubUpdated = wsClient.on('chat:thread_updated', (payload) => {
      loadThreads();
      const activeId = selectedThreadRef.current?.id;
      if (payload?.message && activeId && activeId === payload.message.thread_id) {
        setMessages((prev) =>
          prev.some((m) => m.id === payload.message.id) ? prev : [...prev, payload.message]
        );
      }
    });

    const unsubCompleted = wsClient.on('chat:completed', (payload) => {
      loadThreads();
      const activeId = selectedThreadRef.current?.id;
      if (payload?.threadId && activeId === payload.threadId) {
        setTypingState(null);
        setSelectedThread((prev) => (prev ? { ...prev, status: 'completed', source: 'supabase' } : prev));
      }
    });

    const unsubTyping = wsClient.on('chat:typing', (payload) => {
      const activeId = selectedThreadRef.current?.id;
      if (payload?.threadId && activeId === payload.threadId && payload.senderRole !== 'admin') {
        setTypingState(payload.isTyping ? payload : null);
      }
    });

    const unsubStatus = wsClient.on('ws:status', ({ connected }) => {
      const current = selectedThreadRef.current;
      if (connected && current?.id && current.source === 'redis' && current.status !== 'completed') {
        wsClient.send('chat:join', { threadId: current.id });
      }
    });

    return () => {
      unsubUpdated();
      unsubCompleted();
      unsubTyping();
      unsubStatus();
    };
  }, [loadThreads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function handleSendReply(e) {
    e.preventDefault();
    if (!selectedThread || !replyText.trim()) return;
    try {
      const res = await api.post(`/api/chat/admin/threads/${selectedThread.id}/reply`, {
        body: replyText.trim()
      });
      setReplyText('');
      if (res.message) {
        setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      }
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function handleCompleteThread() {
    if (!selectedThread) return;
    const completionNote = window.prompt(
      'Enter a completion message for the user (this archives the resolved conversation):',
      'Your support request has been resolved and marked complete. Thank you for contacting HireMeToday!'
    );
    if (completionNote === null) return;

    setCompleting(true);
    try {
      const res = await api.post(`/api/chat/admin/threads/${selectedThread.id}/complete`, {
        completion_note: completionNote.trim()
      });
      onNotify('success', 'Conversation completed, archived, and user notified.');
      setSelectedThread({ ...res.thread, source: 'supabase' });
      const msgRes = await api.get(`/api/chat/threads/${selectedThread.id}/messages`);
      setMessages(msgRes.messages || []);
      await loadThreads();
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setCompleting(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left: Thread List (Live Redis + Completed Supabase Archive) */}
      <div className="card p-4 lg:col-span-4 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-primary">Active Live Threads ({activeThreads.length})</h2>
          <p className="text-[11px] text-muted">Active real-time support conversations</p>
        </div>

        <div className="space-y-2 max-h-[260px] overflow-y-auto">
          {activeThreads.length === 0 ? (
            <p className="text-xs text-muted">No open live chats right now.</p>
          ) : (
            activeThreads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectThread(t)}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  selectedThread?.id === t.id
                    ? 'border-teal bg-teal-soft/50'
                    : 'border-subtle bg-main hover:border-teal/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-bold text-primary">{t.visitor_name}</span>
                  <StatusBadge status={t.status} />
                </div>
                <div className="mt-0.5 truncate text-[11px] text-teal">{t.subject}</div>
                <div className="mt-1 truncate text-[11px] text-muted">{t.last_message}</div>
              </button>
            ))
          )}
        </div>

        <div className="border-t border-subtle pt-3">
          <h3 className="text-xs font-bold text-primary">Completed Conversations Archive ({completedThreads.length})</h3>
          <div className="mt-2 space-y-1.5 max-h-[220px] overflow-y-auto">
            {completedThreads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectThread(t)}
                className={`w-full rounded-lg border p-2.5 text-left transition ${
                  selectedThread?.id === t.id
                    ? 'border-teal bg-teal-soft/40'
                    : 'border-subtle bg-main hover:border-teal/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-primary">{t.visitor_name}</span>
                  <StatusBadge status="completed" />
                </div>
                <div className="truncate text-[11px] text-muted">{t.subject}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Conversation Pane */}
      <div className="card flex h-[560px] flex-col overflow-hidden lg:col-span-8">
        {!selectedThread ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <EmptyState
              icon={MessageSquare}
              title="Select a chat thread"
              description="Choose any live conversation on the left to reply in real time or mark it complete."
            />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle bg-main px-4 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-primary">{selectedThread.visitor_name}</span>
                  <StatusBadge status={selectedThread.status} />
                </div>
                <div className="text-[11px] text-muted">
                  {selectedThread.visitor_email || 'Guest visitor'} &bull; {selectedThread.subject}
                </div>
              </div>

              {selectedThread.status !== 'completed' && (
                <button
                  type="button"
                  disabled={completing}
                  onClick={handleCompleteThread}
                  className="btn-primary px-3 py-1.5 text-xs"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {completing ? 'Completing...' : 'Send Completion'}
                </button>
              )}
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {messages.map((m) => {
                const isAdmin = m.sender_role === 'admin';
                const isSystem = m.sender_role === 'system';

                if (isSystem) {
                  return (
                    <div key={m.id} className="rounded-lg border border-teal/30 bg-teal-soft px-3 py-2 text-center text-xs text-teal">
                      <strong>Completed:</strong> {m.body}
                    </div>
                  );
                }

                return (
                  <div key={m.id} className={`flex flex-col ${isAdmin ? 'items-end' : 'items-start'}`}>
                    <span className="mb-0.5 text-[10px] text-muted">
                      {m.sender_name} &bull; {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <div
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-xs ${
                        isAdmin
                          ? 'bg-teal text-white dark:text-[#121212] rounded-br-sm'
                          : 'border border-subtle bg-main text-primary rounded-bl-sm'
                      }`}
                    >
                      {m.body}
                    </div>
                  </div>
                );
              })}
              {typingState?.isTyping && typingState.threadId === selectedThread.id && (
                <div className="text-[11px] italic text-muted">
                  {typingState.senderName || selectedThread.visitor_name} is typing...
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {selectedThread.status !== 'completed' ? (
              <form onSubmit={handleSendReply} className="flex items-center gap-2 border-t border-subtle bg-main p-3">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write your reply to the user..."
                  className="input-field py-2 text-xs"
                />
                <button type="submit" disabled={!replyText.trim()} className="btn-secondary px-4 py-2 text-xs">
                  <Send className="h-3.5 w-3.5" />
                  Reply
                </button>
              </form>
            ) : (
              <div className="border-t border-subtle bg-main px-4 py-2.5 text-center text-xs text-muted">
                This conversation is completed and archived.
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
