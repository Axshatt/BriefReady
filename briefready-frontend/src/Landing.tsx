import {
  ArrowRight,
  Braces,
  CheckCircle2,
  CircleAlert,
  Code2,
  GitBranch,
  TriangleAlert,
  Workflow,
  CircleHelp,
  Terminal,
  ChevronDown,
} from "lucide-react";

type Props = {
  onLogin: () => void;
  onSignup: () => void;
  onExplore: () => void;
};
const examples = [
  {
    id: "compile",
    title: "Catch contradictions before engineering starts",
    mode: "Compile",
    tone: "error",
    description:
      "Write or paste your project brief in a code-style editor. The Python Rules Engine flags conflicting statements, vague criteria, and missing decisions with source-line evidence.",
  },
  {
    id: "graph",
    title: "Understand downstream impact at a glance",
    mode: "Graph",
    tone: "warning",
    description:
      "Inspect explicit and inferred requirement dependencies. Spot blocked nodes, unclear prerequisites, and circular chains before implementation.",
  },
  {
    id: "resolve",
    title: "Verify every fix before it ships to the brief",
    mode: "Resolve",
    tone: "success",
    description:
      "Step through prioritized issues, answer clarification questions, preview the exact source edit, and recompile to verify the targeted diagnostic is gone.",
  },
];
function Brand() {
  return (
    <span className="landing-brand">
      <Braces size={19} strokeWidth={2.4} /> BriefReady
    </span>
  );
}
export function Landing({ onLogin, onSignup, onExplore }: Props) {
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
          <div className="preview-frame-head">
            <span>
              <Braces size={15} /> online-store
            </span>
            <span>Example workspace</span>
            <button onClick={onExplore}>
              <Code2 size={13} /> Open compiler
            </button>
          </div>
          <div className="preview-frame-body">
            <div className="preview-left">
              <div>
                <Code2 size={14} /> Compile
              </div>
              <div>
                <Workflow size={14} /> Graph
              </div>
              <div>
                <CircleHelp size={14} /> Resolve
              </div>
            </div>
            <div className="preview-main">
              <div className="preview-stat">
                <span>
                  Readiness score<strong>45%</strong>
                </span>
                <span>
                  Blocking errors<strong className="error-text">1</strong>
                </span>
                <span>
                  Warnings<strong className="warning-text">3</strong>
                </span>
                <span>
                  Requirements<strong>9</strong>
                </span>
              </div>
              <div className="preview-workspace">
                <div className="preview-code">
                  <b>brief.txt · excerpt</b>
                  <pre>
                    01 Build an online store for small businesses.{"\n"}03 R1: Users must browse products.
                    {"\n"}
                    <span className="error-text">
                      06 R4: Login must be mandatory for purchases.{"\n"}07 R5: Users can purchase products without logging in.
                    </span>
                    {"\n"}
                    <span className="warning-text">
                      09 R7: Search must be fast.
                    </span>
                  </pre>
                </div>
                <div className="preview-issues">
                  <div>
                    <CircleAlert size={15} className="error-text" />{" "}
                    <b>Conflicting authentication policy</b>
                    <span>BR303</span>
                  </div>
                  <div>
                    <TriangleAlert size={15} className="warning-text" />{" "}
                    <b>Unmeasurable criterion</b>
                    <span>BR101</span>
                  </div>
                </div>
              </div>
              <div className="preview-frame-status">
                <span className="dot success" /> Python Rules Engine · sample
                data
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
                  {example.mode}
                </span>
                <h3>{example.title}</h3>
                <p>{example.description}</p>
                <button className="text-button" onClick={onExplore}>
                  Open workspace <ArrowRight size={14} />
                </button>
              </div>
              {example.id === "compile" ? (
                <div className="landing-code">
                  <div className="row-between">
                    <span>brief.txt</span>
                    <span className="error-text">BR303 · Lines 3–4</span>
                  </div>
                  <div>03 Allow guest checkout.</div>
                  <div className="error-text">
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
                    <span className="success-text">Target issue cleared</span>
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
              Run repeatable checks against your requirements, inspect evidence,
              and validate changes against the compiler.
            </p>
          </div>
          <div className="landing-rule-list">
            {[
              [
                "BR303",
                "Contradiction",
                "Detects conflicting requirements.",
                "error",
              ],
              [
                "BR101",
                "Unmeasurable criterion",
                "Flags vague language such as fast or secure.",
                "warning",
              ],
              [
                "BR202",
                "Missing payment method",
                "Identifies an unspecified payment decision.",
                "warning",
              ],
              [
                "Validation",
                "Recompile gate",
                "Rechecks the targeted diagnostic before saving a fix.",
                "success",
              ],
            ].map(([code, title, description, tone]) => (
              <div key={code}>
                <span className={tone + "-text"}>
                  {code} · {title}
                </span>
                <p>{description}</p>
              </div>
            ))}
          </div>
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
      <footer className="landing-footer">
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
      </footer>
    </div>
  );
}
