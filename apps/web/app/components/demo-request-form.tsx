'use client';

import { FormEvent, useState, useEffect } from 'react';

type FormState = 'idle' | 'submitting' | 'success' | 'error';

export default function DemoRequestForm() {
  const [state, setState] = useState<FormState>('idle');
  const [purpose, setPurpose] = useState('Early access');
  const [message, setMessage] = useState('');

  const [today, setToday] = useState('');
  useEffect(() => {
    const now = new Date();
    setToday(new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10));
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === 'submitting') return;

    const form = event.currentTarget;
    const data = new FormData(form);
    setState('submitting');
    setMessage('');

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/api/demo-request', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.get('name'),
          businessName: data.get('businessName'),
          email: data.get('email'),
          phone: data.get('phone'),
          purpose,
          monthlyMissedCalls: data.get('monthlyMissedCalls'),
          preferredDate: data.get('preferredDate'),
          note: data.get('note'),
          website: data.get('website'),
          consent: data.get('consent') === 'on',
        }),
      });
      const result = await response.json().catch(() => null) as { message?: string } | null;
      if (!response.ok || !result?.message) {
        setState('error');
        setMessage(result?.message || 'We couldn’t confirm your request. Your details are still here. Please try again.');
        return;
      }
      form.reset();
      setState('success');
    } catch {
      setState('error');
      setMessage('We couldn’t confirm your request. Check your connection and try again.');
    } finally {
      window.clearTimeout(timeout);
    }
  }

  if (state === 'success') {
    return (
      <div className="af-request-result" role="status">
        <h3>Request received</h3>
        <p>Your request is saved. We’ll use your email for follow-up. Any preferred date still needs confirmation.</p>
        <a href="#preview">Preview the SMS conversation →</a>
      </div>
    );
  }

  return (
    <form method="post" action="/api/demo-request" aria-busy={state === 'submitting'} className="lp-demo-form" onSubmit={handleSubmit}>
      <label>How can we help?<select name="purpose" value={purpose} onChange={e=>setPurpose(e.target.value)}>
        <option>Early access</option><option>Support</option><option>Privacy request</option>
      </select></label>
      <div className="lp-form-row">
        <label>Full name<input name="name" autoComplete="name" placeholder="Your name" required maxLength={100} /></label>
        <label>Business name<input name="businessName" autoComplete="organization" placeholder="Your roofing company" required={purpose === "Early access"} maxLength={120} /></label>
      </div>
      <label>Work email<input name="email" type="email" autoComplete="email" placeholder="you@yourcompany.com" required maxLength={254} /></label>
      {purpose === "Early access" ? <>
      <label>Phone number <span className="lp-optional">(optional)</span><input name="phone" type="tel" autoComplete="tel" placeholder="+1 (555) 000-0000" maxLength={40} /></label>
      <label>Estimated missed calls per month<input type="number" min="0" max="100000" name="monthlyMissedCalls" placeholder="Optional" /></label>
      <label>Preferred walkthrough date (optional)<input type="date" name="preferredDate" min={today}/></label>
      <small>We’ll confirm availability by email. Choosing a date does not reserve a time.</small>
      </> : <label>What do you need help with?<textarea name="note" maxLength={500} required rows={4}/></label>}
      <label className="lp-consent"><input type="checkbox" name="consent" required /><span>AutomataFlow AI may email me about this request. This does not sign me up for text messages.</span></label>
      <label className="lp-honeypot" aria-hidden="true">Leave this field empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <button className="lp-button lp-form-submit" type="submit" disabled={state === 'submitting'}>
        {state === 'submitting' ? 'Sending request…' : purpose === 'Early access' ? 'Request early access' : 'Send request'} <span>↗</span>
      </button>
      {message && <p className="lp-form-message lp-form-error" role="alert">{message}</p>}
      <small className="lp-form-privacy">Your details are used only to respond to this request. Please don’t include customer or sensitive property information.</small>
    </form>
  );
}
