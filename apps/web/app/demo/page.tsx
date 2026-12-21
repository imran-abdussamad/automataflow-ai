'use client';

import { useEffect, useRef, useState } from 'react';
import s from './demo.module.css';

const leak='My roof is leaking';
const active='Yes, water is coming in';
const address='42 Sample Lane, Tampa, FL 33602';
const stop='STOP';

function optionsForTomorrow() {
  const date=new Date();
  date.setDate(date.getDate()+1);
  while([0,6].includes(date.getDay())) date.setDate(date.getDate()+1);
  const day=date.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  return ['9:00 AM','11:30 AM','2:00 PM'].map(time=>day+' · '+time+' ET');
}

export default function Demo() {
  const [times,setTimes]=useState<string[]>([]);
  const [answers,setAnswers]=useState<string[]>([]);
  const transcript=useRef<HTMLDivElement>(null);
  const stopped=answers.includes(stop);
  const [issue,priority,location,slot]=answers.map(a=>a===stop?'':a);
  const urgent=priority===active;
  const assigned=urgent && !!location;
  const done=stopped || assigned || !!slot;
  const status=stopped?'Opted out':assigned?'Emergency handoff':slot?'Inspection booked':
    !times.length?'Awaiting call':location?'Times offered':issue?'Qualifying':'Text sent';
  const choices=!issue?['Wind blew shingles off',leak,'I need a roof inspection']:
    !priority?(issue===leak?[active,'No, it stopped']:['This week','Routine inspection']):
    !location?[address]:times;
  const prompts=[
    'Hi, this is Summit Roofing. Sorry we missed your call. What’s going on with your roof? Reply STOP to opt out.',
    issue===leak?'Is water coming in right now?':'How soon do you need someone to come out?',
    'What’s the full property address?',
    assigned?'I’ve flagged the active leak for urgent follow-up by our team. No appointment has been booked.':
      'Which inspection works best? Reply with a number. '+times.map((t,i)=>(i+1)+'. '+t).join(' / '),
    'Confirmed for '+slot+' at '+address+'. See you then!'
  ];
  useEffect(()=>{
    const node=transcript.current;
    if(node) node.scrollTop=node.scrollHeight;
  },[answers,times]);
  function reset(){setAnswers([]);setTimes([]);}

  return <main className={s.stage}>
    <nav><a href="/">← AutomataFlow AI</a><button onClick={reset}>Start over ↻</button></nav>
    <header><small>INTERACTIVE DEMO &nbsp; / &nbsp; ROOFING</small>
      <h1>On the roof when the phone rings?</h1>
      <p>Play the homeowner. Watch your team’s lead update with every reply.</p>
      <p>Simulation only · No real texts, calls or calendar events.</p>
    </header>
    <div className={s.grid}>
      <section className={s.phone}>
        <div className={s.contact}><b>SR</b><div>Summit Roofing<small>SMS · Sample conversation</small></div></div>
        {!times.length?<div className={s.intro}>
          <div className={s.ring}>↗</div>
          <h2>Calling Summit Roofing</h2>
          <p>The crew is on a job. Nobody picks up.</p>
          <button onClick={()=>setTimes(optionsForTomorrow())}>Simulate missed call</button>
        </div>:<>
          <div className={s.thread} ref={transcript} role="log" aria-label="Sample text conversation">
            <small>Missed call · 10:14 AM</small>
            <p>{prompts[0]}</p>
            {answers.map((answer,i)=><div key={i}>
              <p className={s.mine}>{i===3 && answer!==stop?String(times.indexOf(answer)+1):answer}</p>
              {answer!==stop && <p>{prompts[i+1]}</p>}</div>)}
          </div>
          <div className={s.choices}>
            {done?<><strong>{status}</strong><button onClick={reset}>Try another scenario</button></>:<>
              <small>{location?'Choose an inspection time':'Choose your reply'}</small>
              {choices.map((value,i)=><button key={value} onClick={()=>setAnswers([...answers,value])}>
                {location?(i+1)+'. ':''}{value}</button>)}
              <button className={s.stop} onClick={()=>setAnswers([...answers,stop])}>STOP</button>
            </>}
          </div>
        </>}
      </section>
      <aside>
        <small>CONTRACTOR VIEW</small>
        <div className={s.card} aria-live="polite">
          <small>{status}</small>
          <h2>Jordan Ellis</h2><span>(813) 555-0143 · Sample lead</span>
          <dl>{[
            ['Roof issue',issue],['Priority',urgent?'Emergency':priority==='No, it stopped'||priority==='This week'?'Urgent':priority?'Routine':''],
            ['Property',location],['Google Calendar',slot||'No event']
          ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||'—'}</dd></div>)}</dl>
          <p>{stopped?'Automated texts stop. No inspection was booked.':
            assigned?'A team member takes over. The active leak moves to the emergency queue.':
            slot?'The inspection is on the sample calendar. Your crew has the address and appointment time.':
            location?'The homeowner can pick one of three available times by text.':
            times.length?'The assistant collects the issue, urgency and address. Try a roof leak to see the emergency path.':
            'When a call goes unanswered, the first text starts the conversation while you keep working.'}</p>
        </div>
        <a className={s.cta} href="/#demo">Book a walkthrough →</a>
        <p>$297/month + $300 one-time setup</p>
      </aside>
    </div>
  </main>;
}
