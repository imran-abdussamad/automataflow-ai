'use client';

import { useEffect, useState } from 'react';

type Week = {
  week_start: string; week_end: string;
  missed: number; callers: number; recovered: number; converted: number; inspections: number;
  recoveryRate: number | null; bookingRate: number | null;
  submitted: number; delivered: number; failed: number; awaiting: number; simulated: number; deliveryRate: number | null;
};
type Report = { current: Week; previous: Week; zone: string; simulation: boolean; generatedAt: string };

const metrics = [
  ['missed','Missed calls'], ['callers','Unique callers'], ['recovered','Recovered leads'],
  ['recoveryRate','Recovery rate'], ['converted','Recovered leads booked'], ['bookingRate','Booking conversion'],
  ['inspections','All confirmed bookings'], ['submitted','Live SMS submitted'], ['delivered','Delivered'],
  ['failed','Failed or undelivered'], ['awaiting','Awaiting final receipt'], ['deliveryRate','Delivery rate'],
  ['simulated','Simulated SMS'],
] as const;

function dates(week: Week) {
  const format = new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'});
  return format.formatRange(new Date(week.week_start),new Date(week.week_end));
}

function download(report: Report, partial: boolean) {
  const headers = ['Week starting','Week ending','Time zone','Generated at','Partial week','Simulation mode',
    ...metrics.map(([key,label]) => label+(key.endsWith('Rate')?' (%)':''))];
  const lines = [headers,...[report.current,report.previous].map((week,index)=>[
    week.week_start,week.week_end,report.zone,report.generatedAt,partial && index===0,report.simulation,
    ...metrics.map(([key])=>week[key] ?? ''),
  ])];
  const csv = lines.map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href=url;
  link.download='AutomataFlow-'+report.current.week_start+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export default function WeeklyReport() {
  const [open,setOpen] = useState(false);
  const [offset,setOffset] = useState(1);
  const [version,setVersion] = useState(0);
  const [loaded,setLoaded] = useState<{offset:number;version:number;data:Report}>();
  // Never render or export a previous response under the newly selected week.
  const report = open && loaded?.offset===offset && loaded.version===version ? loaded.data : undefined;
  const [error,setError] = useState('');

  useEffect(()=>{
    if (!open) {
      setLoaded(undefined);
      return;
    }
    const controller = new AbortController();
    setLoaded(undefined);
    setError('');
    async function loadReport() {
      try {
        const response = await fetch('/api/dashboard/reports/weekly/'+offset,{signal:controller.signal,cache:'no-store'});
        if (response.status===401) throw new Error('Session expired. Sign in to view the report.');
        if (!response.ok) throw new Error('Unable to load this week. Try refreshing the report.');
        const data = await response.json();
        if (!controller.signal.aborted) setLoaded({offset,version,data});
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to load report.');
      }
    }
    void loadReport();
    return ()=>controller.abort();
  },[open,offset,version]);

  return <details className="detail-panel weekly-report" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Weekly performance</summary>
    <div className="booking-actions">
      <button className="quiet-button" disabled={offset>=52} onClick={()=>setOffset(offset+1)}>Earlier week</button>
      <button className="quiet-button" disabled={!offset} onClick={()=>setOffset(offset-1)}>Later week</button>
      <button className="secondary-button" disabled={!offset} onClick={()=>setOffset(0)}>This week</button>
      <button className="quiet-button" onClick={()=>setVersion(v=>v+1)}>Refresh report</button>
      {report && <button className="secondary-button" onClick={()=>download(report,!offset)}>Download CSV</button>}
    </div>
    {error ? <div className="error-banner" role="alert">{error}</div> : !report ?
      <p role="status">Loading weekly totals…</p> : <>
      <h2>{dates(report.current)} · {report.zone}</h2>
      {report.simulation && <p className="notice">Simulation mode · These figures may include test activity.</p>}
      {!offset && <p role="status">Week in progress. The previous week covers all seven days.</p>}
      <table>
        <caption>Compared with {dates(report.previous)}</caption>
        <thead><tr><th scope="col">Metric</th><th scope="col">{offset?'Selected':'To date'}</th><th scope="col">Prior</th></tr></thead>
        <tbody>{metrics.map(([key,label])=><tr key={key}>
          <th scope="row">{label}</th>
          {[report.current,report.previous].map(week=><td key={week.week_start}>
            {week[key]===null?'—':week[key].toLocaleString('en-US')+(key.endsWith('Rate')?'%':'')}
          </td>)}
        </tr>)}</tbody>
      </table>
      <p>Recovery counts unique missed callers who replied after a recovery text that week. SMS commands are excluded.
        Booking conversion is the share of recovered leads who then booked in the same week.</p>
      <p>All bookings use the date the booking was created and exclude cancellations. Delivery rate uses confirmed deliveries
        divided by live SMS submitted. Late receipts can change prior results. A dash means there is no denominator.</p>
      <p>Updated {new Date(report.generatedAt).toLocaleString('en-US',{timeZone:report.zone})} · {report.zone}</p>
    </>}
  </details>;
}
