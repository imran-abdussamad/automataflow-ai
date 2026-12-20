'use client';

import { useEffect, useRef, useState } from 'react';

type Booking = {
  id: string; customer_number: string; property_address: string; revision: number;
  starts_at: string; ends_at: string; time_zone: string;
  change_id: string | null; change_status: 'pending' | 'review' | null;
  target_start: string | null; target_end: string | null; target_zone: string | null;
};
type Action = 'reschedule' | 'cancel' | 'retry';

function windowLabel(from: string, to: string, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone });
  return fmt.formatRange(new Date(from), new Date(to)) + ' (' + timeZone + ')';
}

export default function Inspections({ version, onCancel }: { version: number; onCancel: () => Promise<void> }) {
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [items, setItems] = useState<Booking[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState<{ id: string; action: Action } | null>(null);
  const [when, setWhen] = useState('');
  const [minutes, setMinutes] = useState(30);
  const lock = useRef(false);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setEditor(null);
    setError('');
    async function read() {
      try {
        const res = await fetch('/api/dashboard/bookings/page/' + page, { cache: 'no-store', signal: controller.signal });
        const data = await res.json();
        if (!res.ok || !Array.isArray(data.items)) throw new Error(data.message || 'Unable to load inspections.');
        if (controller.signal.aborted) return;
        if (!data.items.length && page > 0) setPage(page - 1);
        setItems(data.items);
        setMore(data.hasMore);
      } catch (err) {
        if (!controller.signal.aborted) {
          setItems([]);
          setMore(false);
          setError(err instanceof Error ? err.message : 'Unable to load inspections.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void read();
    return () => controller.abort();
  }, [version, page, refresh]);

  function open(b: Booking, action: Action) {
    setNotice('');
    setWhen('');
    setMinutes(Math.round((Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000));
    setEditor({ id: b.id, action });
  }

  async function submit(b: Booking, action: Action) {
    if (lock.current) return;
    const body: Record<string, unknown> = action === 'retry' ? { changeId: b.change_id } : { revision: b.revision };
    if (action === 'reschedule') {
      const start = new Date(when);
      if (!(start.getTime() > Date.now()) || !Number.isInteger(minutes) || minutes < 15 || minutes > 180 ||
          new Date(start.getTime() - start.getTimezoneOffset()*60000).toISOString().slice(0,16) !== when) {
        setNotice('Choose a valid future local time and a duration of 15 to 180 minutes.');
        return;
      }
      Object.assign(body, { startsAt: start.toISOString(), endsAt: new Date(start.getTime()+minutes*60000).toISOString(), timeZone: zone });
    }
    lock.current = true;
    setSaving(true);
    setNotice('');
    try {
      const res = await fetch('/api/dashboard/bookings/' + b.id + '/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(res.status >= 500 ? 'Outcome uncertain. Check the refreshed schedule before trying again.' :
          String(data.message || 'Change rejected. Check the refreshed schedule.'));
      } else if (data.status === 'cancelled') {
        setNotice('Inspection cancelled.');
        await onCancel();
      } else if (data.status === 'rescheduled') {
        setNotice('Inspection rescheduled.');
      } else if (data.status === 'busy') {
        setNotice('That time is taken. The original inspection is unchanged.');
      } else {
        setNotice('Change unconfirmed. Refresh the schedule to check its status.');
      }
    } catch {
      setNotice('Connection interrupted. Check the refreshed schedule before trying again.');
    } finally {
      lock.current = false;
      setSaving(false);
      setEditor(null);
      setRefresh(v => v + 1);
    }
  }

  return <details className="detail-panel inspections">
    <summary>Scheduled inspections <span className="count-pill">{loading ? '…' : error ? 'Unavailable' : 'Page ' + (page+1)}</span></summary>
    <div className="booking-actions">
      <button className="secondary-button" disabled={saving || loading} onClick={() => setRefresh(v => v+1)}>Refresh schedule</button>
      {page > 0 && <button className="quiet-button" disabled={saving || loading} onClick={() => setPage(page-1)}>Previous</button>}
      {more && <button className="quiet-button" disabled={saving || loading} onClick={() => setPage(page+1)}>Next</button>}
    </div>
    {notice && <div className="notice" role="status">{notice}</div>}
    {error && <div className="error-banner" role="alert">{error}</div>}
    {loading ? <p className="inspection-note">Loading inspections…</p> : !error && !items.length ?
      <p className="inspection-note">No upcoming inspections.</p> : items.map(b => {
      const action = editor?.id === b.id ? editor.action : null;
      return <article className="inspection-row" key={b.id}>
        <strong>{b.property_address} · {b.customer_number}</strong>
        <p>{windowLabel(b.starts_at, b.ends_at, b.time_zone)}</p>
        {b.change_status && <>
          <span className={'urgency-tag ' + (b.change_status === 'review' ? 'urgent' : '')}>
            {b.change_status === 'review' ? 'Needs review' : 'Calendar update pending'}
          </span>
          <p>{b.target_start && b.target_end && b.target_zone ?
            'Requested time · ' + windowLabel(b.target_start, b.target_end, b.target_zone) : 'Cancellation requested'}</p>
        </>}
        {!action ? <div className="booking-actions">
          {!b.change_id && <>
            <button className="secondary-button" disabled={saving} onClick={() => open(b,'reschedule')}>Reschedule</button>
            <button className="quiet-button danger-text" disabled={saving} onClick={() => open(b,'cancel')}>Cancel inspection</button>
          </>}
          {b.change_status === 'review' && <button className="secondary-button" disabled={saving} onClick={() => open(b,'retry')}>Review change</button>}
        </div> : <form className="booking-panel" onSubmit={event => { event.preventDefault(); void submit(b,action); }}>
          {action === 'reschedule' ? <div className="booking-options">
            <label>New start time ({zone})<input type="datetime-local" required value={when} disabled={saving} onChange={e => setWhen(e.target.value)} /></label>
            <label>Minutes<input type="number" min="15" max="180" required value={minutes || ''} disabled={saving} onChange={e => setMinutes(Number(e.target.value))} /></label>
          </div> : <p>{action === 'cancel' ? 'Cancel this inspection and stop its reminders?' :
            'Check the calendar event and provider access before retrying the same request.'}</p>}
          <p>Eligible customers will receive an SMS update once confirmed.</p>
          <div className="booking-actions">
            <button type="submit" className={action === 'cancel' ? 'secondary-button danger-text' : 'primary'} disabled={saving}>
              {saving ? 'Saving…' : action === 'cancel' ? 'Confirm cancellation' : action === 'retry' ? 'Retry reviewed change' : 'Confirm new time'}
            </button>
            <button type="button" className="quiet-button" disabled={saving} onClick={() => setEditor(null)}>Go back</button>
          </div>
        </form>}
      </article>;
    })}
  </details>;
}
