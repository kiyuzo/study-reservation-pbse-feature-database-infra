import React, { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { sendAiChat, type AiChatAction } from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  MessageSquare,
  Send,
  X,
  Minus,
  Bot,
  ArrowRight,
  Sparkles
} from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources?: string[];
  actions?: AiChatAction[];
  error?: boolean;
}

const SUGGESTED_PROMPTS = [
  'Which study rooms are available?',
  'What are my active reservations?',
  'What is the 15-minute check-in rule?',
  'Find research books on AI in healthcare'
];

export const AiChatbot: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hi${user ? ` ${user.name}` : ''}! I am the Library AI Assistant. Ask me about study room availability, your reservations, library rules, or research materials.`
    }
  ]);

  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && !minimized && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open, minimized, loading]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await sendAiChat(trimmed, location.pathname);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          sources: res.sources,
          actions: res.actions
        }
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach the AI assistant.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: `Sorry, I could not complete that request: ${msg}`,
          error: true
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setMinimized(false);
        }}
        aria-label="Open AI Library Assistant"
        style={{
          position: 'fixed',
          right: '20px',
          bottom: '20px',
          zIndex: 900,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          padding: '10px 16px',
          borderRadius: '9999px',
          border: '1px solid #1e293b',
          background: '#0f172a',
          color: '#ffffff',
          fontWeight: 600,
          fontSize: '0.86rem',
          boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.35)',
          cursor: 'pointer'
        }}
      >
        <MessageSquare size={17} />
        <span>AI Assistant</span>
      </button>
    );
  }

  return (
    <section
      aria-label="AI Library Assistant"
      style={{
        position: 'fixed',
        right: '16px',
        bottom: '16px',
        zIndex: 950,
        width: 'min(390px, calc(100vw - 32px))',
        height: minimized ? 'auto' : 'min(540px, calc(100vh - 96px))',
        display: 'flex',
        flexDirection: 'column',
        background: '#ffffff',
        border: '1px solid var(--border-strong, #cbd5e1)',
        borderRadius: '14px',
        boxShadow: '0 20px 45px -10px rgba(15, 23, 42, 0.25)',
        overflow: 'hidden'
      }}
    >
      {/* Header */}
      <div
        style={{
          background: '#0f172a',
          color: '#ffffff',
          padding: '12px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              background: 'rgba(255,255,255,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Bot size={18} color="#fbbf24" />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', lineHeight: 1.2 }}>
              Library AI Assistant
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.72rem', color: '#cbd5e1' }}>
              <span
                style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: '#10b981',
                  display: 'inline-block'
                }}
              />
              <span>Library policies via MCP and live portal data</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            onClick={() => setMinimized((m) => !m)}
            aria-label={minimized ? 'Expand chat' : 'Minimize chat'}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#cbd5e1',
              padding: '4px',
              cursor: 'pointer',
              borderRadius: '6px'
            }}
          >
            <Minus size={16} />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close chat"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#cbd5e1',
              padding: '4px',
              cursor: 'pointer',
              borderRadius: '6px'
            }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {!minimized && (
        <>
          {/* Conversation History */}
          <div
            ref={listRef}
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              background: '#f8fafc'
            }}
          >
            {messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <div
                  key={m.id}
                  style={{
                    alignSelf: isUser ? 'flex-end' : 'flex-start',
                    maxWidth: '88%',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px'
                  }}
                >
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: isUser ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                      background: isUser ? '#0f172a' : m.error ? '#fef2f2' : '#ffffff',
                      color: isUser ? '#ffffff' : m.error ? '#b91c1c' : '#0f172a',
                      border: isUser ? 'none' : m.error ? '1px solid #fecaca' : '1px solid #e2e8f0',
                      fontSize: '0.84rem',
                      lineHeight: 1.5,
                      whiteSpace: 'pre-wrap'
                    }}
                  >
                    {m.text}
                  </div>

                  {m.actions && m.actions.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {m.actions.map((act) => (
                        <button
                          key={act.to}
                          type="button"
                          onClick={() => navigate(act.to)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.76rem',
                            fontWeight: 600,
                            padding: '5px 10px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#1d4ed8',
                            cursor: 'pointer'
                          }}
                        >
                          {act.label}
                          <ArrowRight size={12} />
                        </button>
                      ))}
                    </div>
                  )}

                  {m.sources && m.sources.length > 0 && (
                    <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                      Sources: {m.sources.join(' | ')}
                    </div>
                  )}
                </div>
              );
            })}

            {loading && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '8px 12px',
                  borderRadius: '10px',
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  fontSize: '0.82rem',
                  color: '#64748b'
                }}
              >
                Assistant is checking library data...
              </div>
            )}

            {/* Suggested prompts for first-time users */}
            {messages.length === 1 && !loading && (
              <div style={{ marginTop: '4px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    color: '#64748b',
                    marginBottom: '6px'
                  }}
                >
                  <Sparkles size={12} />
                  <span>Suggested prompts</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      style={{
                        textAlign: 'left',
                        padding: '7px 10px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#334155',
                        fontSize: '0.8rem',
                        cursor: 'pointer'
                      }}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            style={{
              display: 'flex',
              gap: '8px',
              padding: '10px 12px',
              borderTop: '1px solid #e2e8f0',
              background: '#ffffff'
            }}
          >
            <input
              type="text"
              maxLength={500}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about rooms, rules, or research..."
              aria-label="Chat message"
              style={{
                flex: 1,
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '8px 10px',
                fontSize: '0.85rem',
                outline: 'none'
              }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="btn btn-primary btn-sm"
              style={{ padding: '8px 12px' }}
            >
              <Send size={15} />
            </button>
          </form>
        </>
      )}
    </section>
  );
};
