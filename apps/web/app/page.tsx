import ThemeSwitch from './components/theme-switch';
import { Calculator, Workspace, Policies, PhoneTrial } from './components/landing-tools';
import { bookingPage, demoWebhook } from './demo-config';
import VideoDemo from './components/video-demo';
import DemoRequestForm from './components/demo-request-form';
import PhonePreview from './components/phone-preview';
import MotionEffects from './components/motion-effects';
import './product-preview.css';
import './landing.css';
const faqs = [
  { q: 'Does AutomataFlow replace my current business number?', a: 'Not necessarily. The system is being built to support both a dedicated Twilio number and compatible call-forwarding setups. We will confirm the best configuration for your phone provider before onboarding.' },
  { q: 'Do homeowners need to download an app?', a: 'No. Homeowners can reply using the messaging app already on their phone.' },
  { q: 'What happens when someone reports an active leak?', a: 'The lead is flagged as an emergency, routed away from automated self-booking, and an alert is sent to the configured business contact. Your team remains responsible for contacting the homeowner and deciding the appropriate response.' },
  { q: 'Can it book directly into Google Calendar?', a: 'Google Calendar booking is part of the current implementation. Live calendar connection and appointment creation are being verified in a controlled pilot before general availability.' },
  { q: 'Is the product available now?', a: 'We’re preparing an early-access pilot. We’re still testing live calls and calendar bookings before opening access to more roofing teams.' },
  { q: 'Are phone and SMS charges included?', a: 'Any third-party phone number, carrier or SMS usage charges will be explained before onboarding. They may be separate from the software subscription.' },
];

const paths = {
  mark: 'M1 18 11 3l11 15M6 18l5-7 5 7M2 22h20',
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
    <svg className="dc-drawing" viewBox="0 0 600 700" fill="none" stroke="currentColor" strokeWidth=".8" aria-hidden="true">
      <path d="M0 246 330 90 600 246M0 264 330 108 600 264M0 610H600M42 590V182m500 0v430M0 180H600M0 545H600" strokeDasharray="5 6"/>
      {Array.from({length: 34}, (_, i) => <path key={i} d={`M0 ${380+i*6} L325 ${153+i*6} L600 ${380+i*6}`}/>)}
      <path d="M12 180h60M42 155v50M512 545h60m-30-30v60"/>
    </svg>
    <div className="dc-glass dc-caller"><Icon name="phone"/><div>Missed call<small>Jordan Miller · 9:38 AM</small></div></div>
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
    <div className="dc-glass dc-outcome"><small><Icon name="calendar"/> Inspection booked</small><strong>Thursday, 9 AM</strong><small>25 Oak Street</small></div>
  </PhonePreview>;
}

const steps = [
  ['phone', 'A call goes unanswered', 'Your crew is on a roof. AutomataFlow texts the caller so they can explain what happened.'],
  ['sms', 'The homeowner replies', 'The conversation collects the address, damage details and urgency. Your team can read the full thread in one inbox.'],
  ['calendar', 'The next step is clear', 'Homeowners can choose an inspection slot by text. An active leak alerts your team for a personal follow-up instead.'],
] as const;

export default function Home() {
  const active = Boolean(process.env.DEMO_DATABASE_URL || process.env.BLOB_READ_WRITE_TOKEN || demoWebhook());
  const booking = bookingPage();
  const support = process.env.SUPPORT_EMAIL?.trim();
  const founder = process.env.PUBLIC_FOUNDER_NAME?.trim();
  const phone = process.env.DEMO_SMS_NUMBER?.trim();
  const live = process.env.DEMO_SMS_ENABLED === 'true' && phone && /^\+[1-9]\d{7,14}$/.test(phone);
  const proof = process.env.APPROVED_CUSTOMER_QUOTE?.trim();
  const source = process.env.APPROVED_CUSTOMER_ATTRIBUTION?.trim();
  const target = active ? '#demo' : '#preview';
  return <main className="dc" id="top">
    <MotionEffects/>
    <header><div className="dc-nav">
      <Brand/>
      <nav><a href="#workspace">Product</a><a href="#calculator">Calculator</a><a href="#how-it-works">How it works</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a></nav>
      <div className="dc-actions"><ThemeSwitch/><a href="/login">Log in</a><a className="dc-btn" href={active ? target : '#pricing'}>{active ? 'Request early access' : 'View pricing'} <Icon name="arrow"/></a></div>
    </div></header>
    <section className="dc-hero">
      <div className="dc-intro">
      <div className="dc-pill"><i/> Early access for roofing teams</div>
      <h1>Stop losing roofing jobs<br/> <span>to missed calls.</span></h1>
      <p>AutomataFlow texts missed callers, asks about the damage and helps homeowners book inspections while your crew stays on the roof.</p>
      <div className="dc-actions"><a className="dc-btn" href={target}>{active ? 'Request early access' : 'Preview the product'} <Icon name="arrow"/></a><VideoDemo/></div>
      <ul className="assurances">{['No app for homeowners','Built for roofers','Urgent leaks go to your team'].map(text=><li key={text}><Icon name="check"/>{text}</li>)}</ul>
      </div>
      <Preview/>
    </section>
    <section className="dc-band problems">
      <div><small>When you can’t pick up</small><h2>Who gets the <em>next call?</em></h2></div>
      <div className="cases">{[
        ['roof','On the roof','You’re replacing shingles when a homeowner calls. A text gives them a way to explain the damage right away.'],
        ['calendar','After hours','A caller needs an estimate after the office closes. They can choose an available inspection time by text.'],
        ['phone','After a storm','Calls arrive together. An active leak is flagged for a person, so it doesn’t wait behind routine estimates.']
      ].map(([icon,title,text])=><div key={icon}><Icon name={icon as keyof typeof paths}/><h3>{title}</h3><p>{text}</p></div>)}</div>
    </section>
    <Calculator/>
    <section className="dc-band dc-split" id="how-it-works">
      <div data-reveal>
        <small>How it works</small>
        <h2>From the first text<br/> to the <em>site visit.</em></h2>
        <div className="dc-steps">{steps.map(([icon,title,copy],i)=><article key={icon}>
          <span>0{i+1}</span><div><h3>{title}</h3><p>{copy}</p></div>
        </article>)}</div>
      </div>
      <div className="dc-photo">
        <div className="dc-receipt"><Icon name="phone"/><div>Active leak reported<small>Team alerted for urgent follow-up</small></div></div>
      </div>
    </section>
    <Workspace/>
    <section className="dc-band compare">
      <div><small>Side by side</small><h2>What changes for <em>your crew?</em></h2></div>
      <table><thead><tr><th scope="col">Manual follow-up</th><th scope="col">With AutomataFlow</th></tr></thead>
      <tbody>{[
        ['Call back when you’re free','An automatic text starts the conversation'],
        ['Collect job details over the phone','The homeowner texts the issue and address'],
        ['Trade calls to find a time','Offer available inspection times by text'],
        ['Listen through voicemails for emergencies','Get an alert when a caller reports an active leak'],
        ['Piece together notes from different phones','Review the conversation in one shared inbox']
      ].map(([before,after])=><tr key={before}><td>{before}</td><td>{after}</td></tr>)}</tbody></table>
      {proof && source && <blockquote>“{proof}”<cite>{source}</cite></blockquote>}
      {live && phone && <PhoneTrial number={phone}/>}
    </section>
    <section className="dc-band dc-split" id="pricing" data-reveal>
      <div><small>Early access pricing</small><h2>One plan for your <em>roofing team.</em></h2><ul className="dc-includes">
        <li><Icon name="check"/>Two-way texting after missed calls</li>
        <li><Icon name="check"/>Job details and conversations in one inbox</li>
        <li><Icon name="check"/>Team alerts for active leaks</li>
        <li><Icon name="check"/>Inspection scheduling by text</li>
      </ul></div>
      <div className="dc-plan">
        <small>Proposed subscription</small>
        <div><strong>$297</strong> / month</div>
        <p>About $9.90 a day over 30 days.</p><p>$300 one-time setup. Phone and messaging charges may apply. We’ll confirm costs before onboarding.</p>
        {active ? <a className="dc-btn" href="#demo">Request early access <Icon name="arrow"/></a> : <VideoDemo/>}
      </div>
    </section>
    <section id="faq" className="dc-band dc-split" data-reveal>
      <div><small>FAQ</small><h2>Common <em>questions.</em></h2></div>
      <div>{faqs.map(({q,a})=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
    </section>
    {active && <section id="demo" className="dc-band dc-split"><div><small>Request early access</small><h2>Let’s talk about <em>your crew.</em></h2>
        <p>Tell us how you handle missed calls today. We’ll review your phone setup and discuss the pilot by email. No payment required.</p>
        {booking && <a href={booking}>Choose a walkthrough time →</a>}
        {support && <p><a href={'mailto:'+support}>{support}</a></p>}
      </div><DemoRequestForm/></section>}
    {!active && <section className="dc-end"><h2>See a missed call become <em>a booking.</em></h2><p>Watch the 64-second walkthrough. No signup required.</p><VideoDemo/></section>}
    <footer><Brand/>{founder && <span>Founded by {founder}</span>}<Policies/>
      <a href={active ? '#demo' : support ? 'mailto:'+support : '#faq'}>{active || support ? 'Contact & support' : 'FAQ'}</a><span>© {new Date().getFullYear()} AutomataFlow AI</span><a href="/login">Operator login</a></footer>
  </main>;
}
