import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { AccountRole } from '../api/client';
import {
  BookOpen,
  GraduationCap,
  User,
  ShieldAlert,
  ShieldCheck,
  Mail,
  Lock,
  UserCircle,
  ArrowRight,
  AlertCircle
} from 'lucide-react';

const ROLE_OPTIONS: {
  value: AccountRole;
  label: string;
  hint: string;
  icon: React.ReactNode;
  color: string;
}[] = [
  { value: 'student-a', label: 'Student A', hint: 'Full student access – book, cancel, check in', icon: <GraduationCap size={18} />, color: '#2563eb' },
  { value: 'student-b', label: 'Student B', hint: 'Student – book and cancel', icon: <User size={18} />, color: '#7c3aed' },
  { value: 'student-limited', label: 'Student Limited', hint: 'Read-only – can only browse rooms', icon: <ShieldAlert size={18} />, color: '#d97706' },
  { value: 'staff-admin', label: 'Library Staff', hint: 'Admin – manage all reservations & audit logs', icon: <ShieldCheck size={18} />, color: '#059669' }
];

const inputWrap: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  border: '1px solid #cbd5e1',
  borderRadius: '10px',
  padding: '0 12px',
  background: '#fff'
};

const inputStyle: React.CSSProperties = {
  flex: 1,
  border: 'none',
  outline: 'none',
  padding: '12px 0',
  fontSize: '0.95rem',
  background: 'transparent'
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.85rem',
  fontWeight: 600,
  color: '#334155',
  marginBottom: '6px'
};

export const SignIn: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, signup } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [role, setRole] = useState<AccountRole>('student-a');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const returnPath =
    new URLSearchParams(location.search).get('returnTo') ||
    sessionStorage.getItem('authReturnPath') ||
    '/';

  const switchMode = (m: 'signin' | 'signup') => {
    setMode(m);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'signup') {
      if (!name.trim() || name.trim().length < 2) return setError('Please enter your name (at least 2 characters).');
      if (password.length < 8) return setError('Password must be at least 8 characters.');
      if (password !== confirm) return setError('Passwords do not match.');
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await signup(name.trim(), email.trim().toLowerCase(), password, role);
      } else {
        await login(email.trim().toLowerCase(), password);
      }
      sessionStorage.removeItem('authReturnPath');
      navigate(returnPath.startsWith('/signin') ? '/' : returnPath, { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong.';
      setError(
        msg === 'Invalid credentials'
          ? 'Wrong email or password. No account yet? Create one with Sign Up.'
          : msg
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 16px',
        background: 'linear-gradient(135deg, #eff6ff 0%, #f8fafc 50%, #ecfdf5 100%)'
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '460px',
          background: '#fff',
          borderRadius: '18px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.12)',
          padding: '36px 32px'
        }}
      >
        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <BookOpen size={22} />
          </div>
          <div>
            <div style={{ fontWeight: 700, color: '#0f172a' }}>University Library</div>
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Study Room Reservation System</div>
          </div>
        </div>

        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: '0 0 4px' }}>
          {mode === 'signin' ? 'Welcome back' : 'Create your account'}
        </h1>
        <p style={{ color: '#64748b', fontSize: '0.9rem', margin: '0 0 20px' }}>
          {mode === 'signin'
            ? 'Sign in with your email and password.'
            : 'Fill in your details to sign up.'}
        </p>

        {/* Tabs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            background: '#f1f5f9',
            borderRadius: '10px',
            padding: '4px',
            marginBottom: '20px'
          }}
        >
          {(['signin', 'signup'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => switchMode(m)}
              style={{
                border: 'none',
                borderRadius: '8px',
                padding: '9px 0',
                fontWeight: 600,
                fontSize: '0.9rem',
                cursor: 'pointer',
                background: mode === m ? '#fff' : 'transparent',
                color: mode === m ? '#1d4ed8' : '#64748b',
                boxShadow: mode === m ? '0 1px 3px rgba(15,23,42,0.1)' : 'none'
              }}
            >
              {m === 'signin' ? 'Sign In' : 'Sign Up'}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            style={{
              display: 'flex',
              gap: '8px',
              alignItems: 'flex-start',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              borderRadius: '10px',
              padding: '10px 12px',
              fontSize: '0.85rem',
              marginBottom: '16px'
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {mode === 'signup' && (
            <div>
              <label style={labelStyle} htmlFor="name">Full name</label>
              <div style={inputWrap}>
                <UserCircle size={18} color="#94a3b8" />
                <input
                  id="name"
                  style={inputStyle}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Nareswari"
                  autoComplete="name"
                  required
                />
              </div>
            </div>
          )}

          <div>
            <label style={labelStyle} htmlFor="email">Email</label>
            <div style={inputWrap}>
              <Mail size={18} color="#94a3b8" />
              <input
                id="email"
                type="email"
                style={inputStyle}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.ac.id"
                autoComplete="email"
                required
              />
            </div>
          </div>

          <div>
            <label style={labelStyle} htmlFor="password">Password</label>
            <div style={inputWrap}>
              <Lock size={18} color="#94a3b8" />
              <input
                id="password"
                type="password"
                style={inputStyle}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                required
              />
            </div>
          </div>

          {mode === 'signup' && (
            <>
              <div>
                <label style={labelStyle} htmlFor="confirm">Confirm password</label>
                <div style={inputWrap}>
                  <Lock size={18} color="#94a3b8" />
                  <input
                    id="confirm"
                    type="password"
                    style={inputStyle}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Repeat your password"
                    autoComplete="new-password"
                    required
                  />
                </div>
              </div>

              <div>
                <span style={labelStyle}>Account type</span>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  {ROLE_OPTIONS.map((r) => {
                    const selected = role === r.value;
                    return (
                      <button
                        key={r.value}
                        type="button"
                        onClick={() => setRole(r.value)}
                        title={r.hint}
                        style={{
                          textAlign: 'left',
                          border: `2px solid ${selected ? r.color : '#e2e8f0'}`,
                          background: selected ? `${r.color}0f` : '#fff',
                          borderRadius: '10px',
                          padding: '10px',
                          cursor: 'pointer'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: r.color, fontWeight: 700, fontSize: '0.85rem' }}>
                          {r.icon}
                          {r.label}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '4px', lineHeight: 1.3 }}>
                          {r.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            style={{
              marginTop: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              border: 'none',
              borderRadius: '10px',
              padding: '13px 0',
              fontWeight: 700,
              fontSize: '0.95rem',
              color: '#fff',
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              cursor: submitting ? 'wait' : 'pointer',
              opacity: submitting ? 0.7 : 1
            }}
          >
            {submitting
              ? mode === 'signin' ? 'Signing in…' : 'Creating account…'
              : mode === 'signin' ? 'Sign In' : 'Create Account'}
            {!submitting && <ArrowRight size={16} />}
          </button>
        </form>

        <p style={{ textAlign: 'center', fontSize: '0.85rem', color: '#64748b', marginTop: '20px', marginBottom: 0 }}>
          {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
          <button
            type="button"
            onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
            style={{ border: 'none', background: 'none', color: '#2563eb', fontWeight: 600, cursor: 'pointer', padding: 0 }}
          >
            {mode === 'signin' ? 'Sign up' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  );
};
