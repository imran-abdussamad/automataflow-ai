'use client';

import Business from './business';
import WeeklyReport from './weekly-report';
import CustomerMessages from './customer-messages';
import Inspections from './inspections';
import { useEffect, useMemo, useRef, useState } from 'react';

type Handoff = {
  id: string;
  customerNumber: string;
  damageType: string | null;
  urgency: string | null;
  activeLeak: boolean | null;
  propertyAddress: string | null;
  handoffStatus: 'pending' | 'contacted';
  lastMessageAt: string;
  createdAt: string;
};

type Message = {
  id: string;
  direction: 'inbound' | 'outbound';
  body: string;
  status: string;
  createdAt: string;
};

function formatDate(value: string, timeZone?: string) {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value));
}

export default function DashboardClient() {
  const [scheduleVersion, setScheduleVersion] = useState(0);
  const conversationRequest = useRef(0);
  const queueRequest = useRef(0);
  const retry = useRef<{lead:string; body:string; id:string} | null>(null);
  const [items, setItems] = useState<Handoff[]>([]);
  const [selected, setSelected] = useState<Handoff | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [replyDraft, setReplyDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [duration, setDuration] = useState('30');
  const [availability, setAvailability] = useState<boolean | null>(null);
  const [timezone, setTimezone] = useState('UTC');

  useEffect(() => {
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    void loadHandoffs();
  }, []);

  const urgentCount = useMemo(() => items.filter((item) =>
    item.urgency === 'emergency' || item.urgency === 'urgent',
  ).length, [items]);

  async function loadHandoffs() {
    const request = ++queueRequest.current;
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/dashboard/handoffs', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? 'Could not load handoffs');
      if (request !== queueRequest.current) return;
      setItems(result.items ?? []);
      setSelected(current => current ?
        (result.items ?? []).find((item: Handoff) => item.id === current.id) ?? null : null);
    } catch (reason) {
      if (request !== queueRequest.current) return;
      setError(reason instanceof Error ? reason.message : 'Could not load handoffs');
    } finally {
      if (request === queueRequest.current) setLoading(false);
    }
  }

  async function selectHandoff(item: Handoff) {
    const request = ++conversationRequest.current;
    if (selected?.id !== item.id) {
      setReplyDraft('');
      setStartsAt('');
      setDuration('30');
    }
    setError('');
    setSelected(item);
    setMessages([]);
    setAvailability(null);
    setNotice('');
    try {
      const response = await fetch('/api/dashboard/handoffs/' + item.id + '/messages', { cache: 'no-store' });
      const result = await response.json();
      if (request !== conversationRequest.current) return;
      if (!response.ok) throw new Error(result.message ?? 'Could not load conversation');
      setMessages(result.items ?? []);
    } catch (reason) {
      if (request === conversationRequest.current) setError(reason instanceof Error ? reason.message : 'Could not load conversation');
    }
  }

  async function sendTeamReply() {
    if (!selected || !replyDraft.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = replyDraft.trim();
      if (retry.current?.lead !== selected.id || retry.current.body !== body) {
        retry.current = {lead:selected.id, body, id:crypto.randomUUID()};
      }
            const response = await fetch('/api/dashboard/handoffs/' + selected.id + '/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientMessageId: retry.current.id,
          body: replyDraft.trim(),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? 'Could not send team reply');
      setReplyDraft('');
      retry.current = null;
      await selectHandoff(selected);
      setNotice(result.queued ? 'Your reply was added to the SMS outbox.' : 'This reply was already submitted.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not send team reply');
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(status: 'contacted' | 'dismissed') {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/dashboard/handoffs/' + selected.id + '/status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? 'Could not update lead');
      setNotice(status === 'contacted' ? 'Lead marked as contacted.' : 'Lead dismissed from the queue.');
      setSelected(null);
      await loadHandoffs();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update lead');
    } finally {
      setBusy(false);
    }
  }

  function bookingWindow() {
    if (!startsAt) throw new Error('Choose an inspection date and time first.');
    const start = new Date(startsAt);
    if (Number.isNaN(start.getTime())) throw new Error('Choose a valid inspection date and time.');
    const end = new Date(start.getTime() + Number(duration) * 60000);
    return { startsAt: start.toISOString(), endsAt: end.toISOString(), timeZone: timezone };
  }

  async function checkAvailability() {
    if (!selected) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/dashboard/handoffs/' + selected.id + '/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingWindow()),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? 'Availability check failed');
      setAvailability(Boolean(result.available));
      setNotice(result.available
        ? 'The selected time is available (' + result.providerMode + ' calendar).'
        : 'That time is busy. Choose another slot.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Availability check failed');
    } finally {
      setBusy(false);
    }
  }

  async function bookInspection() {
    if (!selected) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/dashboard/handoffs/' + selected.id + '/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingWindow()),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? 'Inspection booking failed');
      setScheduleVersion(v => v + 1);
      setNotice('Inspection confirmed for ' + formatDate(result.startsAt, result.timeZone) +
        '. SMS confirmation ' + (result.confirmationQueued ? 'queued.' : 'not queued; check messaging logs.'));
      setSelected(null);
      await loadHandoffs();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Inspection booking failed');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await fetch('/api/session', { method: 'DELETE' });
    window.location.assign('/login');
  }

  return <main className="dashboard-shell">
    <header className="dashboard-nav">
      <div className="brand"><span className="brand-mark">A</span> AutomataFlow <span className="muted">AI</span></div>
      <div className="dashboard-nav-actions">
        <span className="workspace-pill"><i/> OPERATOR WORKSPACE</span>
        <button className="quiet-button" onClick={signOut}>Sign out</button>
      </div>
    </header>

    <section className="dashboard-heading">
      <div>
        <p className="eyebrow">ROOFING LEAD RECOVERY</p>
        <h1>Human handoff</h1>
        <p>Review qualified enquiries, follow up with customers, and book inspections.</p>
      </div>
      <button className="secondary-button" onClick={() => void loadHandoffs()} disabled={loading}>↻ Refresh</button>
    </section>

    <section className="dashboard-stats">
      <div className="stat-card"><span>Awaiting follow-up</span><strong>{items.length}</strong></div>
      <div className="stat-card"><span>Urgent / emergency</span><strong>{urgentCount}</strong></div>
      <div className="stat-card"><span>Calendar mode</span><strong className="stat-mode">Configured on server</strong></div>
    </section>

    {notice ? <div className="notice" role="status">{notice}</div> : null}
    {error ? <div className="error-banner" role="alert">{error}</div> : null}

    <a className="secondary-button" href="/dashboard/setup">Setup &amp; launch checklist →</a>
    <Business />
    <WeeklyReport />
    <Inspections version={scheduleVersion} onCancel={loadHandoffs} />
    <CustomerMessages />

    <div className="dashboard-layout">
      <section className="queue-panel">
        <div className="panel-heading"><div><h2>Lead queue</h2><p>Emergency leads appear first.</p></div><span className="count-pill">{items.length}</span></div>
        {loading ? <div className="empty-state">Loading enquiries…</div> : items.length === 0
          ? <div className="empty-state"><strong>No pending handoffs</strong><span>New qualified leads will appear here.</span></div>
          : <div className="handoff-list">{items.map((item) => <button
            key={item.id} disabled={busy}
            className={'handoff-item ' + (selected?.id === item.id ? 'selected' : '')}
            onClick={() => void selectHandoff(item)}>
            <span className={'urgency-tag ' + (item.urgency ?? 'routine')}>{item.urgency ?? 'Unrated'}</span>
            <strong>{item.customerNumber}</strong>
            <span>{(item.damageType ?? 'Roofing enquiry').replaceAll('_', ' ')}</span>
            <small>{item.propertyAddress ?? 'Address not collected'} · {formatDate(item.lastMessageAt)}</small>
          </button>)}</div>}
      </section>

      <section className="detail-panel">
        {!selected ? <div className="empty-state detail-empty"><strong>Select a lead</strong><span>Choose an enquiry to review its conversation and arrange an inspection.</span></div> : <>
          <div className="panel-heading"><div><p className="eyebrow">LEAD DETAILS</p><h2>{selected.customerNumber}</h2></div>
            <span className={'urgency-tag ' + (selected.urgency ?? 'routine')}>{selected.urgency ?? 'Unrated'}</span>
          </div>
          <div className="lead-facts">
            <div><span>Roofing issue</span><strong>{(selected.damageType ?? 'Unknown').replaceAll('_', ' ')}</strong></div>
            <div><span>Active leak</span><strong>{selected.activeLeak === null ? 'Not specified' : selected.activeLeak ? 'Yes' : 'No'}</strong></div>
            <div className="address-fact"><span>Property address</span><strong>{selected.propertyAddress ?? 'Not provided'}</strong></div>
          </div>

          <div className="transcript">
            <div className="transcript-heading"><h3>SMS conversation</h3><span>{messages.length} messages</span></div>
            {messages.length === 0 ? <p className="muted">No messages found for this lead.</p> :
              messages.map((message) => <div key={message.id} className={'message ' + message.direction}>
                <span>{message.direction === 'inbound' ? 'Customer' : 'Roofing team / AutomataFlow'}</span>
                <p>{message.body}</p>
                <small>{formatDate(message.createdAt)} · {message.status}</small>
              </div>)}
            <div className="team-reply">
              <label htmlFor="team-reply">Reply to customer</label>
              <textarea disabled={busy} id="team-reply" rows={3} maxLength={1500} value={replyDraft}
                onChange={(event) => setReplyDraft(event.target.value)}
                placeholder="Write a short update or ask the customer a follow-up question…" />
              <button className="secondary-button" onClick={() => void sendTeamReply()}
                disabled={busy || !replyDraft.trim()}>Send SMS reply</button>
            </div>
          </div>

          <div className="booking-panel">
            <div className="transcript-heading"><h3>Book inspection</h3><span>30-minute default</span></div>
            <label htmlFor="inspection-time">Inspection start time</label>
            <input id="inspection-time" disabled={busy} type="datetime-local" value={startsAt}
              onChange={(event) => { setStartsAt(event.target.value); setAvailability(null); setNotice(''); }} />
            <div className="booking-options">
              <div><label htmlFor="duration">Duration</label>
                <select id="duration" disabled={busy} value={duration} onChange={(event) => { setDuration(event.target.value); setAvailability(null); setNotice(''); }}>
                  <option value="30">30 minutes</option><option value="45">45 minutes</option>
                  <option value="60">1 hour</option><option value="90">90 minutes</option>
                </select>
              </div>
              <div><label htmlFor="timezone">Time zone</label>
                <input id="timezone" value={timezone} readOnly />
              </div>
            </div>
            <div className="booking-actions">
              <button className="secondary-button" onClick={() => void checkAvailability()} disabled={busy || !startsAt}>Check availability</button>
              <button className="primary" onClick={() => void bookInspection()} disabled={busy || !startsAt || availability === false}>
                {busy ? 'Please wait…' : 'Confirm inspection'}
              </button>
            </div>
            {availability === true ? <p className="available-note">Time currently available. Booking checks again before confirmation.</p> : null}
          </div>

          <div className="handoff-actions">
            <button className="secondary-button" onClick={() => void updateStatus('contacted')} disabled={busy}>Mark contacted</button>
            <button className="quiet-button danger-text" onClick={() => void updateStatus('dismissed')} disabled={busy}>Dismiss lead</button>
          </div>
        </>}
      </section>
    </div>
    <footer className="dashboard-footer"><span>AutomataFlow AI</span><span>Calendar and SMS delivery modes are controlled by server configuration.</span></footer>
  </main>;
}
