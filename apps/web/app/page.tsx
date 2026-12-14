import { demoWebhook } from './demo-config';
import VideoDemo from './components/video-demo';
import DemoRequestForm from './components/demo-request-form';
import MotionEffects from './components/motion-effects';
import InteractiveDemo from './components/interactive-demo';

const workflow = [
  { number: '01', title: 'A call is missed', body: 'A homeowner calls while your team is on a roof, on the road, or already helping another customer.', icon: '↗' },
  { number: '02', title: 'A text conversation starts', body: 'A prompt SMS invites the homeowner to explain what is happening. No app download required.', icon: '✳' },
  { number: '03', title: 'The lead gets qualified', body: 'Collect the issue, property address and urgency. Active leaks are flagged for your team.', icon: '⌕' },
  { number: '04', title: 'An inspection gets booked', body: 'For routine enquiries, offer available times and let the customer choose by text.', icon: '▦' },
];

const capabilities = [
  { number: '01', title: 'Missed-call text-back', body: 'Turn an unanswered call into a timely text conversation, so a potential customer has a clear next step.', icon: '↩', tone: 'mint' },
  { number: '02', title: 'Two-way SMS conversations', body: 'Keep the conversation moving over ordinary text messages. Homeowners do not need another app.', icon: '⌁', tone: 'blue' },
  { number: '03', title: 'Roofing lead qualification', body: 'Gather the damage type, property address and urgency before your team spends time chasing details.', icon: '⌕', tone: 'gold' },
  { number: '04', title: 'Emergency lead escalation', body: 'Flag reports of active leaks and alert your configured business contact for human follow-up.', icon: '!', tone: 'rose' },
  { number: '05', title: 'Inspection booking by text', body: 'Offer available inspection times and let customers select a slot without phone tag.', icon: '▦', tone: 'violet' },
  { number: '06', title: 'A shared lead inbox', body: 'Give your team a place to review conversations, see lead details and take over when a person is needed.', icon: '▤', tone: 'mint' },
];

const faqs = [
  { q: 'Does AutomataFlow replace my current business number?', a: 'Not necessarily. The system is being built to support both a dedicated Twilio number and compatible call-forwarding setups. We will confirm the best configuration for your phone provider before onboarding.' },
  { q: 'Do homeowners need to download an app?', a: 'No. The initial customer experience is SMS-based. Homeowners can reply using the text messaging app already on their phone.' },
  { q: 'What happens when someone reports an active leak?', a: 'The lead is flagged as an emergency, routed away from automated self-booking, and an alert is sent to the configured business contact. Your team remains responsible for contacting the homeowner and deciding the appropriate response.' },
  { q: 'Can it book directly into Google Calendar?', a: 'Google Calendar booking is part of the current implementation. Live calendar connection and appointment creation are being verified in a controlled pilot before general availability.' },
  { q: 'Is the product available now?', a: 'We are preparing an early-access pilot. The development implementation is in place, but live phone and calendar workflows still need real-world verification. We will be transparent about readiness during the demo.' },
  { q: 'Are phone and SMS charges included?', a: 'Any third-party phone number, carrier or SMS usage charges will be explained before onboarding. They may be separate from the software subscription.' },
];

function Brand() {
  return <a className="af-brand" href="#" aria-label="AutomataFlow AI home"><span className="af-brand-mark">A<span /></span><span>automataflow<span className="af-brand-ai">.ai</span></span></a>;
}

function Arrow() {
  return <span aria-hidden="true" className="af-arrow">↗</span>;
}

function ProductPreview() {
  return (
    <div className="af-visual" data-reveal="right" aria-label="Illustrative AutomataFlow lead inbox and SMS conversation">
      <div className="af-visual-orbit af-orbit-one" />
      <div className="af-visual-orbit af-orbit-two" />
      <div className="af-float-tag af-tag-call"><span className="af-tag-icon af-tag-red">↙</span><span><b>Missed call recovered</b><small>New homeowner enquiry</small></span><i>NOW</i></div>
      <div className="af-product-window">
        <div className="af-window-top"><div className="af-window-brand"><span className="af-mini-mark">A</span><b>AutomataFlow</b></div><span className="af-window-status"><i /> SAMPLE UI</span><span className="af-window-dots">•••</span></div>
        <div className="af-window-body">
          <aside className="af-sidebar">
            <span className="af-sidebar-label">WORKSPACE</span>
            <div className="af-side-item af-side-active"><i>▦</i> Inbox <b>8</b></div>
            <div className="af-side-item"><i>◷</i> Bookings</div>
            <div className="af-side-item"><i>♧</i> Contacts</div>
            <div className="af-side-divider" />
            <span className="af-sidebar-label">MANAGE</span>
            <div className="af-side-item"><i>⚙</i> Settings</div>
            <div className="af-side-user"><span>RC</span><div><b>Roofing Co.</b><small>Owner workspace</small></div></div>
          </aside>
          <div className="af-inbox">
            <div className="af-inbox-heading"><div><small>MONDAY, 14 DECEMBER</small><b>Lead inbox</b></div><span className="af-filter-pill">All leads⌄</span></div>
            <div className="af-inbox-stats"><div><small>NEW LEADS</small><b>08</b></div><div><small>NEEDS ATTENTION</small><b className="af-stat-orange">02</b></div><div><small>BOOKED</small><b>05</b></div></div>
            <div className="af-lead-list">
              <div className="af-lead-row af-lead-selected"><span className="af-lead-avatar af-avatar-green">JM</span><span className="af-lead-meta"><b>Jordan Miller</b><small>Water coming through roof…</small></span><span className="af-lead-time">10:42</span><i className="af-unread" /></div>
              <div className="af-lead-row"><span className="af-lead-avatar af-avatar-blue">TS</span><span className="af-lead-meta"><b>Taylor Smith</b><small>Need an inspection quote</small></span><span className="af-lead-time">09:18</span></div>
              <div className="af-lead-row"><span className="af-lead-avatar af-avatar-gold">AW</span><span className="af-lead-meta"><b>Alex Wilson</b><small>Can you check storm damage?</small></span><span className="af-lead-time">Yesterday</span></div>
            </div>
          </div>
          <div className="af-conversation">
            <div className="af-convo-head"><span className="af-lead-avatar af-avatar-green">JM</span><div><b>Jordan Miller</b><small>SMS conversation</small></div><span className="af-convo-more">•••</span></div>
            <div className="af-convo-thread">
              <small className="af-thread-time">TODAY · 10:42 AM</small>
              <div className="af-msg af-msg-out">Hi Jordan — sorry we missed your call. How can we help with your roof?</div>
              <div className="af-msg af-msg-in">There’s water coming in near our bedroom ceiling.</div>
              <div className="af-msg af-msg-out">Is it actively leaking right now? And what’s the property address?</div>
              <div className="af-msg af-msg-in">Yes. 25 Oak Street.</div>
              <div className="af-emergency-chip"><span>!</span><div><b>Emergency lead flagged</b><small>Owner alert · Human follow-up</small></div></div>
            </div>
            <div className="af-convo-input">Reply to Jordan… <span>↑</span></div>
          </div>
        </div>
        <div className="af-window-foot"><span><i /> Illustrative sample workspace</span><span>Lead details · SMS · Handoff</span></div>
      </div>
      <div className="af-float-tag af-tag-booking"><span className="af-booking-icon">▦</span><span><b>Inspection selected</b><small>Thursday · 9:00 AM</small></span><i>✓</i></div>
      <div className="af-visual-caption">A clearer path from missed call to next step.</div>
    </div>
  );
}

export default function Home() {
  const active = Boolean(demoWebhook());
  const target = active ? '#demo' : '#interactive-demo';
  return (
    <main className="af-site">
      <MotionEffects />
      <div className="af-announcement"><span className="af-announcement-pill">EARLY ACCESS</span><span>Explore the roofing pilot. No signup needed.</span><a href="#interactive-demo">Try it <Arrow /></a></div>
      <header className="af-header">
        <nav className="af-nav af-container" aria-label="Main navigation">
          <Brand />
          <div className="af-nav-links"><a href="#product">Product</a><a href="#how-it-works">How it works</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a></div>
          <div className="af-nav-actions"><a className="af-login" href="/login">Log in</a><a className="af-button af-button-nav" href={target}>{active ? 'Request demo' : 'Try demo'} <Arrow /></a></div>
        </nav>
      </header>

      <section className="af-hero-modern af-hero-cunda">
        <div className="af-container af-hero">
          <div className="af-hero-copy" data-reveal>
            <div className="af-hero-kicker">
              <div className="af-eyebrow"><span /> THE LEAD RECOVERY SYSTEM FOR ROOFERS</div>
              <span className="af-hero-live"><i /> EARLY ACCESS PILOT</span>
            </div>
            <h1>Turn missed calls into <em>booked roof inspections.</em></h1>
            <p className="af-hero-description">While your crew is on the roof, AutomataFlow texts missed callers, collects job details and helps homeowners book an inspection. Urgent leaks go straight to your team.</p>
            <div className="af-hero-actions">
              <a className="af-button" href={target}>{active ? 'Request a walkthrough' : 'Try the interactive demo'} <Arrow /></a>
              <VideoDemo />
            </div>
            <div className="af-hero-trust">
              <span><i>✓</i> Homeowners just text back</span>
              <span><i>✓</i> Urgent leaks flagged for your team</span>
              <span><i>✓</i> Inspection scheduling workflow</span>
            </div>
            <p className="af-response-note">Designed around a sub-60-second response target. Actual delivery depends on carrier and service availability.</p>
          </div>
          <div className="af-hero-showcase" data-reveal="up">
            <div className="af-showcase-topline"><span><i /> LIVE PRODUCT PREVIEW</span><span>LEAD INBOX · SMS · EMERGENCY HANDOFF</span></div>
            <ProductPreview />
            <div className="af-showcase-caption"><span>01</span> From the first missed call to a clear next step.</div>
          </div>
        </div>
      </section>

      <section className="af-proof-strip"><div className="af-container af-proof-inner" data-reveal><span>ONE FOCUSED WORKFLOW</span><b>Missed call</b><i>→</i><b>Text conversation</b><i>→</i><b>Qualified lead</b><i>→</i><b>Inspection booking</b><span className="af-proof-end">WITHOUT ANOTHER APP FOR HOMEOWNERS</span></div></section>

      <InteractiveDemo />

      <section className="af-section af-container" id="product">
        <div className="af-section-intro" data-reveal><div><span className="af-eyebrow">BUILT AROUND THE MOMENT THAT MATTERS</span><h2>Your crew is busy.<br/><em>Your leads shouldn’t wait.</em></h2></div><p>Roofing work happens out in the field. When the phone rings at the wrong moment, AutomataFlow gives the homeowner a helpful next step and gives your team the context to follow up.</p></div>
        <div className="af-problem-grid">
          <article className="af-problem-card af-problem-dark" data-reveal><span className="af-card-overline">THE OLD WAY</span><div className="af-problem-illustration"><span className="af-phone-ring">⌕</span><span className="af-ring-line" /></div><h3>Miss the call.<br/>Lose the moment.</h3><p>A homeowner calls three roofers. Whoever responds first may get the chance to inspect the roof.</p><span className="af-card-bottom">Missed call → voicemail → maybe a callback</span></article>
          <article className="af-problem-card af-problem-green" data-reveal><span className="af-card-overline">WITH AUTOMATAFLOW</span><div className="af-problem-illustration"><span className="af-message-symbol">↗</span><span className="af-message-line">A text is on its way</span></div><h3>Start the conversation.<br/>Keep the lead moving.</h3><p>When a call goes unanswered, an SMS invites the homeowner to share the issue and take the next step.</p><span className="af-card-bottom">Missed call → text → qualified lead</span></article>
        </div>
      </section>

      <section className="af-workflow-section" id="how-it-works"><div className="af-container">
        <div className="af-centered-heading" data-reveal><span className="af-eyebrow">HOW IT WORKS</span><h2>Four steps. One smoother<br/><em>customer journey.</em></h2><p>From the first unanswered call to a scheduled inspection, the workflow keeps the next step clear.</p></div>
        <div className="af-workflow-grid">{workflow.map((item) => <article className="af-workflow-card" data-reveal key={item.number}><div className="af-workflow-top"><span className="af-workflow-icon">{item.icon}</span><span>{item.number}</span></div><h3>{item.title}</h3><p>{item.body}</p></article>)}</div>
      </div></section>

      <section className="af-section af-container" id="features">
        <div className="af-section-intro af-reveal"><div><span className="af-eyebrow">A PRACTICAL TOOLKIT FOR ROOFING TEAMS</span><h2>More than a text.<br/><em>A better handoff.</em></h2></div><p>AutomataFlow is designed to handle the first response and organise the information your team needs — while keeping people in control when judgement matters.</p></div>
        <div className="af-capability-grid">{capabilities.map((item) => <article className="af-capability-card" data-reveal key={item.number}><div className="af-capability-top"><span className={'af-capability-icon af-tone-' + item.tone}>{item.icon}</span><span>{item.number}</span></div><h3>{item.title}</h3><p>{item.body}</p></article>)}</div>
      </section>

      <section className="af-dashboard-section"><div className="af-container af-dashboard-layout">
        <div className="af-dashboard-copy" data-reveal="left"><span className="af-eyebrow">YOUR TEAM STAYS IN CONTROL</span><h2>See the lead.<br/><em>Own the next step.</em></h2><p>When a conversation needs a person, your team can review the transcript, see the customer’s details and take over from one operator workspace.</p><ul><li><span>✓</span> Prioritised lead handoffs</li><li><span>✓</span> Conversation history in one place</li><li><span>✓</span> Team replies and manual booking tools</li></ul><a className="af-dark-link" href="#interactive-demo">Try the homeowner experience <Arrow /></a></div>
        <div className="af-dashboard-art" data-reveal="right"><div className="af-dash-window"><div className="af-dash-top"><span className="af-mini-mark">A</span><b>Lead overview</b><span className="af-dash-date">THIS WEEK⌄</span></div><div className="af-dash-kpis"><div><small>OPEN LEADS</small><b>12</b><span>Needs follow-up</span></div><div><small>INSPECTIONS</small><b>07</b><span>Scheduled</span></div><div><small>URGENT</small><b className="af-kpi-urgent">02</b><span>Human attention</span></div></div><div className="af-dash-table"><div className="af-dash-table-head"><span>RECENT LEADS</span><span>STATUS</span></div><div><span className="af-dash-customer"><i>JM</i><b>Jordan Miller<small>Active roof leak</small></b></span><span className="af-status af-status-urgent">Urgent</span></div><div><span className="af-dash-customer"><i>TS</i><b>Taylor Smith<small>Inspection enquiry</small></b></span><span className="af-status af-status-booked">Booked</span></div><div><span className="af-dash-customer"><i>AW</i><b>Alex Wilson<small>Storm damage</small></b></span><span className="af-status af-status-new">New</span></div></div><div className="af-dash-bottom"><span><i /> Workspace preview</span><span>Lead activity · SMS inbox</span></div></div><div className="af-dash-float"><span>!</span><div><b>Urgent lead needs attention</b><small>Active leak · Owner alert</small></div></div></div>
      </div></section>

      <section className="af-emergency-band"><div className="af-container af-emergency-inner" data-reveal><div className="af-emergency-icon">!</div><div><span className="af-eyebrow">WHEN IT’S URGENT, PEOPLE TAKE OVER</span><h2>Active leak? <em>Escalate to your team.</em></h2><p>Emergency reports are flagged and sent to your configured business contact. AutomataFlow does not leave urgent enquiries waiting in a routine booking flow.</p></div><span className="af-emergency-label">HUMAN FOLLOW-UP<br/><b>REQUIRED</b></span></div></section>

      <section className="af-section af-container af-pricing-section" id="pricing"><div className="af-section-intro af-reveal"><div><span className="af-eyebrow">CLEAR, SIMPLE PRICING</span><h2>One plan.<br/><em>One important job.</em></h2></div><p>Start with the lead-recovery workflow. No complicated tiers or feature maze. Pilot availability and final terms are confirmed before onboarding.</p></div>
        <div className="af-price-card" data-reveal><div className="af-price-main"><span className="af-price-kicker">AUTOMATAFLOW AI FOR ROOFING</span><div className="af-price-value"><b>$297</b><span>/ month</span></div><p>Proposed standard subscription for the initial missed-call recovery and inspection booking workflow.</p><a className="af-button" href="#demo">{active ? 'Request early access' : 'Explore pilot options'} <Arrow /></a><small>Early-access pilot terms confirmed before onboarding.</small></div><div className="af-price-includes"><div><span>ONE-TIME SETUP</span><b>$300</b><small>Initial phone and workflow configuration.</small></div><div><span>CORE WORKFLOW</span><b>Missed call → inspection</b><small>SMS response, lead qualification, emergency escalation and calendar booking.</small></div><div><span>PHONE & SMS USAGE</span><b>Discussed upfront</b><small>Third-party number, carrier and message charges disclosed before onboarding.</small></div></div></div>
      </section>

      <section className="af-faq-section" id="faq"><div className="af-container af-faq-layout"><div data-reveal="left"><span className="af-eyebrow">QUESTIONS, ANSWERED</span><h2>Good to know<br/><em>before you start.</em></h2><p>We’ll walk through your phone setup, lead flow and calendar during the pilot conversation.</p></div><div className="af-faq-list" data-reveal="right">{faqs.map((item) => <details key={item.q}><summary>{item.q}<span>+</span></summary><p>{item.a}</p></details>)}</div></div></section>

      <section className="af-demo-section" id="demo">
        <div className="af-container af-demo-layout">
          <div className="af-demo-copy" data-reveal="left">
            <span className="af-eyebrow">EARLY ACCESS</span>
            <h2>See how it fits <em>your roofing business.</em></h2>
            <p>Compare the pilot with the way your team handles a missed call today.</p>
            <div className="af-demo-assurances">
              <span>✓ See what the homeowner receives by text</span>
              <span>✓ Follow an inspection booking step by step</span>
              <span>✓ Check when your team needs to step in</span>
            </div>
          </div>
          <div className="af-demo-panel" data-reveal="right">
            {active ? (
              <>
                <div className="af-demo-panel-heading"><div><b>Request a demo</b><small>We’ll email you to arrange a time.</small></div></div>
                <DemoRequestForm />
              </>
            ) : (
              <div className="af-request-result">
                <h3>Take a self-guided tour</h3>
                <p>Live demo requests are paused. Try a simulated call or watch the 64-second walkthrough. No contact details needed.</p>
                <a className="af-button" href="#interactive-demo">Try the demo <Arrow /></a>
                <VideoDemo />
              </div>
            )}
          </div>
        </div>
      </section>

      <footer className="af-footer"><div className="af-container"><div className="af-footer-main" data-reveal><Brand /><p>Helping roofing businesses respond to more leads and book the next inspection.</p><div><a href="#product">Product</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a><a href="/login">Operator login</a></div><a className="af-footer-cta" href={target}>{active ? 'Let’s talk' : 'Try the demo'} <Arrow /></a></div><div className="af-footer-bottom"><span>© {new Date().getFullYear()} AutomataFlow AI. Early-access product; features and availability may change during the pilot.</span><span>Made for the people who keep roofs over our heads.</span></div></div></footer>
    </main>
  );
}
