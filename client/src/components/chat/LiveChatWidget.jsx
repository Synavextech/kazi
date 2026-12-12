import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, MessageSquare, RotateCcw, Send, X } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';

export function LiveChatWidget() {
  const { user, authenticated } = useAuthStore();
  const {
    isOpen,
    activeThread,
    messages,
    completedNotice,
    typingState,
    unreadCount,
    loading,
    error,
    toggleChat,
    closeChat,
    startNewThread,
    sendMessage,
    sendTyping,
    resetCompletedChat
  } = useChatStore();

  const [visitorName, setVisitorName] = useState('');
  const [visitorEmail, setVisitorEmail] = useState('');
  const [subject, setSubject] = useState('Job & Placement Support');
  const [draft, setDraft] = useState('');

  const bottomRef = useRef(null);
  const typingTimerRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen, completedNotice]);

  async function handleStart(e) {
    e.preventDefault();
    if (!draft.trim()) return;
    try {
      await startNewThread({
        visitor_name: authenticated ? user.full_name : visitorName.trim() || 'Platform Visitor',
        visitor_email: authenticated ? user.email : visitorEmail.trim(),
        subject: subject.trim() || 'Platform Support',
        initial_message: draft.trim()
      });
      setDraft('');
    } catch {}
  }

  function handleSend(e) {
    e.preventDefault();
    if (!draft.trim() || !activeThread || activeThread.status === 'completed') return;
    sendMessage(draft.trim(), authenticated ? user.full_name : visitorName || 'Visitor');
    sendTyping(false, authenticated ? user.full_name : visitorName || 'Visitor');
    setDraft('');
  }

  function handleDraftChange(val) {
    setDraft(val);
    if (activeThread && activeThread.status !== 'completed') {
      sendTyping(true, authenticated ? user.full_name : visitorName || 'Visitor');
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => {
        sendTyping(false, authenticated ? user.full_name : visitorName || 'Visitor');
      }, 1400);
    }
  }

  const isCompleted = activeThread?.status === 'completed' || Boolean(completedNotice);

  return (
    <div className="fixed bottom-4 right-4 z-50">
      {isOpen && (
        <div className="mb-3 flex h-[470px] max-h-[calc(100vh-7rem)] w-[calc(100vw-2rem)] sm:w-[375px] flex-col overflow-hidden rounded-2xl border border-subtle bg-main shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between bg-teal px-4 py-3 text-white dark:text-[#121212]">
            <div>
              <div className="text-sm font-bold leading-tight">HireMeToday Live Support</div>
              <div className="text-[11px] opacity-90">
                {activeThread
                  ? isCompleted
                    ? 'Thread completed & archived'
                    : 'Connected to Recruitment Admin'
                  : 'Real-time assistance for candidates & employers'}
              </div>
            </div>
            <button
              type="button"
              onClick={closeChat}
              className="rounded-lg p-1 hover:bg-black/15 transition"
              aria-label="Close live chat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          {!activeThread ? (
            <form onSubmit={handleStart} className="flex flex-1 flex-col justify-between gap-3 p-4 overflow-y-auto">
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-muted">
                  Start a live conversation with our admin support team regarding job applications,
                  interviews, KYC verification, or hiring experts.
                </p>

                {!authenticated && (
                  <>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-muted">Your Name *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={visitorName}
                        onChange={(e) => setVisitorName(e.target.value)}
                        placeholder="Full name"
                        className="input-field py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-muted">Email Address</label>
                      <input
                        type="email"
                        value={visitorEmail}
                        onChange={(e) => setVisitorEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="input-field py-2 text-xs"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-muted">Topic</label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="input-field py-2 text-xs"
                  >
                    <option value="Job & Placement Support">Job &amp; Placement Support</option>
                    <option value="Interview & Documents">Interview &amp; Documents</option>
                    <option value="Profile & KYC Verification">Profile &amp; KYC Verification</option>
                    <option value="Passport & Visa Hub">Passport &amp; Visa Hub</option>
                    <option value="Find an Expert / Hiring">Find an Expert / Hiring</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-muted">Message *</label>
                  <textarea
                    required
                    rows={3}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="How can our team assist you today?"
                    className="input-field py-2 text-xs resize-none"
                  />
                </div>

                {error && (
                  <p className="rounded-lg bg-coral-soft px-3 py-2 text-[11px] text-coral">{error}</p>
                )}
              </div>

              <button type="submit" disabled={loading} className="btn-primary w-full py-2 text-xs">
                <Send className="h-3.5 w-3.5" />
                {loading ? 'Starting Chat...' : 'Start Live Chat'}
              </button>
            </form>
          ) : (
            <>
              <div className="flex-1 space-y-2.5 overflow-y-auto bg-surface/50 p-3.5">
                {messages.map((msg) => {
                  const isSystem = msg.sender_role === 'system';
                  const isMine = msg.sender_role === 'user';

                  if (isSystem) {
                    return (
                      <div
                        key={msg.id}
                        className="rounded-lg border border-teal/30 bg-teal-soft px-3 py-2 text-center text-[11px] text-teal"
                      >
                        <div className="inline-flex items-center gap-1 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Support Completion
                        </div>
                        <p className="mt-0.5 text-primary">{msg.body}</p>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                      <span className="mb-0.5 px-1 text-[10px] text-muted">
                        {msg.sender_name} &bull; {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                          isMine
                            ? 'bg-teal text-white dark:text-[#121212] rounded-br-sm'
                            : 'border border-subtle bg-main text-primary rounded-bl-sm'
                        }`}
                      >
                        {msg.body}
                      </div>
                    </div>
                  );
                })}

                {typingState?.isTyping && typingState.senderRole === 'admin' && (
                  <div className="text-[11px] italic text-muted">
                    {typingState.senderName || 'Support Admin'} is typing...
                  </div>
                )}

                {error && (
                  <div className="rounded-lg border border-coral/40 bg-coral-soft px-3 py-2 text-[11px] text-coral">
                    {error}
                  </div>
                )}

                <div ref={bottomRef} />
              </div>

              {isCompleted ? (
                <div className="border-t border-subtle bg-main p-3 text-center">
                  <p className="text-[11px] text-muted">
                    This chat thread has been completed and saved by Admin.
                  </p>
                  <button
                    type="button"
                    onClick={resetCompletedChat}
                    className="btn-outline mt-2 w-full py-1.5 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Start a New Conversation
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-subtle bg-main p-2.5">
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => handleDraftChange(e.target.value)}
                    placeholder="Type a message..."
                    className="input-field py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-coral text-white hover:opacity-90 disabled:opacity-40 transition"
                    aria-label="Send message"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      )}

      {/* Floating Bottom-Right Launcher */}
      <button
        type="button"
        onClick={toggleChat}
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-coral p-3.5 text-white shadow-lg hover:scale-105 active:scale-95 transition"
        aria-label="Open LiveChat support"
      >
        {isOpen ? <X className="h-5 w-5" /> : <MessageSquare className="h-5 w-5" />}
        {unreadCount > 0 && !isOpen && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-teal px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>
    </div>
  );
}
