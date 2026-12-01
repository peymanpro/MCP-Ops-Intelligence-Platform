import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  analyzeIncident, formatTimestamp, getSession, isValidServiceId, login, logout,
  type EvidenceItem, type IncidentResult, type ProviderState
} from "./api";

const sourceMeta = [
  { key: "statuspage", label: "Statuspage", detail: "Service status & incidents", icon: "◉" },
  { key: "github", label: "GitHub", detail: "Repository activity", icon: "⌘" },
  { key: "githubActions", label: "GitHub Actions", detail: "Workflow execution", icon: "▤" }
] as const;

const severityOrder = ["critical", "high", "medium", "low", "info"] as const;

function humanize(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function stateClass(value: ProviderState | undefined): string {
  return value === "available" ? "state-ok" :
    value === "partial" ? "state-warning" :
    value === "unavailable" ? "state-danger" : "state-muted";
}

function LoginScreen({ onLogin }: { onLogin: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(password);
      onLogin();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-card">
        <div className="brand-lockup"><span className="brand-symbol">MCP</span><span>OPS INTELLIGENCE PLATFORM</span></div>
        <div className="auth-kicker">OPERATIONS INTELLIGENCE</div>
        <h1>Welcome back.</h1>
        <p className="muted">Sign in to review operational evidence and incident analysis.</p>
        <form onSubmit={submit} className="auth-form">
          <label htmlFor="password">Dashboard password</label>
          <input id="password" type="password" value={password} autoComplete="current-password"
            onChange={(event) => setPassword(event.target.value)} required minLength={16} />
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <button className="primary-button wide" type="submit" disabled={busy || password.length < 16}>
            {busy ? "Verifying…" : "Access console"} <span aria-hidden="true">→</span>
          </button>
        </form>
        <p className="auth-footnote">Protected session · HttpOnly cookie · No browser-stored API keys</p>
      </div>
    </main>
  );
}

function SourceCard({ label, detail, icon, state }: {
  label: string; detail: string; icon: string; state: ProviderState | undefined;
}) {
  return (
    <article className="source-card">
      <div className="source-icon">{icon}</div>
      <div className="source-copy"><strong>{label}</strong><span>{detail}</span></div>
      <span className={"status-tag " + stateClass(state)}><i />{humanize(state ?? "not queried")}</span>
    </article>
  );
}

function EvidenceRow({ item, index }: { item: EvidenceItem; index: number }) {
  return (
    <article className="evidence-item">
      <div className="evidence-index">{String(index + 1).padStart(2, "0")}</div>
      <div className="evidence-line"><span className={"evidence-dot dot-" + item.source} /></div>
      <div className="evidence-content">
        <div className="evidence-meta">
          <span>{humanize(item.source)}</span><span className="meta-separator">/</span>
          <span>{humanize(item.kind)}</span><time>{formatTimestamp(item.eventAt ?? item.observedAt)}</time>
        </div>
        <h4><a href={item.url} target="_blank" rel="noreferrer">{item.title}<span aria-hidden="true"> ↗</span></a></h4>
        {item.summary && <p>{item.summary}</p>}
        <div className="evidence-footer">
          <code>{item.evidenceId}</code>
          {item.status && <span className="status-text">{humanize(item.status)}</span>}
        </div>
      </div>
    </article>
  );
}

function App() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [serviceId, setServiceId] = useState("github-platform");
  const [lookbackHours, setLookbackHours] = useState(24);
  const [result, setResult] = useState<IncidentResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    getSession().then((session) => setAuthenticated(session.authenticated))
      .catch(() => setAuthenticated(false))
      .finally(() => setCheckingSession(false));
  }, []);

  const evidenceById = useMemo(() => {
    const map = new Map<string, EvidenceItem>();
    result?.brief.evidence.forEach((item) => map.set(item.evidenceId, item));
    return map;
  }, [result]);

  async function runAnalysis(event: FormEvent) {
    event.preventDefault();
    if (!isValidServiceId(serviceId)) {
      setError("Use a configured service ID containing lower-case letters, numbers, and hyphens.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = await analyzeIncident(serviceId, lookbackHours);
      setResult(next);
      setNotice(next.analysisStatus === "available"
        ? "Evidence collection and model analysis completed."
        : "Evidence collection completed. LLM provider is not configured; model analysis is disabled.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Analysis request failed");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    try { await logout(); } finally {
      setAuthenticated(false);
      setResult(null);
    }
  }

  if (checkingSession) {
    return <main className="loading-shell"><div className="loading-mark">OC</div><span>Checking secure session…</span></main>;
  }
  if (!authenticated) return <LoginScreen onLogin={() => setAuthenticated(true)} />;

  const brief = result?.brief;
  const analysis = result?.analysis;
  const sortedFindings = [...(analysis?.findings ?? [])].sort((a, b) =>
    severityOrder.indexOf(a.severity as typeof severityOrder[number]) -
    severityOrder.indexOf(b.severity as typeof severityOrder[number])
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand-lockup" href="/dashboard/"><span className="brand-symbol">MCP</span><span>OPS INTELLIGENCE PLATFORM</span></a>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <a href="#overview" className="nav-item active"><span>◫</span> Overview</a>
          <a href="#analysis" className="nav-item"><span>◈</span> Incident analysis</a>
          <a href="#evidence" className="nav-item"><span>⌁</span> Evidence timeline</a>
        </nav>
        <div className="sidebar-spacer" />
        <div className="security-note"><span className="security-icon">⌑</span><div><strong>Read-only by design</strong><small>Evidence collection only. No production mutations.</small></div></div>
        <button className="signout-button" onClick={signOut}>↗ <span>Sign out</span></button>
        <div className="sidebar-version">OPS CONTEXT · 0.1.0</div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> <strong>Operations overview</strong></div>
          <div className="topbar-actions"><span className="secure-pill"><i /> Secure session</span><span className="avatar">OC</span></div>
        </header>

        <div className="page-content">
          <section className="page-heading" id="overview">
            <div>
              <div className="eyebrow"><span className="eyebrow-mark" /> OPERATIONAL INTELLIGENCE</div>
              <h1>Operations overview</h1>
              <p>One evidence-based view across service health, repository activity, and CI execution.</p>
            </div>
            <div className="heading-stamp"><span>LIVE WORKSPACE</span><strong>READ ONLY</strong></div>
          </section>

          <section className="query-panel">
            <div className="query-title"><div><span className="step-count">01</span><div><h2>Investigate a service</h2><p>Collect evidence first, then request a grounded AI assessment.</p></div></div></div>
            <form className="query-form" onSubmit={runAnalysis}>
              <div className="field">
                <label htmlFor="serviceId">SERVICE IDENTIFIER</label>
                <input id="serviceId" value={serviceId} onChange={(event) => setServiceId(event.target.value)}
                  placeholder="github-platform" spellCheck={false} autoComplete="off" />
                <small>Must match a service configured by the operator.</small>
              </div>
              <div className="field field-window">
                <label htmlFor="lookback">LOOKBACK WINDOW</label>
                <select id="lookback" value={lookbackHours} onChange={(event) => setLookbackHours(Number(event.target.value))}>
                  <option value={24}>Last 24 hours</option><option value={48}>Last 48 hours</option>
                  <option value={72}>Last 3 days</option><option value={168}>Last 7 days</option>
                </select>
                <small>UTC time window used for source collection.</small>
              </div>
              <button className="primary-button analyze-button" type="submit" disabled={busy}>
                {busy ? <><span className="spinner" /> Collecting evidence…</> : <>Collect evidence &amp; analyze <span>→</span></>}
              </button>
            </form>
            {error && <div className="alert alert-error" role="alert">{error}</div>}
            {notice && <div className="inline-notice" role="status"><span>✓</span>{notice}</div>}
          </section>

          <section className="section-block">
            <div className="section-head"><div><div className="section-overline">02 / SOURCE COVERAGE</div><h2>Evidence providers</h2></div>
              <span className="section-caption">{brief ? "Observed " + formatTimestamp(brief.generatedAt) : "Awaiting first collection"}</span></div>
            <div className="source-grid">
              {sourceMeta.map((source) => <SourceCard key={source.key} label={source.label} detail={source.detail}
                icon={source.icon} state={brief?.sourceStatus[source.key]} />)}
            </div>
          </section>

          <section className="section-block metrics-block">
            <div className="section-head"><div><div className="section-overline">03 / CURRENT SNAPSHOT</div><h2>Operational signals</h2></div>
              <span className="section-caption">{brief ? humanize(brief.dataCompleteness) + " data" : "No data collected"}</span></div>
            <div className="metric-grid">
              <article className="metric-card"><span>DATA COMPLETENESS</span><strong>{brief ? humanize(brief.dataCompleteness) : "—"}</strong><small>Across configured providers</small></article>
              <article className="metric-card"><span>EVIDENCE RECORDS</span><strong>{brief ? brief.evidence.length : "—"}</strong><small>Individually traceable items</small></article>
              <article className="metric-card"><span>OPERATIONAL SIGNALS</span><strong>{brief ? brief.signals.length : "—"}</strong><small>Signals derived from evidence</small></article>
              <article className="metric-card"><span>WORKFLOW RUNS</span><strong>{brief ? brief.workflowRunsTotalCount : "—"}</strong><small>Reported in selected window</small></article>
            </div>
          </section>

          <section className="section-block analysis-section" id="analysis">
            <div className="section-head"><div><div className="section-overline">04 / MODEL ASSESSMENT</div><h2>Incident intelligence</h2></div>
              {analysis
                ? <span className={"assessment-tag assessment-" + analysis.assessment}>{humanize(analysis.assessment)}</span>
                : result && <span className="assessment-tag">Evidence-only mode · LLM not configured</span>}</div>
            {analysis ? (
              <div className="analysis-grid">
                <div className="analysis-summary">
                  <div className="summary-label">EXECUTIVE SUMMARY</div>
                  <p>{analysis.executiveSummary}</p>
                  <div className="confidence-row"><span>MODEL CONFIDENCE</span><strong>{humanize(analysis.confidence)}</strong></div>
                  <div className="confidence-track"><span style={{ width: analysis.confidence === "high" ? "88%" : analysis.confidence === "moderate" ? "62%" : "30%" }} /></div>
                  <div className="boundary-note"><span>ⓘ</span> Temporal proximity is context, not proof of causation. Validate each item against its source.</div>
                </div>
                <div className="findings-panel">
                  <div className="panel-title">PRIORITIZED FINDINGS <span>{analysis.findings.length}</span></div>
                  {sortedFindings.length ? sortedFindings.map((finding, index) => (
                    <article className="finding-row" key={finding.statement + index}>
                      <span className={"severity-marker severity-" + finding.severity} />
                      <div><div className="finding-meta">{finding.severity.toUpperCase()}</div><p>{finding.statement}</p>
                        <div className="citation-list">{finding.evidenceIds.map((id) => {
                          const evidence = evidenceById.get(id);
                          return <a key={id} href={evidence?.url ?? "#evidence"} target={evidence ? "_blank" : undefined} rel="noreferrer">{id}</a>;
                        })}</div>
                      </div>
                    </article>
                  )) : <p className="empty-copy">No findings were returned for this window.</p>}
                </div>
                <div className="actions-panel">
                  <div className="panel-title">RECOMMENDED ACTIONS <span>{analysis.recommendedActions.length}</span></div>
                  {analysis.recommendedActions.length ? analysis.recommendedActions.map((action, index) => (
                    <article className="action-row" key={action.action + index}>
                      <span className={"priority-chip priority-" + action.priority}>{action.priority.toUpperCase()}</span>
                      <div><p>{action.action}</p><small>{action.rationaleEvidenceIds.length ? action.rationaleEvidenceIds.join(" · ") : "No direct evidence reference"}</small></div>
                    </article>
                  )) : <p className="empty-copy">No recommended actions.</p>}
                </div>
                <div className="uncertainties-panel">
                  <div className="panel-title">OPEN UNCERTAINTIES <span>{analysis.uncertainties.length}</span></div>
                  {analysis.uncertainties.length ? <ul>{analysis.uncertainties.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p className="empty-copy">No additional uncertainties reported.</p>}
                </div>
              </div>
            ) : <div className="empty-state">
              <div className="empty-orbit">◈</div>
              <strong>{result ? "Evidence collected · model analysis unavailable" : "Analysis will appear here"}</strong>
              <p>{result
                ? "The verified incident brief is available below. Configure an OpenAI-compatible provider on the server to enable AI assessment; no browser-side key is needed."
                : "Run an investigation to build a source-backed incident brief and receive a structured assessment."}</p>
            </div>}
          </section>

          <section className="section-block" id="evidence">
            <div className="section-head"><div><div className="section-overline">05 / SOURCE MATERIAL</div><h2>Evidence timeline</h2><p className="section-subtitle">Original records, source links, and provider-reported timestamps.</p></div>
              {brief && <span className="count-pill">{brief.evidence.length} RECORDS</span>}</div>
            {brief?.evidence.length ? <div className="timeline">
              {brief.evidence.map((item, index) => <EvidenceRow item={item} index={index} key={item.evidenceId} />)}
            </div> : <div className="empty-state compact"><div className="empty-orbit">⌁</div><strong>No evidence collected yet</strong><p>Run incident analysis to load the evidence timeline.</p></div>}
          </section>

          {brief?.limitations.length ? <section className="limitations-panel">
            <div><span className="section-overline">SOURCE LIMITATIONS</span><h2>What this data cannot establish</h2></div>
            <ul>{brief.limitations.map((limitation, index) => <li key={index}>{limitation}</li>)}</ul>
          </section> : null}
          <footer className="page-footer"><span>MCP OPS INTELLIGENCE PLATFORM · EVIDENCE-FIRST OPERATIONS</span><span>READ-ONLY · TRACEABLE · EXPLICIT ABOUT UNCERTAINTY</span></footer>
        </div>
      </main>
    </div>
  );
}

export default App;
