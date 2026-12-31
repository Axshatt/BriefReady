import { useState } from "react";
import {
  ArrowRight,
  Braces,
  Check,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  Code2,
  LayoutDashboard,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Workflow,
  Wrench,
} from "lucide-react";
import {
  CrowdCanvas,
  DEFAULT_CROWD_SPRITE,
} from "./components/ui/skiper39";

type Props = {
  onLogin: () => void;
  onSignup: () => void;
  onExplore: () => void;
};

const examples = [
  {
    id: "compile",
    step: "01 · Compile",
    cta: "Launch Compile Mode",
    title: "Catch contradictions before engineering starts",
    tone: "error",
    description:
      "Write or paste your project brief in a Monaco-style editor. The Python Rules Engine flags conflicting statements, vague performance targets, and missing constraints with line-level precision.",
  },
  {
    id: "graph",
    step: "02 · Graph",
    cta: "Launch Graph Mode",
    title: "Understand downstream impact at a glance",
    tone: "warning",
    description:
      "Inspect explicit and inferred requirement dependencies on an interactive canvas. Spot blocked nodes, unclear prerequisites, and circular chains before sprint planning.",
  },
  {
    id: "resolve",
    step: "03 · Resolve",
    cta: "Launch Resolve Mode",
    title: "Verify every fix before it ships to the brief",
    tone: "success",
    description:
      "Step through prioritized issues one by one. Answer targeted clarification prompts, preview the exact before-and-after diff, and recompile to verify the diagnostic is gone.",
  },
] as const;

const rules = [
  {
    code: "BR303",
    title: "Contradiction",
    description:
      "Detects conflicting policies such as guest checkout alongside mandatory login.",
    badge: "Error",
    tone: "error",
  },
  {
    code: "BR501",
    title: "Circular dependency",
    description:
      "Highlights circular prerequisite chains before architecture lock-in.",
    badge: "Error",
    tone: "error",
  },
  {
    code: "BR101",
    title: "Unmeasurable criterion",
    description:
      "Flags subjective adjectives like “fast” or “secure” without thresholds.",
    badge: "Warning",
    tone: "warning",
  },
  {
    code: "BR401",
    title: "Duplicate requirement",
    description:
      "Catches repeated statements so requirements stay normalized and traceable.",
    badge: "Warning",
    tone: "warning",
  },
] as const;

const revisionBars = [
  { label: "v0.1", height: 26, verified: false },
  { label: "v0.2", height: 38, verified: false },
  { label: "v0.3", height: 50, verified: false },
  { label: "v0.4", height: 58, verified: false },
];

function Brand() {
  return (
    <span className="landing-brand">
      <Braces size={19} strokeWidth={2.4} /> BriefReady
    </span>
  );
}

export function Landing({ onLogin, onSignup, onExplore }: Props) {
  const [fixedPreview, setFixedPreview] = useState(false);
  const [billingAnnual, setBillingAnnual] = useState(false);
  const [highlightPulse, setHighlightPulse] = useState(false);

  const replayHighlight = () => {
    setHighlightPulse(false);
    requestAnimationFrame(() => setHighlightPulse(true));
  };

  const readiness = fixedPreview ? 94 : 65;
  const errors = fixedPreview ? 0 : 1;
  const warnings = fixedPreview ? 0 : 1;
  const barHeight = fixedPreview ? 92 : 64;

  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-nav">
          <a href="#top" aria-label="BriefReady home">
            <Brand />
          </a>
          <nav aria-label="Main navigation">
            <a href="#compile">Compile</a>
            <a href="#graph">Graph</a>
            <a href="#resolve">Resolve</a>
            <a href="#pricing">Plans</a>
            <button onClick={onExplore}>Workspace</button>
            <button onClick={onLogin}>Sign in</button>
          </nav>
          <button className="primary" onClick={onSignup}>
            Try BriefReady
          </button>
        </div>
      </header>

      <section className="landing-hero" id="top">
        <span className="landing-eyebrow">
          REQUIREMENTS COMPILER &amp; RESOLVER
        </span>
        <h1>Compile your project brief before development begins</h1>
        <p>
          All-in-one specification workspace for detecting contradictions,
          mapping requirement dependencies, and resolving ambiguity before a
          single line of code is written.
        </p>
        <div className="landing-cta">
          <button className="primary" onClick={onSignup}>
            Try BriefReady <ArrowRight size={14} />
          </button>
          <button className="secondary" onClick={onExplore}>
            Explore workspace
          </button>
        </div>

        <div
          className="landing-preview"
          aria-label="Illustrative example of a compiled brief"
        >
          <div className="preview-frame-body">
            <aside className="preview-left">
              <div className="preview-project">
                <Braces size={15} />
                <span>
                  <b>online-store</b>
                  <small>{fixedPreview ? "Revision 02" : "Revision 01"}</small>
                </span>
              </div>
              <div className="preview-nav-item active">
                <LayoutDashboard size={13} /> Overview
              </div>
              <div className="preview-nav-item">
                <Code2 size={13} /> Compile
                <span className={"preview-count " + (errors ? "error" : "success")}>
                  {errors + warnings}
                </span>
              </div>
              <div className="preview-nav-item">
                <Workflow size={13} /> Graph
                <span className="preview-count">6</span>
              </div>
              <div className="preview-nav-item">
                <CircleHelp size={13} /> Resolve
                <span className="preview-count">{errors + warnings}</span>
              </div>
              <span className="preview-left-label">TOOLS</span>
              <div className="preview-nav-item">
                <CircleAlert size={13} /> Diagnostics
              </div>
              <div className="preview-nav-item">
                <SlidersHorizontal size={13} /> Requirements
              </div>
              <div className="preview-nav-item">
                <Terminal size={13} /> Rules Engine
              </div>
            </aside>

            <div className="preview-main">
              <div className="preview-frame-head">
                <div className="preview-crumb">
                  <b>Overview</b>
                  <span>
                    {fixedPreview ? "Rev 02" : "Rev 01"} · brief.txt
                  </span>
                </div>
                <div className="preview-head-actions">
                  <span className="preview-search">
                    <Search size={12} /> Search rules, requirements…
                    <kbd>⌘K</kbd>
                  </span>
                  <button onClick={onExplore}>
                    <Code2 size={12} /> Compile
                  </button>
                </div>
              </div>

              <div className="preview-stat">
                <span>
                  Readiness score
                  <strong>
                    {readiness}%
                    <small className="success-text">
                      {fixedPreview ? "+29.0%" : "+14.2%"}
                    </small>
                  </strong>
                </span>
                <span>
                  Blocking errors
                  <strong className={errors ? "error-text" : "success-text"}>
                    {errors}
                    {errors ? (
                      <small className="preview-code-pill error">BR303</small>
                    ) : (
                      <small className="preview-code-pill success">Clear</small>
                    )}
                  </strong>
                </span>
                <span>
                  Warnings
                  <strong className={warnings ? "warning-text" : "success-text"}>
                    {warnings}
                    {warnings ? (
                      <small className="preview-code-pill warning">BR101</small>
                    ) : (
                      <small className="preview-code-pill success">Clear</small>
                    )}
                  </strong>
                </span>
                <span>
                  Requirements
                  <strong>
                    6<small className="muted">100% traced</small>
                  </strong>
                </span>
              </div>

              <div className="preview-workspace preview-dashboard">
                <div className="preview-chart-card">
                  <div className="row-between">
                    <div>
                      <b>Readiness across revisions</b>
                      <div className="preview-legend">
                        <span>
                          <i className="dot success" /> Verified
                        </span>
                        <span>
                          <i className="dot neutral" /> Open issues
                        </span>
                      </div>
                    </div>
                    <div
                      className="preview-rev-toggle"
                      role="group"
                      aria-label="Preview revision toggle"
                    >
                      <button
                        type="button"
                        className={!fixedPreview ? "active" : ""}
                        onClick={() => setFixedPreview(false)}
                      >
                        Rev 01
                      </button>
                      <button
                        type="button"
                        className={fixedPreview ? "active" : ""}
                        onClick={() => setFixedPreview(true)}
                      >
                        Rev 02 (Fixed)
                      </button>
                    </div>
                  </div>
                  <div className="preview-chart-note">
                    <span>
                      {fixedPreview
                        ? "Selected Rev 02 · BR303 & BR101 cleared"
                        : "Selected Rev 01 · Line 3–4"}
                    </span>
                    <strong className={fixedPreview ? "success-text" : ""}>
                      {readiness}% readiness
                    </strong>
                  </div>
                  <div className="preview-bars" aria-hidden="true">
                    {revisionBars.map((b) => (
                      <div className="preview-bar-col" key={b.label}>
                        <div className="preview-bar-track">
                          <span style={{ height: b.height + "%" }} />
                        </div>
                        <small>{b.label}</small>
                      </div>
                    ))}
                    <div className="preview-bar-col selected">
                      <div className="preview-bar-track">
                        <span
                          className={fixedPreview ? "verified" : "active"}
                          style={{ height: barHeight + "%" }}
                        />
                      </div>
                      <small>{fixedPreview ? "Rev 02" : "Rev 01"}</small>
                    </div>
                    <div className="preview-bar-col">
                      <div className="preview-bar-track">
                        <span className="target" style={{ height: "100%" }} />
                      </div>
                      <small>Target</small>
                    </div>
                  </div>
                </div>

                <div className="preview-quick-grid">
                  <button type="button" onClick={onExplore}>
                    <Code2 size={18} />
                    <b>Open compiler</b>
                  </button>
                  <button type="button" onClick={onExplore}>
                    <Workflow size={18} />
                    <b>Inspect graph</b>
                  </button>
                  <button type="button" onClick={onExplore}>
                    <Wrench size={18} />
                    <b>Resolve BR303</b>
                  </button>
                  <button type="button" onClick={onExplore}>
                    <ShieldCheck size={18} />
                    <b>Verify spec</b>
                  </button>
                </div>
              </div>

              <div className="preview-frame-status">
                <span className="dot success" /> Python Rules Engine active ·
                illustrative sample data
                <span className="preview-status-right">99.9% deterministic</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-section landing-workflow" id="workflow">
        <div className="landing-inner">
          <span className="landing-eyebrow">WORKFLOW</span>
          <h2>Three perspectives on one evolving specification</h2>
          <p className="landing-section-intro">
            Move seamlessly from raw prose to verified engineering requirements
            without switching tools or losing line-level traceability.
          </p>
          {examples.map((example) => (
            <article
              id={example.id}
              className="landing-flowcard"
              key={example.id}
            >
              <div>
                <span className={"landing-mode-tag " + example.tone}>
                  <span className={"dot " + example.tone} />
                  {example.step}
                </span>
                <h3>{example.title}</h3>
                <p>{example.description}</p>
                <div className="landing-flow-actions">
                  <button className="text-button" onClick={onExplore}>
                    {example.cta} <ArrowRight size={14} />
                  </button>
                  {example.id === "compile" && (
                    <button
                      type="button"
                      className="landing-replay"
                      onClick={replayHighlight}
                    >
                      <RotateCcw size={12} /> Replay highlight
                    </button>
                  )}
                </div>
              </div>
              {example.id === "compile" ? (
                <div
                  className={
                    "landing-code" + (highlightPulse ? " pulse-highlight" : "")
                  }
                >
                  <div className="row-between">
                    <span>brief.txt</span>
                    <span className="error-text">BR303 · Lines 3–4</span>
                  </div>
                  <div className="highlight-line">
                    03 Allow guest checkout.
                  </div>
                  <div className="highlight-line error-text">
                    04 Login is mandatory for checkout.
                  </div>
                  <div className="muted">→ Contradicts line 03</div>
                </div>
              ) : example.id === "graph" ? (
                <div className="landing-code landing-nodes">
                  <span>
                    <span>R1 · Authentication</span>
                    <b className="success-text">Clear</b>
                  </span>
                  <span>
                    <span>R5 · Payments</span>
                    <b className="error-text">Blocked</b>
                  </span>
                  <span>
                    <span>R4 · Payment history</span>
                    <b className="warning-text">Unclear</b>
                  </span>
                </div>
              ) : (
                <div className="landing-code">
                  <div className="error-text">
                    − Allow guest checkout. / Login is mandatory.
                  </div>
                  <div className="success-text">
                    + Users may purchase without an account.
                  </div>
                  <div className="row-between">
                    <span>Recompile check</span>
                    <span className="success-text">0 errors · 94%</span>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section landing-engine">
        <div className="landing-inner engine-grid">
          <div>
            <span className="landing-eyebrow">PYTHON RULES ENGINE</span>
            <h2>
              Deterministic linting
              <br />
              for product specs
            </h2>
            <p>
              Every compilation runs the same repeatable rule suite so teams
              never rely on guesswork or manual review checklists.
            </p>
          </div>
          <div className="landing-rule-list">
            {rules.map((rule) => (
              <div key={rule.code}>
                <div className="row-between">
                  <span className={rule.tone + "-text"}>
                    {rule.code} · {rule.title}
                  </span>
                  <span className={"landing-rule-badge " + rule.tone}>
                    {rule.badge}
                  </span>
                </div>
                <p>{rule.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-section landing-pricing" id="pricing">
        <div className="landing-inner">
          <div className="pricing-head">
            <div>
              <span className="landing-eyebrow">PLANS</span>
              <h2>Simple pricing for focused teams</h2>
            </div>
            <div
              className="preview-rev-toggle pricing-toggle"
              role="group"
              aria-label="Billing interval"
            >
              <button
                type="button"
                className={!billingAnnual ? "active" : ""}
                onClick={() => setBillingAnnual(false)}
              >
                Monthly
              </button>
              <button
                type="button"
                className={billingAnnual ? "active" : ""}
                onClick={() => setBillingAnnual(true)}
              >
                Annual (Save 20%)
              </button>
            </div>
          </div>

          <div className="pricing-grid">
            <article className="pricing-card">
              <div>
                <h3>Solo</h3>
                <p>For individual engineers and technical founders.</p>
                <div className="pricing-amount">
                  <strong>$0</strong>
                  <span>/ forever</span>
                </div>
                <ul>
                  <li>
                    <Check size={14} className="success-text" />
                    Up to 3 active project briefs
                  </li>
                  <li>
                    <Check size={14} className="success-text" />
                    Full Compile, Graph, and Resolve workspace
                  </li>
                  <li>
                    <Check size={14} className="success-text" />
                    Python Rules Engine diagnostics
                  </li>
                </ul>
              </div>
              <button type="button" className="secondary full" onClick={onSignup}>
                Start free
              </button>
            </article>

            <article className="pricing-card recommended">
              <div>
                <div className="row-between">
                  <h3>Team</h3>
                  <span className="pricing-badge">Recommended</span>
                </div>
                <p>For product and engineering teams shipping together.</p>
                <div className="pricing-amount">
                  <strong>{billingAnnual ? "$19" : "$24"}</strong>
                  <span>
                    / seat / month{billingAnnual ? " · billed annually" : ""}
                  </span>
                </div>
                <ul>
                  <li>
                    <Check size={14} className="success-text" />
                    Unlimited briefs and revision history
                  </li>
                  <li>
                    <Check size={14} className="success-text" />
                    Custom Python rule packs &amp; CI checks
                  </li>
                  <li>
                    <Check size={14} className="success-text" />
                    Shared dependency graph &amp; exportable diffs
                  </li>
                </ul>
              </div>
              <button type="button" className="primary full" onClick={onSignup}>
                Get started
              </button>
            </article>
          </div>
          <p className="pricing-note">
            Plan tiers shown are illustrative previews — billing is not enabled
            in this prototype.
          </p>
        </div>
      </section>

      <section className="landing-section landing-faq">
        <div className="landing-inner">
          <span className="landing-eyebrow">FAQ</span>
          <h2>Common questions</h2>
          <div className="faq-list">
            <details open>
              <summary>
                How does the Python Rules Engine evaluate a brief?
                <ChevronDown size={15} />
              </summary>
              <p>
                The backend parses requirement statements and checks
                deterministic rules for ambiguous wording, conflicts, missing
                decisions and dependency problems.
              </p>
            </details>
            <details>
              <summary>
                Can Resolve Mode save a fix that still fails compilation?
                <ChevronDown size={15} />
              </summary>
              <p>
                A source fix cannot be applied if its targeted diagnostic is
                still detected. Other issues may remain or appear, and the
                preview reports them.
              </p>
            </details>
            <details>
              <summary>
                Do all three modes stay synchronized?
                <ChevronDown size={15} />
              </summary>
              <p>
                Yes. The editor, dependency map and queue read from the same
                saved project revision.
              </p>
            </details>
          </div>
        </div>
      </section>

      <section className="landing-section landing-final">
        <h2>Ready to compile your next brief?</h2>
        <p>
          Start with a plain-text specification and turn it into actionable
          requirements.
        </p>
        <div className="landing-cta">
          <button className="primary" onClick={onSignup}>
            Try BriefReady <ArrowRight size={14} />
          </button>
          <button className="secondary" onClick={onLogin}>
            Sign in to workspace
          </button>
        </div>
      </section>

      <footer className="landing-footer-shell">
        <div className="landing-footer-crowd" aria-hidden="true">
          <CrowdCanvas
            src={DEFAULT_CROWD_SPRITE}
            rows={15}
            cols={7}
            className="landing-crowd-canvas"
          />
          <div className="landing-footer-fade" />
        </div>
        <div className="landing-footer">
          <Brand />
          <nav>
            <a href="#compile">Compile</a>
            <a href="#graph">Graph</a>
            <a href="#resolve">Resolve</a>
            <button onClick={onLogin}>Login</button>
            <button onClick={onSignup}>Sign up</button>
          </nav>
          <span>
            <Terminal size={13} /> Python Rules Engine
          </span>
        </div>
        <div className="landing-footer-credit">
          Illustrations by{" "}
          <a
            href="https://www.openpeeps.com/"
            target="_blank"
            rel="noreferrer"
          >
            Open Peeps
          </a>{" "}
          · Crowd Canvas via Skiper UI
        </div>
      </footer>
    </div>
  );
}
