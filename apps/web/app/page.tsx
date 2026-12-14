const modules = [
  { name: 'Customer Intelligence', description: 'Classify enquiries, retrieve approved answers, draft replies, and route uncertain cases to a human.', status: 'Foundation in progress', icon: '◉' },
  { name: 'Recruitment Intelligence', description: 'Extract CV information and prepare evidence-based candidate summaries for recruiter review.', status: 'Planned', icon: '◎' },
  { name: 'Business Operations', description: 'Classify internal requests, coordinate approvals, and record workflow outcomes.', status: 'Planned', icon: '◇' },
];

export default function Home() {
  return <main className="shell">
    <nav className="nav"><div className="brand"><span className="brand-mark">A</span> AutomataFlow <span className="muted">AI</span></div><span className="pill">DEMO ENVIRONMENT</span></nav>
    <section className="hero"><p className="eyebrow">INTELLIGENT BUSINESS AUTOMATION</p><h1>Workflows that think.<br/><span>Operations that flow.</span></h1><p className="intro">One workspace for customer enquiries, recruitment operations, and business process automation — with human oversight built in.</p><div className="hero-actions"><a className="primary" href="#modules">Explore modules <span>↗</span></a><a className="secondary-link" href="/dashboard">Operator dashboard ↗</a><span className="availability"><i/> Mock mode · No paid AI calls</span></div></section>
    <section className="metrics"><div><strong>03</strong><span>Automation modules</span></div><div><strong>01</strong><span>API foundation</span></div><div><strong>100%</strong><span>Human review for high-impact decisions</span></div></section>
    <section id="modules" className="section"><div className="section-heading"><div><p className="eyebrow">PLATFORM CAPABILITIES</p><h2>Three intelligent agents.<br/>One connected system.</h2></div><span className="muted small">01 — 03</span></div><div className="cards">{modules.map((item, index) => <article className="card" key={item.name}><div className="card-top"><span className="module-icon">{item.icon}</span><span className="number">0{index + 1}</span></div><h3>{item.name}</h3><p>{item.description}</p><div className="card-bottom"><span className="status-dot"/>{item.status}</div></article>)}</div></section>
    <footer><span>AutomataFlow AI</span><span>Built for reliable automation · Human oversight by design</span></footer>
  </main>;
}
