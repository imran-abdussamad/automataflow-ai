'use client';

import { useEffect, useRef, useState } from 'react';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const fields = [
  { label: 'Missed enquiries per week', max: 100, step: 1 },
  { label: 'Share that could become jobs', max: 100, step: 1 },
  { label: 'Average job value', max: 50000, step: 100 },
];

function Amount({value}: {value:number}) {
  const previous = useRef(value);
  const [shown,setShown] = useState(value);
  useEffect(()=>{
    const from=previous.current;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || from===value) {
      previous.current=value;
      setShown(value);
      return;
    }
    const start=performance.now();
    let frame=0;
    function tick(now:number) {
      const progress=Math.min(1,Math.max(0,(now-start)/400));
      previous.current=Math.round(value+(from-value)*Math.pow(1-progress,3));
      setShown(previous.current);
      if(progress<1) frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[value]);
  return <output aria-label={usd.format(value)} aria-live="off">{usd.format(shown)}</output>;
}

export function Calculator() {
  const [values, setValues] = useState([10, 20, 5000]);
  const [annual, setAnnual] = useState(false);
  const [focus, setFocus] = useState<number|null>(null);
  const weeks=annual?52:4;
  const jobs=weeks*values[0]*values[1]/100;
  const total=Math.round(jobs*values[2]);
  const cost=297*(annual?12:1);
  const scale=Math.max(total,cost);
  const period=annual?'Annual':'Monthly';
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
      <div className="period" role="group" aria-label="Estimate period">
        {['Monthly','Annual'].map((text,i)=><button key={text} aria-pressed={period===text} onClick={()=>{setAnnual(!!i);setFocus(null);}}>{text}</button>)}
      </div>
      <small>{period} potential job value · {weeks} weeks</small>
      <Amount value={total}/>
      <p>{values[0]*weeks} missed enquiries × {values[1]}% × {usd.format(values[2])}</p>
      <div className="value-chart" role="group" aria-label="Compare amounts. Select a bar for details.">
        {[total,cost].map((amount,i)=><button key={i} aria-pressed={focus===i} onClick={()=>setFocus(focus===i?null:i)}>
          {i?'Subscription':'Potential job value'}<strong>{usd.format(amount)}</strong>
          <span><i style={{width:100*amount/scale+'%'}}/></span>
        </button>)}
      </div>
      <p className="math-note">{focus===1 ? (annual?'12 months × $297.':'One month at $297.')+' Excludes $300 setup and usage charges.' :
        focus===0 ? 'Weekly missed enquiries × '+weeks+' weeks × close rate × average job value.' :
        'Select a bar for the calculation.'}</p>
      <hr/>
      <p>{Number(jobs.toFixed(2))} potential jobs in {weeks} weeks. This is gross job value before costs, not a forecast of recovered revenue or profit.</p>
      <a href="#pricing">See plan and setup fees →</a>
    </div>
  </section>;
}

const activity = [
  ['Missed call', 'Jordan Miller', '9:38 AM'],
  ['New SMS', 'Missing shingles after the storm', '9:39 AM'],
  ['Qualified', '25 Oak Street · No active leak', '9:40 AM'],
  ['Booked', 'Thursday · 9 AM inspection', '9:41 AM'],
];

function Activity({step,setStep}:{step:number;setStep:(step:number)=>void}) {
  const bar=useRef<HTMLDivElement>(null);

  const [run,setRun]=useState(0);
  const [moving,setMoving]=useState(false);
  useEffect(()=>{
    const el=bar.current;
    if(!el || !('IntersectionObserver' in window)) return;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let timer=0;
    let index=0;
    let visible=false;
    function schedule(){
      clearTimeout(timer);
      if(reduced.matches){setStep(3);setMoving(false);return;}
      if(!visible || document.hidden || index>=3) return;
      setMoving(true);
      setStep(index);
      timer=window.setTimeout(()=>{index++;setStep(index);if(index===3)setMoving(false);schedule();},1800);
    }
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule();});
    observer.observe(el);
    document.addEventListener('visibilitychange',schedule);
    reduced.addEventListener('change',schedule);
    return ()=>{clearTimeout(timer);observer.disconnect();document.removeEventListener('visibilitychange',schedule);reduced.removeEventListener('change',schedule);};
  },[run,setStep]);
  const [status,body,time]=activity[step];
  return <div className="activity" ref={bar}>
    <div key={step}><strong>{status}</strong><span>{body}</span><time>{time}</time></div>
    <button disabled={moving} onClick={()=>setRun(v=>v+1)} aria-label="Run example lead sequence again">{moving?(step+1)+' / 4':'↻'}</button>
  </div>;
}

function WeeklyChart() {
  const [day,setDay]=useState(0);
  const labels=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const counts=[3,2,4,2,3,3,1];
  const booked=[1,1,2,0,1,2,0];
  return <div className="weekly">
    <b>{labels[day]} · {counts[day]} enquiries · {booked[day]} booked</b>
    <div>{labels.map((label,i)=><button key={label} aria-pressed={i===day} onClick={()=>setDay(i)}>
      <i style={{height:counts[i]*22}}/><i style={{height:booked[i]*22}}/><span style={{display:"block"}}>{label}</span>
    </button>)}</div>
  </div>;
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
  const [step,setStep]=useState(3);
  const lead = leads[index];
  const inbox = leads.map((row,i)=>i===1 && index!==1 && view===0 && step<3 ? {...row,status:["New","Replied","Qualified"][step],issue:step===0?"Missed call":row.issue} : row);
  return <section className="dc-band tour" id="workspace">
    <div><small>Operator dashboard</small><h2>See what needs <em>your attention.</em></h2></div>
    <div className="desk">
      <div className="desk-title"><b>Summit Roofing</b><span>Interactive preview · Illustrative data</span></div>
      <Activity step={step} setStep={setStep}/>
      <div className="views" role="group" aria-label="Dashboard views">{views.map((item,i) =>
        <button key={item} aria-pressed={i===view} onClick={()=>{select(i); if(i===2) pick(1); if(i===3) pick(0);}}>{item}</button>)}</div>
      {view===4 ? <div key="reports" className="metrics">
        <h3>Weekly owner summary</h3>
        {[['New enquiries','18'],['Average first reply','48 sec'],['Inspections booked','7']].map(([k,v])=><div key={k}>{k}<strong>{v}</strong></div>)}
        <WeeklyChart/>
        <p>Example week for a fictional roofing team. Actual response times depend on carrier delivery and availability.</p>
      </div> : <div className="desk-body">
        <div role="group" aria-label="Select a lead">{inbox.map((row,i)=>
          (view===2 && i!==1)||(view===3 && i!==0) ? null :
          <button key={row.name} aria-pressed={i===index} onClick={()=>pick(i)}>
            <b>{row.name}</b><span>{row.time}</span><span>{row.issue}</span><strong key={row.status} className="lead-status" data-status={row.status}>{row.status}</strong>
          </button>)}</div>
        <div className="lead" key={view+'-'+index} aria-live="polite">
          <small>{view===2?'Inspection schedule':view===3?'Human handoff':views[view]}</small>
          <h3>{lead.name}</h3><p>{lead.address} · {lead.issue}</p>
          {view===1 ? <><p className="bubble">Sorry we missed your call. How can we help with your roof?</p><p className="bubble reply">{lead.note}</p></> :
          view===2 ? <div className="slots"><span>8:30 AM · Available</span><strong>9:00–9:30 AM · Jordan Miller</strong><span>9:30 AM · Available</span></div> : <blockquote>“{lead.note}”</blockquote>}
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
