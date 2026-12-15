'use client';

import { useEffect, useRef, useState } from 'react';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const fields = [
  { label: 'Missed enquiries per week', max: 100, step: 1 },
  { label: 'Share that could become jobs', max: 100, step: 1 },
  { label: 'Average job value', max: 50000, step: 100 },
];

export function Calculator() {
  const [values, setValues] = useState([10, 20, 5000]);
  const jobs = 4 * values[0] * values[1] / 100;
  const total = Math.round(jobs * values[2]);
  const display = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      display.current?.animate?.([{ transform: 'translateY(3px)', opacity: .8 }, { transform: 'none', opacity: 1 }], { duration: 180 });
    }
  }, [total]);
  return <section id="calculator" className="dc-band dc-split estimate">
    <div>
      <small>Missed call calculator</small>
      <h2>What could those calls <em>be worth?</em></h2>
      <p>Count each potential customer once. Exclude spam, repeat calls and jobs you already won.</p>
      <div className="ranges">{fields.map(({label,max,step}, i) => {
        const formatted = i === 2 ? usd.format(values[i]) : values[i] + (i === 1 ? '%' : '');
        return <label key={label}>{label}<b>{formatted}</b>
          <input type="range" min={0} max={max} step={step} value={values[i]} aria-label={label} aria-valuetext={formatted}
            onChange={e => setValues(values.map((v,j) => i === j ? Number(e.target.value) : v))}/>
        </label>;
      })}</div>
    </div>
    <div className="result">
      <small>Potential job value over four weeks</small>
      <output ref={display} aria-live="polite">{usd.format(total)}</output>
      <p>{values[0]*4} missed enquiries × {values[1]}% × {usd.format(values[2])}</p>
      <hr/>
      <p>These inputs represent {Number(jobs.toFixed(2))} potential jobs in four weeks. This estimate shows gross job value before costs. It does not predict recovered revenue or profit.</p>
      <a href="#pricing">Compare with the $297 monthly plan →</a>
    </div>
  </section>;
}

const leads = [
  { name:'Casey Brooks', status:'Urgent', issue:'Active leak', address:'12 Pine Lane', note:'Water is coming through the kitchen ceiling.', next:'Call Casey now. Automatic booking is paused.', time:'9:45 AM' },
  { name:'Jordan Miller', status:'Booked', issue:'Missing shingles', address:'25 Oak Street', note:'We lost a few shingles in the storm. Can you take a look?', next:'Inspection confirmed for Thursday at 9 AM.', time:'9:38 AM' },
  { name:'Alex Wilson', status:'New', issue:'Gutter damage', address:'46 Cedar Way', note:'The wind pulled a gutter loose. Could someone check it?', next:'Review the damage and offer an inspection time.', time:'9:20 AM' },
];
const views = ['Lead inbox','Conversations','Inspections','Urgent leads','Reports'];
export function Workspace() {
  const [view, select] = useState(0);
  const [index, pick] = useState(0);
  const lead = leads[index];
  return <section className="dc-band tour" id="workspace">
    <div><small>Operator dashboard</small><h2>See what needs <em>your attention.</em></h2></div>
    <div className="desk">
      <div className="desk-title"><b>Summit Roofing</b><span>Interactive preview · Illustrative data</span></div>
      <div className="views" role="group" aria-label="Dashboard views">{views.map((item,i) =>
        <button key={item} aria-pressed={i===view} onClick={()=>{select(i); if(i===2) pick(1); if(i===3) pick(0);}}>{item}</button>)}</div>
      {view===4 ? <div key="reports" className="metrics">
        <h3>Weekly owner summary</h3>
        {[['New enquiries','18'],['Average first reply','48 sec'],['Inspections booked','7']].map(([k,v])=><div key={k}>{k}<strong>{v}</strong></div>)}
        <p>Example week for a fictional roofing team. Actual response times depend on carrier delivery and availability.</p>
      </div> : <div className="desk-body">
        <div role="group" aria-label="Select a lead">{leads.map((row,i)=>
          (view===2 && i!==1)||(view===3 && i!==0) ? null :
          <button key={row.name} aria-pressed={i===index} onClick={()=>pick(i)}>
            <b>{row.name}</b><span>{row.time}</span><span>{row.issue}</span><strong>{row.status}</strong>
          </button>)}</div>
        <div className="lead" key={view+'-'+index} aria-live="polite">
          <small>{view===2?'Inspection schedule':view===3?'Human handoff':views[view]}</small>
          <h3>{lead.name}</h3><p>{lead.address} · {lead.issue}</p>
          {view===1 ? <><p className="bubble">Sorry we missed your call. How can we help with your roof?</p><p className="bubble reply">{lead.note}</p></> :
          view===2 ? <p className="bubble">Thursday · 9:00–9:30 AM<br/>Roof inspection · SMS confirmed</p> : <blockquote>“{lead.note}”</blockquote>}
          <b>{lead.next}</b>
        </div>
      </div>}
    </div>
  </section>;
}

const policies = {
  Privacy: ['We collect the contact and business details you submit, your request type, any preferred date and your consent. Please leave out customer and property information.', 'We use this information to handle your request and coordinate pilot access. Requests are stored privately in our hosting or database account. When configured, our workflow and email providers process the details needed for follow-up. We do not sell your information.', 'We keep requests while needed for follow-up. To request access, correction or deletion, choose Privacy request in the contact form and use the same email. We may verify your identity before making changes.', 'Your browser stores your theme preference locally. The calculator runs in your browser and does not submit its inputs.'],
  Terms: ['This site introduces an early-access product. Submitting a request does not purchase a subscription, reserve a visit or guarantee admission.', 'Prices are proposed in US dollars. We confirm setup, usage fees and service terms separately before onboarding. Examples and calculator estimates are illustrative. Jobs and response times are not guaranteed.', 'Only submit accurate details you are authorised to share. Do not use this website for emergency assistance or to send unsolicited messages.'],
  'SMS policy': ['The phone animation and dashboard use fictional data. They do not send texts. Early-access requests authorise email follow-up only.', 'For a connected SMS demo, use your own number and opt in only if you want texts about that demo. Frequency varies. Message and data rates may apply. Consent is optional and is not required for purchase.', 'Reply STOP to opt out or HELP for assistance. You can also choose Support in the contact form. Do not send sensitive information or emergency requests.']
};

export function Policies() {
  const [name, choose] = useState<keyof typeof policies>('Privacy');
  const modal = useRef<HTMLDialogElement>(null);
  return <div className="policies">
    {(Object.keys(policies) as (keyof typeof policies)[]).map(item=><button key={item} onClick={()=>{choose(item);modal.current?.showModal();}}>{item}</button>)}
    <dialog ref={modal} aria-labelledby="policy-title">
      <form method="dialog"><button aria-label="Close notice">×</button></form>
      <h3 id="policy-title">{name}</h3>
      {policies[name].map(p=><p key={p}>{p}</p>)}
      <a href="#demo" onClick={()=>modal.current?.close()}>Contact the team →</a>
    </dialog>
  </div>;
}

export function PhoneTrial({number}: {number: string}) {
  const [allow,setAllow] = useState(false);
  return <div className="trial">
    <h3>Try a missed call on your phone</h3>
    <label><input type="checkbox" checked={allow} onChange={event=>setAllow(event.target.checked)}/> I agree to receive automated demo texts from AutomataFlow AI at the number I call from. Consent is optional. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help.</label>
    {allow && <a className="dc-btn" href={'tel:'+number}>Call the demo line</a>}
  </div>;
}
