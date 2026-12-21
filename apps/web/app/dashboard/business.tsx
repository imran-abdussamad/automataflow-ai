'use client';

import { useState } from 'react';

export type BusinessInfo = {
  name:string; version:number; schedule:{zone:string;start:number;end:number;minutes:number};
  simulation:boolean; weekly:boolean; routes:number; mail:boolean; alerts:boolean; lastReport:string|null;
  billing:'test'|'live'|'disabled'; status:string|null; portal:boolean; checkedAt:string|null;
  metrics:{overdue:number;issues:number;calendar:number;mail:number};
};

export default function Business() {
  const [info,setInfo]=useState<BusinessInfo>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [version,setVersion]=useState(0);

  async function request(action:string,body?:Record<string,unknown>) {
    const response=await fetch('/api/dashboard/business'+action,body?{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    }:{cache:'no-store'});
    const result=await response.json();
    if(!response.ok) throw new Error(result.message || 'Business request failed');
    return result;
  }

  async function run(action='read',form?:FormData) {
    if(busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if(action==='save' && form && info) {
        await request('',{name:form.get('name'),version:info.version,weekly:form.has('weekly'),
          schedule:{zone:form.get('zone'),start:Number(form.get('start')),end:Number(form.get('end')),minutes:Number(form.get('minutes'))}});
        setNotice('Settings saved. New slot offers will use these hours.');
      }
      if(action==='checkout' || action==='portal') {
        const {url}=await request('/'+action,{});
        const host=action==='checkout'?'https://checkout.stripe.com/':'https://billing.stripe.com/';
        if(typeof url!=='string'||!url.startsWith(host)) throw new Error('Unexpected billing destination');
        window.location.assign(url);
        return;
      }
      if(action==='sync') await request('/sync',{});
      setInfo(await request(''));
      setVersion(v=>v+1);
    } catch(reason){setError(reason instanceof Error?reason.message:'Please refresh business settings.');}
    finally{setBusy(false);}
  }

  return <details className="detail-panel business-settings"
    onToggle={e=>{if(e.currentTarget.open)void run();}}>
    <summary>Business settings & service health</summary>
    <div className="booking-actions"><button className="secondary-button" disabled={busy} onClick={()=>void run()}>Refresh settings</button></div>
    {error && <div role="alert" className="error-banner">{error}</div>}
    {notice && <div role="status" className="notice">{notice}</div>}
    {info && <>
      <p className="inspection-note">{info.simulation?'Simulation':'Connected workspace'} · {info.routes} active phone routes ·
        Email alerts {info.alerts?'configured':'off'}</p>
      <div className="lead-facts">
        <div><span>Overdue SMS · 7 days</span><strong>{info.metrics.overdue}</strong></div>
        <div><span>SMS issues · 7 days</span><strong>{info.metrics.issues}</strong></div>
        <div><span>Bookings needing attention</span><strong>{info.metrics.calendar}</strong></div>
        <div><span>Unresolved emails</span><strong>{info.metrics.mail}</strong></div>
      </div>
      <form key={version} className="booking-panel" onSubmit={e=>{e.preventDefault();void run('save',new FormData(e.currentTarget));}}>
        <label>Business name<input name="name" required minLength={2} maxLength={90} defaultValue={info.name}/></label>
        <label>Booking time zone<input name="zone" required defaultValue={info.schedule.zone} placeholder="America/Chicago"/></label>
        <div className="booking-options">
          <label>Opening hour (0–22)<input name="start" type="number" min={0} max={22} required defaultValue={info.schedule.start}/></label>
          <label>Closing hour (1–23)<input name="end" type="number" min={1} max={23} required defaultValue={info.schedule.end}/></label>
        </div>
        <label>Inspection length in minutes<input name="minutes" type="number" min={15} max={180} required defaultValue={info.schedule.minutes}/></label>
        <label className="check-line"><input name="weekly" type="checkbox" disabled={!info.mail && !info.weekly} defaultChecked={info.weekly}/>Email the weekly report on Mondays after 8 am</label>
        <p className="inspection-note">{info.mail?'Delivery uses the configured business inbox.':'Email delivery is disabled.'}
          {info.lastReport && ' Last accepted '+new Date(info.lastReport).toLocaleString()}</p>
        <button className="secondary-button" disabled={busy} type="submit">Save business settings</button>
      </form>
      <div className="inspection-row">
        <strong>Subscription · {info.billing==='disabled'?'Billing disabled':info.billing+' · '+(info.status || 'Not started')}</strong>
        <p>$297 USD per month plus a one-time $300 setup fee. First payment $597 before any applicable taxes.</p>
        {info.billing!=='disabled' && <div className="booking-actions">
          <button className="secondary-button" disabled={busy} onClick={()=>void run(info.portal?'portal':'checkout')}>
            {info.portal?'Manage subscription':'Continue to Stripe'}</button>
          <button className="quiet-button" disabled={busy} onClick={()=>void run('sync')}>Refresh payment status</button>
        </div>}
      </div>
    </>}
  </details>;
}
