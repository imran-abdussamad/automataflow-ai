import DemoRequestForm from './components/demo-request-form';

const steps = [
  { number: '01', title: 'A call goes unanswered', description: 'A homeowner calls while your crew is on a roof, driving, or helping another customer.' },
  { number: '02', title: 'A text goes out', description: 'AutomataFlow sends a prompt SMS so the homeowner can explain what is happening.' },
  { number: '03', title: 'The lead gets qualified', description: 'Collect the issue, property address, and urgency. Active leaks are flagged for your team.' },
  { number: '04', title: 'An inspection gets booked', description: 'Offer available inspection times and let the customer choose by text.' },
];

const features = [
  { icon: '↩', title: 'Missed-call text-back', description: 'Turn unanswered calls into live text conversations instead of leaving homeowners wondering if anyone will call back.' },
  { icon: '☷', title: 'Roofing lead qualification', description: 'Collect the damage type, roof or property details, address, and urgency before your team follows up.' },
  { icon: '⚑', title: 'Emergency lead alerts', description: 'Active leaks can be flagged and sent to the configured business contact for prompt human attention.' },
  { icon: '▦', title: 'Inspection booking by SMS', description: 'Offer available inspection slots and let customers choose without a long phone-tag exchange.' },
  { icon: '◷', title: 'Quote follow-up', description: 'Planned follow-up sequences help keep open estimates from quietly going cold.' },
  { icon: '▤', title: 'A clear lead inbox', description: 'Give your team a place to review conversations, see lead details, and take over when a person is needed.' },
];

const faqs = [
  { question: 'Does it replace my existing business phone number?', answer: 'The system is being built to support both a dedicated Twilio number and compatible call-forwarding setups. We will confirm the best configuration for your phone provider before onboarding.' },
  { question: 'Will customers have to download an app?', answer: 'No. The initial experience is SMS-based. Homeowners can reply using the text messaging app already on their phone.' },
  { question: 'What happens when someone reports an active leak?', answer: 'The lead is treated as an emergency, routed away from automated self-booking, and an alert is sent to the configured business contact. Your team remains responsible for contacting the homeowner and deciding the appropriate response.' },
  { question: 'Can it book directly into my calendar?', answer: 'Google Calendar booking is part of the current implementation. Live calendar connection and appointment creation are being verified in a controlled pilot before general availability.' },
  { question: 'Is AutomataFlow AI available to every roofing company today?', answer: 'We are preparing an early-access pilot. The product has a working development implementation, but live phone and calendar workflows still need real-world verification. We will be transparent about readiness during the demo.' },
  { question: 'Are phone and text message charges included?', answer: 'Any third-party phone number, carrier, or SMS usage charges will be explained before onboarding. They may be separate from the software subscription.' },
];

function Brand() {
  return <a className="lp-brand" href="#" aria-label="AutomataFlow AI home"><span className="lp-brand-mark">A</span><span>AutomataFlow <b>AI</b></span></a>;
}

export default function Home() {
  return (
    <main className="lp">
      <header className="lp-nav-wrap">
        <nav className="lp-nav lp-container" aria-label="Main navigation">
          <Brand />
          <div className="lp-nav-links">
            <a href="#how-it-works">How it works</a>
            <a href="#features">Features</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </div>
          <div className="lp-nav-actions">
            <a className="lp-login-link" href="/login">Operator login</a>
            <a className="lp-button lp-button-small" href="#demo">Request a demo <span>↗</span></a>
          </div>
        </nav>
      </header>

      <section className="lp-hero lp-container">
        <div className="lp-hero-copy">
          <div className="lp-eyebrow"><span className="lp-pulse" /> BUILT FOR ROOFING CONTRACTORS <span className="lp-eyebrow-divider">·</span> EARLY ACCESS</div>
          <h1>A missed call shouldn’t become a <em>missed job.</em></h1>
          <p className="lp-hero-lede">Automatically text homeowners when you can’t answer, understand what’s happening on their roof, and help get an inspection on your calendar.</p>
          <div className="lp-hero-actions">
            <a className="lp-button" href="#demo">See if your business is a fit <span>↗</span></a>
            <a className="lp-text-link" href="#how-it-works">See how it works <span>↓</span></a>
          </div>
          <div className="lp-proof-points">
            <span><i>✓</i> SMS-first for homeowners</span>
            <span><i>✓</i> Emergency lead escalation</span>
            <span><i>✓</i> Google Calendar scheduling</span>
          </div>
          <p className="lp-hero-note">Designed around a sub-60-second response target. Actual delivery depends on phone carrier and service availability.</p>
        </div>

        <div className="lp-product-stage" aria-label="Illustrative customer text conversation and inspection booking">
          <div className="lp-stage-glow" />
          <div className="lp-stage-topline"><span className="lp-live-dot" /> ILLUSTRATIVE WORKFLOW <span className="lp-stage-secure">SMS · LEAD RECOVERY</span></div>
          <div className="lp-call-card">
            <div className="lp-call-icon">↙</div>
            <div className="lp-call-copy"><strong>Missed call detected</strong><span>New homeowner enquiry · Just now</span></div>
            <span className="lp-missed-tag">MISSED</span>
          </div>
          <div className="lp-chat-window">
            <div className="lp-chat-head"><div className="lp-chat-avatar">AF</div><div><strong>AutomataFlow AI</strong><span>Roofing enquiry assistant</span></div><span className="lp-chat-status">● Active</span></div>
            <div className="lp-chat-body">
              <div className="lp-chat-time">TODAY · 10:42 AM</div>
              <div className="lp-bubble lp-bubble-out">Hi! Sorry we missed your call. How can we help with your roof today?</div>
              <div className="lp-bubble lp-bubble-in">We have water coming in near the bedroom ceiling.</div>
              <div className="lp-bubble lp-bubble-out">I’m sorry to hear that. Is water actively leaking right now, and what’s the property address?</div>
              <div className="lp-bubble lp-bubble-in">Yes, it’s still leaking. 25 Oak Street.</div>
              <div className="lp-chat-alert"><span>!</span><div><strong>Emergency lead flagged</strong><small>Owner notification · Human follow-up needed</small></div></div>
            </div>
          </div>
          <div className="lp-booking-float">
            <div className="lp-booking-head"><span className="lp-calendar-icon">▦</span><div><strong>Inspection scheduling</strong><small>Example of a routine lead booking</small></div><span className="lp-booked-check">✓</span></div>
            <div className="lp-booking-slot"><span>THU, 9:00 AM</span><b>Inspection slot selected</b></div>
          </div>
          <div className="lp-stage-caption">Illustrative screens. Live pilot configuration may vary.</div>
        </div>
      </section>

      <section className="lp-strip">
        <div className="lp-container lp-strip-inner">
          <span>FOR ROOFING TEAMS THAT CAN’T ANSWER EVERY CALL</span>
          <div><b>Missed call</b><i>→</i><b>Text conversation</b><i>→</i><b>Qualified lead</b><i>→</i><b>Inspection</b></div>
        </div>
      </section>

      <section className="lp-section lp-container" id="how-it-works">
        <div className="lp-section-heading">
          <p className="lp-kicker">A SIMPLE WORKFLOW</p>
          <h2>From “we missed you”<br/><em>to “you’re booked.”</em></h2>
          <p>Your crew stays focused on the job. Homeowners still get a clear next step when the office can’t pick up.</p>
        </div>
        <div className="lp-steps">
          {steps.map((step) => <article className="lp-step" key={step.number}><span className="lp-step-number">{step.number}</span><div className="lp-step-line" /><h3>{step.title}</h3><p>{step.description}</p></article>)}
        </div>
      </section>

      <section className="lp-feature-section" id="features">
        <div className="lp-container">
          <div className="lp-section-heading lp-feature-heading">
            <p className="lp-kicker">LESS CHASING. MORE CLARITY.</p>
            <h2>The follow-through your<br/><em>roofing leads deserve.</em></h2>
            <p>One focused system for capturing enquiries, prioritising urgent jobs, and helping customers take the next step.</p>
          </div>
          <div className="lp-feature-grid">
            {features.map((feature, index) => <article className="lp-feature-card" key={feature.title}><span className="lp-feature-icon">{feature.icon}</span><span className="lp-feature-index">0{index + 1}</span><h3>{feature.title}</h3><p>{feature.description}</p></article>)}
          </div>
        </div>
      </section>

      <section className="lp-emergency-section">
        <div className="lp-container lp-emergency-inner">
          <div className="lp-emergency-symbol">!</div>
          <div className="lp-emergency-copy"><p className="lp-kicker">URGENT MEANS HUMAN ATTENTION</p><h2>Active leak? <em>Bring your team in.</em></h2><p>When a homeowner reports an active leak, the workflow flags the lead and alerts your configured business contact. The system does not leave an urgent situation waiting in an automated booking queue.</p></div>
          <div className="lp-emergency-side"><span>PRIORITY</span><strong>Emergency</strong><small>Human follow-up required</small></div>
        </div>
      </section>

      <section className="lp-section lp-container lp-pricing-section" id="pricing">
        <div className="lp-section-heading">
          <p className="lp-kicker">STRAIGHTFORWARD PRICING</p>
          <h2>One plan. One job:<br/><em>win back the lead.</em></h2>
          <p>Simple proposed pricing for roofing businesses that want a better way to respond to missed calls.</p>
        </div>
        <div className="lp-price-card">
          <div className="lp-price-main"><span className="lp-price-label">AUTOMATAFLOW AI · ROOFING</span><div className="lp-price"><strong>$297</strong><span>/ month</span></div><p>Everything in the initial lead-recovery workflow, in one straightforward plan.</p><a className="lp-button" href="#demo">Discuss early access <span>↗</span></a><small>Proposed standard subscription. Pilot terms confirmed before onboarding.</small></div>
          <div className="lp-price-details"><div><span>ONE-TIME SETUP</span><strong>$300</strong><small>Initial phone and workflow configuration.</small></div><div><span>INCLUDED WORKFLOW</span><strong>Missed call → booked inspection</strong><small>SMS response, lead qualification, emergency escalation and calendar booking.</small></div><div><span>THIRD-PARTY USAGE</span><strong>Discussed upfront</strong><small>Any phone number, carrier and SMS usage charges will be disclosed before onboarding.</small></div></div>
        </div>
      </section>

      <section className="lp-faq-section" id="faq">
        <div className="lp-container lp-faq-layout">
          <div className="lp-section-heading"><p className="lp-kicker">GOOD QUESTIONS</p><h2>Before you<br/><em>get started.</em></h2><p>We’ll walk through your phone setup, lead flow and calendar during the pilot conversation.</p></div>
          <div className="lp-faq-list">{faqs.map((faq) => <details key={faq.question}><summary>{faq.question}<span>+</span></summary><p>{faq.answer}</p></details>)}</div>
        </div>
      </section>

      <section className="lp-demo-section" id="demo">
        <div className="lp-container lp-demo-layout">
          <div className="lp-demo-copy"><p className="lp-kicker">EARLY-ACCESS PILOT</p><h2>Let’s stop good leads from <em>going cold.</em></h2><p>Tell us a little about your roofing business. We’ll use it to understand your call flow and see whether AutomataFlow AI is a fit.</p><div className="lp-demo-points"><span>✓ No obligation to buy</span><span>✓ Walk through your current missed-call process</span><span>✓ Clear pilot scope before anything goes live</span></div></div>
          <div className="lp-demo-form-wrap"><div className="lp-form-heading"><strong>Request a demo</strong><span>Usually takes less than a minute</span></div><DemoRequestForm /></div>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner"><Brand /><p>Built for roofing businesses that want to respond faster and book more inspections.</p><div><a href="#how-it-works">How it works</a><a href="#pricing">Pricing</a><a href="/login">Operator login</a></div><small>© {new Date().getFullYear()} AutomataFlow AI. Early-access product; features and availability may change during the pilot.</small></div>
      </footer>
    </main>
  );
}
