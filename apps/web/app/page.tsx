import { demoWebhook } from './demo-config';
import VideoDemo from './components/video-demo';
import DemoRequestForm from './components/demo-request-form';
import PhonePreview from './components/phone-preview';
import MotionEffects from './components/motion-effects';
import './product-preview.css';
const faqs = [
  { q: 'Does AutomataFlow replace my current business number?', a: 'Not necessarily. The system is being built to support both a dedicated Twilio number and compatible call-forwarding setups. We will confirm the best configuration for your phone provider before onboarding.' },
  { q: 'Do homeowners need to download an app?', a: 'No. The initial customer experience is SMS-based. Homeowners can reply using the text messaging app already on their phone.' },
  { q: 'What happens when someone reports an active leak?', a: 'The lead is flagged as an emergency, routed away from automated self-booking, and an alert is sent to the configured business contact. Your team remains responsible for contacting the homeowner and deciding the appropriate response.' },
  { q: 'Can it book directly into Google Calendar?', a: 'Google Calendar booking is part of the current implementation. Live calendar connection and appointment creation are being verified in a controlled pilot before general availability.' },
  { q: 'Is the product available now?', a: 'We are preparing an early-access pilot. The development implementation is in place, but live phone and calendar workflows still need real-world verification. We will be transparent about readiness during the demo.' },
  { q: 'Are phone and SMS charges included?', a: 'Any third-party phone number, carrier or SMS usage charges will be explained before onboarding. They may be separate from the software subscription.' },
];

const paths = {
  mark: 'M2 13v-2m4 6V7m4 14V3m4 16V5m4 11V8m4 5v-2',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M9 15l2 2 4-4',
  phone: 'M4 3h4l2 5-3 2q2 5 7 7l2-3 5 2v4q0 2-3 1C10 20 4 14 3 6q-.5-3 1-3ZM14 4l7 7m0-6v6h-6',
  sms: 'M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 2-2Zm2 5h10m-10 4h6',
  roof: 'M2 11 12 3l10 8M5 10v11h14V10M9 21v-7h6v7',
  check: 'M4 12l5 5L20 6',
};
function Icon({name}: {name: keyof typeof paths}) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}

function Brand() {
  return <a className="dc-logo" href="#top"><span><Icon name="mark"/></span>AutomataFlow<span>.ai</span></a>;
}

function Preview() {
  return <PhonePreview>
    <div className="dc-orbit" aria-hidden="true"/>
    <div className="dc-device">
      <div className="dc-bar" aria-hidden="true">9:41<i/><svg width="53" height="12" viewBox="0 0 53 12" fill="currentColor"><path d="M0 11V8h2v3zm4 0V6h2v5zm4 0V4h2v7zm4 0V1h2v10zM17 4q7-6 14 0l-7 8zM35 2h15v9H35zM51 5h2v3h-2z"/></svg></div>
      <div className="dc-avatar"><Icon name="roof"/></div>
      <strong>Summit Roofing</strong>
      <small>Text message · SMS</small>
      <div className="dc-chat">
        <span>Sorry we missed your call! How can we help with your roof?</span>
        <span>We lost a few shingles in the storm. Can you take a look?</span>
        <span>We can inspect your roof on Thursday at 9 AM. Does that work?</span>
        <span>Yes, Thursday works!</span>
        <span>Booked! See you Thursday at 9 AM.</span>
      </div>
      <div className="dc-compose" aria-hidden="true"><b>+</b><span>Text message <Icon name="arrow"/></span></div>
      <div className="dc-home" aria-hidden="true"/>
    </div>
    <div className="dc-glass dc-chart">
      <small><Icon name="sms"/> Leads recovered</small>
      <strong>12</strong> <small>this week</small>
      <svg viewBox="0 0 180 60" width="100%" aria-hidden="true">
        <defs><linearGradient id="area" x2="0" y2="1"><stop stopColor="#50abff" stopOpacity=".6"/><stop offset="1" stopColor="#248eff" stopOpacity="0"/></linearGradient></defs>
        <path d="M0 51Q12 49 21 39T41 38T64 30T90 23T121 17T141 13T176 4V60H0Z" fill="url(#area)"/>
        <path d="M0 51Q12 49 21 39T41 38T64 30T90 23T121 17T141 13T176 4" pathLength="1" fill="none" stroke="#7ebfff" strokeWidth="2"/>
      </svg>
    </div>
    <div className="dc-glass dc-caller"><i><Icon name="phone"/></i><div>Jordan Miller<small>Missed call · 9:38 AM</small></div></div>
    <div className="dc-glass dc-outcome"><small><Icon name="calendar"/> Inspection booked</small><strong>Thursday, 9 AM</strong><small>25 Oak Street</small></div>
    <div className="dc-glass dc-done"><i><Icon name="check"/></i><div>Booking confirmed<small>Sent by SMS</small></div></div>
  </PhonePreview>;
}

const steps = [
  ['phone', 'A call goes unanswered', 'Your crew is on a roof. AutomataFlow texts the caller so they can explain what happened.'],
  ['sms', 'The homeowner replies', 'The conversation collects the address, damage details and urgency. Your team can read the full thread in one inbox.'],
  ['calendar', 'The next step is clear', 'Homeowners can choose an inspection slot by text. An active leak alerts your team for a personal follow-up instead.'],
] as const;

export default function Home() {
  const active = Boolean(demoWebhook());
  const target = active ? '#demo' : '#preview';
  return <main className="dc" id="top">
    <MotionEffects/>
    <header>
      <Brand/>
      <nav><a href="#preview">Product</a><a href="#how-it-works">How it works</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a></nav>
      <div className="dc-actions"><a href="/login">Log in</a><a className="dc-btn" href={active ? target : '#pricing'}>{active ? 'Get early access' : 'View pricing'} <Icon name="arrow"/></a></div>
    </header>
    <section className="dc-hero">
      <div className="dc-pill"><i/> Early access for roofers</div>
      <h1>Missed a call?<br/><span>Book the inspection.</span></h1>
      <p>AutomataFlow texts missed callers, collects roof damage details and books inspections while your crew stays on the job.</p>
      <div className="dc-actions"><a className="dc-btn" href={target}>{active ? 'Get early access' : 'Preview the product'} <Icon name="arrow"/></a><VideoDemo/></div>
      <Preview/>
    </section>
    <section className="dc-band" id="how-it-works" data-reveal>
      <small>How it works</small>
      <h2>From a missed call to a booked visit.</h2>
      <div className="dc-steps">{steps.map(([icon,title,copy])=><article key={icon}>
        <Icon name={icon}/><h3>{title}</h3><p>{copy}</p>
      </article>)}</div>
    </section>
    <section className="dc-band dc-split" id="pricing" data-reveal>
      <div><small>Early access pricing</small><h2>One plan for your roofing team.</h2><p>Includes two-way texting, lead qualification, urgent alerts, inspection booking and a shared inbox.</p></div>
      <div className="dc-plan">
        <small>Proposed pilot pricing</small>
        <div><strong>$297</strong> / month</div>
        <p>$300 one-time setup. Phone and messaging charges may apply. We’ll confirm costs before onboarding.</p>
        {active ? <a className="dc-btn" href="#demo">Request a demo <Icon name="arrow"/></a> : <VideoDemo/>}
      </div>
    </section>
    <section id="faq" className="dc-band dc-split" data-reveal>
      <div><small>FAQ</small><h2>Common questions</h2></div>
      <div>{faqs.map(({q,a})=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
    </section>
    {active && <section id="demo" className="dc-band dc-split"><h2>Book a walkthrough.</h2><DemoRequestForm/></section>}
    <footer><Brand/><span>© {new Date().getFullYear()} AutomataFlow AI</span><a href="/login">Operator login</a></footer>
  </main>;
}
