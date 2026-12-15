'use client';

import { useEffect, useRef, useState } from 'react';

const stages = [
  ['A homeowner calls', 'Jordan notices missing shingles after a storm and calls while the crew is on a roof.', '9:38 AM', 'Incoming call', 'Jordan Miller', 'Summit Roofing'],
  ['The call goes unanswered', 'The unanswered call starts the follow-up. Your crew can keep working safely.', '9:38 AM', 'Missed call', 'Jordan Miller', 'Text follow-up queued'],
  ['A text starts the conversation', 'Jordan can reply from the same phone. There’s no app to install or account to create.', '9:39 AM', 'Message sent', 'Sorry we missed your call. What happened to your roof?', 'Delivered'],
  ['The details come in', 'AutomataFlow asks about the damage, address and urgency. An active leak goes straight to a person for follow-up.', '9:40 AM', 'Job details', 'Missing shingles at 25 Oak Street. No active leak.', 'Routine inspection'],
  ['Jordan picks a time', 'The homeowner chooses an available inspection slot by text. A confirmation follows the booking.', '9:41 AM', 'Inspection booked', 'Thursday, 9 AM', '25 Oak Street'],
  ['Your team gets the update', 'The crew has the address, appointment and full conversation together before the visit.', '9:41 AM', 'New inspection', 'Jordan Miller', 'Thursday, 9 AM · 25 Oak Street'],
];

export default function Journey() {
  const section = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const rows = Array.from(section.current!.querySelectorAll('article'));
    let frame = 0;
    function measure() {
      frame = 0;
      const line = innerWidth <= 760 ? Math.max(340,innerHeight*.64) : innerHeight*.54;
      const index = rows.filter(row => row.getBoundingClientRect().top <= line).length - 1;
      setStep(Math.max(0,index));
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(measure); }
    measure();
    window.addEventListener('scroll', schedule,{passive:true});
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, []);
  const [, , time, status, title, detail] = stages[step];
  return <section id="how-it-works" className="dc-band journey">
    <div><small>How it works</small><h2>One call, from the first ring<br/> to the <em>site visit.</em></h2></div>
    <div className="story" ref={section}>
      <div className="story-pin" aria-hidden="true">
        <div className="story-phone">
          <div className="story-time">{time}<i/>•••</div>
          <div key={step} className="story-screen">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d={step<2?'M4 3h4l2 5-3 2q2 5 7 7l2-3 5 2v4q0 2-3 1C10 20 4 14 3 6q-.5-3 1-3Z':step<4?'M3 4h18v13H9l-6 4z M7 9h10M7 13h5':'M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18m-12 5 2 2 4-4'}/>
            </svg>
            <small>{status}</small><strong>{title}</strong><span>{detail}</span>
          </div>
          <div className="story-dots">{stages.map(([label],i)=><i key={label} className={i<=step?'filled':''}/>)}</div>
        </div>
      </div>
      <div className="story-steps">{stages.map(([heading,copy],i)=>
        <article key={heading} aria-current={i===step?'step':undefined}><span>0{i+1}</span><div><h3>{heading}</h3><p>{copy}</p></div></article>
      )}</div>
    </div>
  </section>;
}
