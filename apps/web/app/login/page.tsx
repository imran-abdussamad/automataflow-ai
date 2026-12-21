'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? 'Could not sign in');
      router.replace('/dashboard');
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not sign in');
    } finally {
      setBusy(false);
    }
  }

  return <main className="login-shell">
    <form className="login-card" onSubmit={submit}>
      <div className="brand"><span className="brand-mark">A</span> AutomataFlow <span className="muted">AI</span></div>
      <p className="eyebrow">OPERATOR ACCESS</p>
      <h1>Welcome back.</h1>
      <p className="login-copy">Sign in to review roofing enquiries and arrange inspection appointments.</p>
      <label htmlFor="password">Dashboard password</label>
      <input id="password" type="password" autoComplete="current-password" value={password}
        onChange={(event) => setPassword(event.target.value)} required />
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <button className="primary login-submit" type="submit" disabled={busy}>
        {busy ? 'Signing in…' : 'Open dashboard'}
      </button>
      <p className="login-footnote">Protected operator workspace · Session expires after 12 hours</p>
    </form>
  </main>;
}
