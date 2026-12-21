'use client';

import { useEffect, useState } from 'react';
import type { BusinessInfo } from './business';
import s from './setup.module.css';

const tasks = {
  team:'Our team knows who handles urgent leaks and SMS opt-outs.',
  call:'We tested a live missed call and received the correct text.',
  calendar:'We verified a test inspection on the correct Google Calendar.'
};
type Review = Record<keyof typeof tasks,boolean>;
type Info = BusinessInfo & {numbers:string[]; phoneLive:boolean; calendarLive:boolean; review:Review|null};
const steps = ['Business','Inspections','Delivery','Launch checklist'];
const endpoint = '/api/dashboard/business';
const hours = Array.from({length:24},(_,i)=>i);

export default function Setup() {
  const [info,setInfo]=useState<Info>();
  const [step,go]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,fail]=useState('');
  const [saved,setSaved]=useState(false);

  useEffect(()=>{
    const controller=new AbortController();
    async function read() {
      try {
        const res=await fetch(endpoint,{cache:'no-store',signal:controller.signal});
        if (!res.ok) throw new Error();
        const data:Info=await res.json();
        setInfo(data);
        if(data.review) go(3);
      } catch {
        if(!controller.signal.aborted) fail('Could not load your settings. Check your login and reload.');
      }
    }
    void read();
    return ()=>controller.abort();
  },[]);

  const feedback=<div role="alert">{error && <p>{error} <a href="/dashboard/setup">Reload saved settings</a></p>}</div>;
  if(!info) return <main className={s.wrap}>{error?feedback:'Loading your business…'}</main>;
  const {schedule,name,weekly,version,metrics}=info;
  const phone=info.phoneLive && !!info.routes && !info.simulation;
  const calendar=info.calendarLive && !info.simulation;
  const review={team:!!info.review?.team,call:phone && !!info.review?.call,calendar:calendar && !!info.review?.calendar};
  const checks:[boolean,string,string][]=[
    [phone,'Live phone routing','Ask support to connect a Twilio number and verify forwarding.'],
    [calendar,'Google Calendar','Ask support to connect your inspection calendar.'],
    [info.alerts,'Team alerts','Ask support to configure your alert inbox.'],
    [info.billing==='live' && info.status==='active','Active subscription','Check subscription status in Business settings.'],
    [Object.values(metrics).every(n=>n===0),'Delivery and booking queues','Review flagged messages and calendar or email failures with support.']
  ];
  const keys=Object.keys(tasks) as (keyof Review)[];
  const count=checks.filter(([ok])=>ok).length+keys.filter(key=>review[key]).length;
  const total=checks.length+keys.length;
  function change(patch:Partial<Info>) {
    setInfo({...info!,...patch});
    setSaved(false);
    fail('');
  }
  function editHours(patch:Partial<Info['schedule']>) {
    change({schedule:{...schedule,...patch},review:{...review,calendar:false}});
  }
  function move(next:number) {
    go(next);
    fail('');
    window.scrollTo(0,0);
  }
  async function submit() {
    if(busy) return;
    if(step===0 && name.trim().length<2) return fail('Enter at least two characters.');
    if(step===1) {
      try {
        new Intl.DateTimeFormat('en',{timeZone:schedule.zone});
        if(/^[+-]/.test(schedule.zone)) throw new Error();
      } catch {return fail('Use a valid time zone such as America/New_York.');}
      if((schedule.end-schedule.start)*60<schedule.minutes) return fail('Allow enough time for at least one inspection.');
    }
    if(step<3) return move(step+1);
    setBusy(true);
    fail('');
    setSaved(false);
    try {
      const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name,version,schedule,weekly,review})});
      if(!res.ok) {
        fail(res.status===409?'Settings changed in another window. Reload before editing.':
          res.status===400?'Check your hours and report delivery settings.':'Save failed. Check your session and try again.');
        return;
      }
      setInfo({...info!,name:name.trim(),version:version+1,review});
      setSaved(true);
    } catch {fail('Save could not be confirmed. Reload before retrying.');}
    finally {setBusy(false);}
  }

  return <main className={s.wrap}>
    <a href="/dashboard">← Dashboard</a>
    <h1>Set up your roofing business</h1>
    <ol>{steps.map((label,i)=><li key={label} aria-current={i===step?'step':undefined}>{i+1}. {label}</li>)}</ol>
    <form onSubmit={event=>{event.preventDefault();void submit();}}>
      <fieldset disabled={busy}>
        <legend>{steps[step]}</legend>
        {step===0 && <>
          <p>Use the name your customers recognise. Changes apply when you save on the last step.</p>
          <label>Business name<input required minLength={2} maxLength={90} value={name}
            onChange={e=>change({name:e.target.value,review:{...review,call:false}})}/></label>
          <h3>Connected phone lines</h3>
          <p>{info.numbers.length?info.numbers.map(n=>'••• '+n).join(' · '):'No active line yet.'} Contact support to add a number or change forwarding.</p>
        </>}
        {step===1 && <>
          <p>Set weekday hours in your service area. New offers use this schedule. Existing appointments stay in place.</p>
          <label>Time zone<input required list="zones" maxLength={80} value={schedule.zone} onChange={e=>editHours({zone:e.target.value})}/></label>
          <datalist id="zones">{['America/New_York','America/Chicago','America/Denver','America/Los_Angeles','Europe/London','Europe/Dublin','UTC'].map(z=><option key={z}>{z}</option>)}</datalist>
          <div className={s.row}>{(['start','end'] as const).map(key=><label key={key}>{key==='start'?'Open':'Close'}
            <select value={schedule[key]} onChange={e=>editHours({[key]:Number(e.target.value)})}>
              {hours.filter(n=>key==='start'?n<23:n>0).map(n=><option key={n} value={n}>{String(n).padStart(2,'0')}:00</option>)}
            </select></label>)}</div>
          <label>Inspection length in minutes<input type="number" required min={15} max={180} value={schedule.minutes||''}
            onChange={e=>editHours({minutes:Number(e.target.value)})}/></label>
        </>}
        {step===2 && <>
          <h3>Weekly performance report</h3>
          <label><input type="checkbox" checked={weekly} disabled={!info.mail && !weekly}
            onChange={e=>change({weekly:e.target.checked})}/>Email my Monday summary</label>
          <p>{info.mail?'Reports go to the configured business inbox.':'Ask support to enable report email before opting in.'}</p>
          <h3>Operational alerts</h3><p>{info.alerts?'Alert delivery configured. Verify the inbox with your team.':'No alert inbox configured. Contact support before launch.'}</p>
        </>}
        {step===3 && <>
          <strong>{name} · {schedule.start}:00–{schedule.end}:00 · {schedule.zone} · {schedule.minutes} min</strong>
          <p>Weekly reports {weekly?'on':'off'} · <button type="button" onClick={()=>move(0)}>Edit settings</button></p>
          <h3>{info.simulation?'Simulation only':count===total?'Ready for final review':'Launch pending'} · {count}/{total}</h3>
          <progress value={count} max={total} aria-label="Launch progress"/>
          <p>Configuration at page load. Reload after saving to refresh. Saving never activates live services.</p>
          {checks.map(([ok,title,help])=><div className={s.check} key={title}>
            <strong>{ok?'✓ Configured':'○ Pending'} · {title}</strong>{!ok && <p>{help}</p>}</div>)}
          <h3>Confirm with your team</h3>
          <p>Live tests unlock when their services are connected. Only check completed tests.</p>
          {keys.map(key=><label key={key}><input type="checkbox" checked={review[key]}
            disabled={(key==='call'&&!phone)||(key==='calendar'&&!calendar)}
            onChange={e=>change({review:{...review,[key]:e.target.checked}})}/>{tasks[key]}</label>)}
        </>}
        {feedback}
        <div role="status">{saved?'Settings and checklist saved.':''}</div>
        <footer>{step>0 && <button type="button" onClick={()=>move(step-1)}>Back</button>}
          <button type="submit">{step===3?(busy?'Saving…':'Save settings & checklist'):'Continue'}</button></footer>
      </fieldset>
    </form>
  </main>;
}
