'use client';

import { useEffect, useRef, useState } from 'react';

type Customer = { id: string; customer_number: string; property_address?: string; opted_out: boolean; enabled: boolean; remaining: number };
type Sms = { id: string; to_number: string; body: string; state: string; available_at: string; created_at: string; sent_at?: string; receipt_at?: string };
type Page = { items: (Customer | Sms)[]; hasMore: boolean; followUpsEnabled: boolean; simulation: boolean };
type Action = 'quote' | 'review' | 'stop';
const views = { customers: 'Customers', activity: 'SMS activity', issues: 'Delivery issues' };
const labels: Record<string,string> = {
  accepted:'Provider accepted', sent:'Sent to carrier', simulated:'Simulated', review:'Check provider',
  held:'Calendar hold', retrying:'Retry scheduled', stopped:'Stopped', delivered:'Delivered',
};
const date = (time: string) => new Date(time).toLocaleString(undefined, {dateStyle:'medium',timeStyle:'short'});

// Reuse the same request ID after a timeout, refresh, or retry from another device.
async function referenceId(customer: string, kind: Action, code: string) {
  const bytes = new TextEncoder().encode([customer,kind,code.trim().toUpperCase()].join(':'));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)).slice(0,16);
  digest[6] = (digest[6]! & 15) | 64;
  digest[8] = (digest[8]! & 63) | 128;
  const hex = Array.from(digest,n => n.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

export default function CustomerMessages() {
  const [opened,setOpened] = useState(false);
  const [view,setView] = useState<keyof typeof views>('customers');
  const [page,setPage] = useState(0);
  const [refresh,setRefresh] = useState(0);
  const [data,setData] = useState<Page>();
  const [editor,setEditor] = useState<{id:string;action:Action}>();
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    setData(undefined);
    setEditor(undefined);
    setError('');
    async function read() {
      try {
        const response = await fetch('/api/dashboard/messaging/'+view+'/'+page, {cache:'no-store',signal:controller.signal});
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.items)) throw new Error(result.message || 'Could not load customer messages.');
        if (!controller.signal.aborted) setData(result);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to load messages.');
      }
    }
    void read();
    return () => controller.abort();
  },[opened,view,page,refresh]);

  function open(id:string, action:Action) {
    setNotice('');
    setError('');
    setEditor({id,action});
  }

  async function submit(id:string,action:Action,fields:FormData) {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const body = action === 'stop' ? {} : {
        kind:action, referenceId:await referenceId(id,action,String(fields.get('code'))),
        ...(action === 'review' ? {jobCompleted:fields.has('completed'),reviewUrl:String(fields.get('link')).trim()} : {}),
      };
      const response = await fetch('/api/dashboard/handoffs/'+id+(action==='stop'?'/stop-quotes':'/follow-ups'), {
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Request failed. Refresh before retrying.');
      setNotice(action==='stop' ? result.stopped+' pending follow-ups stopped. Messages already sending cannot be recalled.' :
        result.queued===0 ? 'This reference was already used. No additional messages queued.' :
        action==='quote' ? '4 quote follow-ups scheduled.' : 'Review request queued.');
      setRefresh(v=>v+1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Check SMS activity before retrying with the same reference.');
    } finally {
      lock.current=false;
      setSaving(false);
    }
  }

  return <details className="detail-panel customer-messages" onToggle={e=>setOpened(e.currentTarget.open)}>
    <summary>Follow-ups & SMS delivery</summary>
    <div className="booking-actions">
      {(Object.keys(views) as (keyof typeof views)[]).map(key=>
        <button key={key} className="secondary-button" aria-pressed={view===key} disabled={saving}
          onClick={()=>{setView(key);setPage(0);setNotice('');setRefresh(v=>v+1);}}>{views[key]}</button>)}
      <button className="quiet-button" disabled={saving} onClick={()=>{setNotice('');setRefresh(v=>v+1);}}>Refresh messages</button>
    </div>
    {notice && <div className="notice" role="status">{notice}</div>}
    {error && <div className="error-banner" role="alert">{error}</div>}
    {!data && !error && <p className="inspection-note">Loading…</p>}
    {data && <>
      {data.simulation && <p className="inspection-note">Simulation mode · No real SMS will be sent.</p>}
      {!data.followUpsEnabled && <p className="inspection-note">Quote and review scheduling is disabled on this server.</p>}
      {view !== 'customers' && <p className="inspection-note">Only “Delivered” confirms delivery. Check uncertain messages with the provider before resending.</p>}
      {!data.items.length && <p className="inspection-note">{view==='issues'?'No delivery issues found.':'No records on this page.'}</p>}
      {data.items.map(row=>{
        if ('state' in row) {
          const due = ['scheduled','retrying','queued'].includes(row.state);
          return <article className="inspection-row" key={row.id}>
            <strong>{row.to_number}</strong>
            <span className={'urgency-tag '+(['failed','review','undelivered','retrying'].includes(row.state)?'urgent':row.state==='delivered'?'routine':'')}>
              {labels[row.state] || row.state}
            </span>
            <p>{row.body}</p>
            <small>{due?'Due '+date(row.available_at):row.receipt_at?'Receipt '+date(row.receipt_at):row.sent_at?'Submitted '+date(row.sent_at):'Created '+date(row.created_at)}</small>
          </article>;
        }
        const action=editor?.id===row.id?editor.action:null;
        const eligible=data.followUpsEnabled && row.enabled && !row.opted_out;
        return <article className="inspection-row" key={row.id}>
          <strong>{row.customer_number}</strong>
          {row.property_address && <p>{row.property_address}</p>}
          <p>{row.opted_out?'Opted out':!row.enabled?'Phone route disabled':row.remaining ? row.remaining+' quote messages outstanding':'No active quote reminders'}</p>
          {!action ? <div className="booking-actions">
            {row.remaining>0 && <button disabled={saving} className="quiet-button danger-text" onClick={()=>open(row.id,'stop')}>Stop follow-ups</button>}
            {eligible && !row.remaining && <button disabled={saving} className="secondary-button" onClick={()=>open(row.id,'quote')}>Follow up on quote</button>}
            {eligible && <button disabled={saving} className="secondary-button" onClick={()=>open(row.id,'review')}>Request review</button>}
          </div> : <form key={action} className="booking-panel" onSubmit={e=>{e.preventDefault();void submit(row.id,action,new FormData(e.currentTarget));}}>
            {action!=='stop' && <label>{action==='quote'?'Quote reference':'Job reference'}
              <input name="code" required maxLength={80} pattern={".*\\S.*"} placeholder={action==='quote'?'Q-1042':'JOB-1042'} disabled={saving}/>
            </label>}
            {action==='quote' ? <p>Schedule reminders in 1, 3, 7 and 14 days. A customer reply stops pending reminders.</p> :
              action==='review' ? <>
                <label>Review link<input name="link" type="url" required maxLength={500} pattern="https://.+" placeholder="https://…" disabled={saving}/></label>
                <label className="check-line"><input name="completed" type="checkbox" required disabled={saving}/>I confirm this job is complete</label>
                <p>Queue one review request now and stop pending quote reminders for this customer.</p>
              </> : <p>Stop all unsent quote reminders for this customer? Messages already sending cannot be recalled.</p>}
            <div className="booking-actions">
              <button className="primary" type="submit" disabled={saving}>{saving?'Saving…':action==='quote'?'Schedule reminders':action==='review'?'Queue review request':'Confirm stop'}</button>
              <button className="quiet-button" type="button" disabled={saving} onClick={()=>setEditor(undefined)}>Go back</button>
            </div>
          </form>}
        </article>;
      })}
      <div className="booking-actions">
        {page>0 && <button className="quiet-button" disabled={saving} onClick={()=>setPage(page-1)}>Previous</button>}
        {data.hasMore && <button className="quiet-button" disabled={saving} onClick={()=>setPage(page+1)}>Next</button>}
      </div>
    </>}
  </details>;
}
