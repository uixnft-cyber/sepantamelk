import { PasswordInput } from './PasswordInput';
import { useState, type FormEvent } from 'react';
import { apiFetch } from '../utils/format';

interface AgentAccountActionsProps {
  mode: 'verify-email' | 'reset-password';
  onNavigate: (path: string) => void;
}

export function AgentAccountActions({ mode, onNavigate }: AgentAccountActionsProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const token = new URLSearchParams(window.location.search).get('token') || '';

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (mode === 'verify-email') {
        await apiFetch('/api/auth/verify-email', {
          method: 'POST',
          body: JSON.stringify({ token }),
        });
        setMessage('ایمیل شما تایید شد. اکنون می‌توانید وارد شوید.');
      } else if (token) {
        await apiFetch('/api/auth/password-reset/confirm', {
          method: 'POST',
          body: JSON.stringify({ token, password }),
        });
        setMessage('رمز عبور تغییر کرد. اکنون وارد شوید.');
      } else {
        await apiFetch('/api/auth/password-reset/request', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setMessage('اگر حساب فعالی با این ایمیل وجود داشته باشد، لینک بازیابی ارسال می‌شود.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'درخواست انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mx-auto max-w-md px-4 py-16" dir="rtl">
      <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-slate-200 bg-[#F5F6F6] p-7">
        <h1 className="text-xl font-bold text-[#454545]">
          {mode === 'verify-email' ? 'تایید ایمیل حساب کاربری' : 'بازیابی رمز عبور'}
        </h1>
        {mode === 'reset-password' && !token && (
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="ایمیل حساب کاربری"
            className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
          />
        )}
        {mode === 'reset-password' && token && (
          <PasswordInput
            aria-label="رمز عبور"
            required
            minLength={12}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="رمز جدید (حداقل ۱۲ کاراکتر)"
            className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
          />
        )}
        {message && <p className="text-sm text-emerald-700" role="status">{message}</p>}
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        {!message && (
          <button
            type="submit"
            disabled={busy || (mode === 'verify-email' && !token)}
            className="w-full rounded-lg bg-[#009F9B] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {busy ? 'در حال بررسی...' : mode === 'verify-email' ? 'تایید ایمیل' : token ? 'ذخیره رمز جدید' : 'ارسال لینک بازیابی'}
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigate('/consultant')}
          className="text-sm font-semibold text-[#007E7A] underline"
        >
          بازگشت به درگاه مشاوران
        </button>
      </form>
    </section>
  );
}
