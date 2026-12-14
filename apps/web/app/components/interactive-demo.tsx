'use client';

import { useState } from 'react';

const journey = [
  { label: 'Homeowner calls', detail: 'A new enquiry comes in' },
  { label: 'Call is missed', detail: 'Your crew is unavailable' },
  { label: 'SMS is sent', detail: 'AutomataFlow responds' },
  { label: 'Lead is qualified', detail: 'Issue, urgency and address' },
  { label: 'Inspection is booked', detail: 'Customer chooses a time' },
];

export default function InteractiveDemo() {
  const [stage, setStage] = useState(0);
  const [slot, setSlot] = useState('');

  const restart = () => {
    setStage(0);
    setSlot('');
  };

  const chooseSlot = (value: string) => {
    setSlot(value);
    setStage(5);
  };

  return (
    <section className="af-interactive-demo" id="interactive-demo">
      <div className="af-container">
        <div className="af-interactive-heading" data-reveal>
          <span className="af-eyebrow">TRY THE CUSTOMER EXPERIENCE</span>
          <h2>See a missed call become<br /><em>a booked inspection.</em></h2>
          <p>Take the homeowner’s journey yourself. Every step is clickable, from the unanswered call to the inspection confirmation.</p>
        </div>

        <div className="af-simulation-shell" data-reveal>
          <div className="af-simulation-topbar">
            <div className="af-simulation-brand"><span className="af-mini-mark">A</span><div><b>AutomataFlow</b><small>ROOFING LEAD RECOVERY · INTERACTIVE DEMO</small></div></div>
            <span className="af-simulation-badge"><i /> LIVE SIMULATION</span>
          </div>

          <div className="af-simulation-layout">
            <aside className="af-simulation-steps">
              <div className="af-simulation-steps-title">THE CUSTOMER JOURNEY <span>0{Math.min(stage, 5)} / 05</span></div>
              {journey.map((item, index) => {
                const complete = stage > index + 1 || stage === 5;
                const active = stage === index + 1;
                return (
                  <div className={`af-sim-step ${active ? 'is-active' : ''} ${complete ? 'is-complete' : ''}`} key={item.label}>
                    <span className="af-sim-step-number">{complete ? '✓' : `0${index + 1}`}</span>
                    <span><b>{item.label}</b><small>{item.detail}</small></span>
                  </div>
                );
              })}
              <div className="af-simulation-context">
                <span className="af-context-avatar">SR</span>
                <div><b>Sarah Reed</b><small>Homeowner · Sample lead</small></div>
              </div>
            </aside>

            <div className="af-simulation-stage">
              <div className="af-sim-stage-heading">
                <div><span>DEMO SCENARIO</span><b>{stage === 0 ? 'A homeowner needs a roofer' : stage === 1 ? 'Incoming call' : stage === 2 ? 'Missed call · Text-back sent' : stage === 3 ? 'Two-way SMS conversation' : stage === 4 ? 'Qualified lead · Choose a time' : 'Inspection confirmed'}</b></div>
                <span className="af-sim-sample-tag">SAMPLE DATA</span>
              </div>

              {stage === 0 && (
                <div className="af-sim-welcome">
                  <div className="af-sim-welcome-icon">↗</div>
                  <span className="af-eyebrow">A REAL-WORLD ROOFING SCENARIO</span>
                  <h3>Sarah has a roof leak.<br />Your crew is on another job.</h3>
                  <p>She calls your business. Nobody can answer. Watch how AutomataFlow keeps the conversation moving and helps her schedule an inspection.</p>
                  <div className="af-sim-welcome-facts"><span>⌕ Roof leak enquiry</span><span>◷ Missed call recovery</span><span>▦ Inspection booking</span></div>
                  <button className="af-sim-primary" onClick={() => setStage(1)}>Start the simulation <span>→</span></button>
                </div>
              )}

              {stage === 1 && (
                <div className="af-sim-call-scene">
                  <div className="af-sim-call-orbit"><span>☎</span></div>
                  <span className="af-sim-call-label">INCOMING CALL</span>
                  <h3>Sarah Reed</h3>
                  <p>+1 (512) 555-0148 · New homeowner enquiry</p>
                  <div className="af-sim-call-ringing"><i /><i /><i /> Your business phone is ringing</div>
                  <button className="af-sim-primary" onClick={() => setStage(2)}>Simulate a missed call <span>→</span></button>
                  <small className="af-sim-helper">Your roofing team is busy on a job and cannot answer.</small>
                </div>
              )}

              {stage === 2 && (
                <div className="af-sim-sms-scene">
                  <div className="af-sim-event"><span>↙</span><div><b>Call marked as missed</b><small>AutomataFlow detects the unanswered call.</small></div><em>JUST NOW</em></div>
                  <div className="af-sim-sent-card"><div className="af-sim-sent-head"><span>SMS SENT TO SARAH</span><b>✓ DELIVERED · SAMPLE</b></div><p>Hi Sarah, sorry we missed your call. This is the team at your roofing company. How can we help with your roof today?</p><small>AutomataFlow · Text message</small></div>
                  <div className="af-sim-automation-note"><span>✳</span> No voicemail tag. The conversation has started by text.</div>
                  <button className="af-sim-primary" onClick={() => setStage(3)}>Show Sarah’s reply <span>→</span></button>
                </div>
              )}

              {stage === 3 && (
                <div className="af-sim-chat-scene">
                  <div className="af-sim-phone-top"><span className="af-sim-phone-back">‹</span><span className="af-context-avatar">SR</span><div><b>Sarah Reed</b><small>Text message · Sample conversation</small></div><span className="af-sim-phone-more">•••</span></div>
                  <div className="af-sim-chat-messages">
                    <span className="af-sim-chat-time">TODAY · 10:42 AM</span>
                    <div className="af-sim-bubble customer">Hi, we have a leak near our guest bedroom ceiling after last night’s rain.</div>
                    <div className="af-sim-bubble agent">I’m sorry you’re dealing with that, Sarah. Is water actively coming in right now, or has the leak stopped?</div>
                    <div className="af-sim-bubble customer">It has stopped for now, but there’s a brown water stain. Our address is 18 Oak Street, Austin.</div>
                    <div className="af-sim-bubble agent">Thanks. And approximately how old is your roof?</div>
                    <div className="af-sim-bubble customer">About 12 years old.</div>
                    <div className="af-sim-chat-foot"><i /> AI has collected the key inspection details</div>
                  </div>
                  <button className="af-sim-primary" onClick={() => setStage(4)}>Review the qualified lead <span>→</span></button>
                </div>
              )}

              {stage === 4 && (
                <div className="af-sim-qualified-scene">
                  <div className="af-sim-qualified-banner"><span>✓</span><div><b>Lead details collected</b><small>Sarah is ready to schedule an inspection.</small></div><em>QUALIFIED</em></div>
                  <div className="af-sim-detail-grid">
                    <div><small>HOMEOWNER</small><b>Sarah Reed</b></div>
                    <div><small>ISSUE</small><b>Roof leak · Water stain</b></div>
                    <div><small>PROPERTY</small><b>18 Oak Street, Austin</b></div>
                    <div><small>ROOF AGE</small><b>Approximately 12 years</b></div>
                    <div><small>URGENCY</small><b className="af-sim-priority">Priority inspection</b></div>
                    <div><small>ACTIVE LEAK?</small><b>No · Stopped for now</b></div>
                  </div>
                  <div className="af-sim-slot-picker"><div><b>Offer an inspection time</b><small>Choose a sample slot as the homeowner.</small></div><div className="af-sim-slot-options"><button onClick={() => chooseSlot('Thursday · 9:00 AM')}>Thu · 9:00 AM <span>→</span></button><button onClick={() => chooseSlot('Thursday · 1:30 PM')}>Thu · 1:30 PM <span>→</span></button></div></div>
                  <p className="af-sim-human-note">If Sarah had reported an active leak, the lead would be flagged for immediate human follow-up instead of unattended routine booking.</p>
                </div>
              )}

              {stage === 5 && (
                <div className="af-sim-booked-scene">
                  <div className="af-sim-success-mark">✓</div>
                  <span className="af-eyebrow">THE CUSTOMER HAS A NEXT STEP</span>
                  <h3>Inspection booked.</h3>
                  <p>Sarah selected an inspection time. Your team now has the details needed to prepare for the visit.</p>
                  <div className="af-sim-confirmation"><div><small>HOMEOWNER</small><b>Sarah Reed</b></div><div><small>APPOINTMENT</small><b>{slot}</b></div><div><small>PROPERTY</small><b>18 Oak Street, Austin</b></div><div><small>LEAD STATUS</small><b className="af-sim-confirmed-status">● Booked · Sample</b></div></div>
                  <div className="af-sim-final-message">“You’re all set, Sarah. We’ve reserved your inspection for {slot}. Our team will see you then.”</div>
                  <button className="af-sim-primary" onClick={restart}>↻ Replay the demo</button>
                </div>
              )}
            </div>
          </div>
          <div className="af-simulation-disclaimer"><span>ⓘ</span> Guided product simulation using sample data. No real phone call, SMS, customer record or calendar booking is created.</div>
        </div>
        <p className="af-interactive-footnote">The demonstration shows the intended customer journey. Live phone, SMS and calendar actions depend on the contractor’s connected services and configuration.</p>
      </div>
    </section>
  );
}
