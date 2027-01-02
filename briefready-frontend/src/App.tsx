import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Bot,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Clock3,
  Code2,
  Command,
  FileText,
  Eye,
  EyeOff,
  FolderOpen,
  GitBranch,
  History,
  Info,
  Layers3,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  TriangleAlert,
  Workflow,
  X,
  Zap,
} from "lucide-react";
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Node,
  type Edge,
} from "@xyflow/react";
import { api, ApiError, bindSession, updateSession } from "./api";
import { Landing } from "./Landing";
import { ProjectsView } from "./ProjectsView";
import { useWorkspace } from "./store";
import { dateLabel, EXAMPLE_BRIEF, EXAMPLE_TITLE, pretty } from "./constants";
import type {
  Brief,
  CompileDiagnostic,
  FixPreview,
  GraphNode,
  Impact,
  Mode,
  Project,
  ResolveEdit,
  ResolveItem,
  Revision,
  Severity,
  SourceSpan,
} from "./types";

const modes = [
  {
    id: "projects" as const,
    label: "Projects",
    icon: FolderOpen,
    description: "Browse and manage briefs",
  },
  {
    id: "compile" as const,
    label: "Compile",
    icon: Code2,
    description: "Find gaps in your brief",
  },
  {
    id: "graph" as const,
    label: "Graph",
    icon: Workflow,
    description: "Understand dependencies",
  },
  {
    id: "resolve" as const,
    label: "Resolve",
    icon: CircleHelp,
    description: "Decide and validate fixes",
  },
];
const IconFor = ({
  severity,
  size = 16,
}: {
  severity: Severity;
  size?: number;
}) =>
  severity === "error" ? (
    <CircleAlert size={size} />
  ) : severity === "warning" ? (
    <TriangleAlert size={size} />
  ) : (
    <Info size={size} />
  );
function Logo() {
  return (
    <div className="brand" aria-label="BriefReady">
      <img src="/brand-icon.png" alt="" className="app-logo-image" />
      <span>BriefReady</span>
    </div>
  );
}
function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={"badge " + tone}>{children}</span>;
}
const err = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Please retry.";
const pageStateKey = "briefready-page-state";
type PageState = {
  mode: Mode;
  projectId: string | null;
  draft: string;
  title: string;
  local: boolean;
  showLanding: boolean;
  authRoute: "landing" | "login" | "signup";
};
function savedPageState(): PageState | null {
  try {
    const value = sessionStorage.getItem(pageStateKey);
    return value ? JSON.parse(value) as PageState : null;
  } catch {
    return null;
  }
}
function Empty({
  icon,
  heading,
  children,
  action,
}: {
  icon: ReactNode;
  heading: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{heading}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h2>{title}</h2>
          <button
            className="icon-button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
function Readiness({ score, ready }: { score: number | null; ready: boolean }) {
  return (
    <div className="readiness">
      <div
        className="ring"
        style={{ "--progress": (score ?? 0) + "%" } as React.CSSProperties}
      >
        <div>
          <strong>{score === null ? "–" : score}</strong>
          <small>{score === null ? "" : " / 100"}</small>
        </div>
      </div>
      <div>
        <div className="eyebrow">BRIEF READINESS</div>
        <strong>
          {score === null
            ? "Not compiled"
            : ready
              ? "Ready to build"
              : "Needs attention"}
        </strong>
        <p>
          {score === null
            ? "Compile to get a score"
            : ready
              ? "All detected issues cleared"
              : "Resolve the remaining gaps"}
        </p>
      </div>
    </div>
  );
}
function AuthScreen({
  loading,
  healthError,
  onRetry,
  onDev,
  onAuth,
  signup,
  onSwitch,
  onBack,
}: {
  loading: boolean;
  signup: boolean;
  onSwitch: (signup: boolean) => void;
  onBack: () => void;
  healthError: string;
  onRetry: () => void;
  onDev: () => void;
  onAuth: (
    signup: boolean,
    email: string,
    password: string,
    name: string,
  ) => Promise<void>;
}) {
  const health = useWorkspace((s) => s.health);
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [showPassword, setShowPassword] = useState(false),
    [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (new TextEncoder().encode(password).length > 72)
        throw new Error("Password must be no more than 72 UTF-8 bytes.");
      await onAuth(signup, email, password, name);
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="auth-page">
      <button
        type="button"
        className="auth-brand"
        aria-label="BriefReady home"
        onClick={onBack}
      >
        <img src="/brand-icon.png" alt="" className="app-logo-image" />
        <span>BriefReady</span>
      </button>
      <div className="auth-shell">
        <section className="auth-card" aria-labelledby="auth-heading">
          <button type="button" className="auth-back" onClick={onBack}>
            <ArrowLeft size={17} aria-hidden="true" />
            Back
          </button>
          <header className="auth-header">
            <span className="auth-eyebrow">
              {signup ? "CREATE ACCOUNT" : "SIGN IN"}
            </span>
            <h1 id="auth-heading">
              {signup ? "Start compiling" : "Welcome back"}
            </h1>
            <p>
              {signup
                ? "Create a workspace to lint project briefs before development begins."
                : "Access your specifications, dependency graphs, and open issues."}
            </p>
          </header>
          {healthError && (
            <div className="callout error" role="alert">
              <CircleAlert size={16} />
              <div>
                {healthError}
                <button type="button" className="text-button" onClick={onRetry}>
                  Retry connection
                </button>
              </div>
            </div>
          )}
          {health && !health.auth_configured && (
            <div className="callout warning" role="status">
              <TriangleAlert size={16} />
              <div>
                Authentication is not configured on the backend.{" "}
                {health.auth_mode === "dev"
                  ? "Use the local workspace below."
                  : "Configure Supabase and a JWT secret to sign in."}
              </div>
            </div>
          )}
          <form onSubmit={submit}>
            {signup && (
              <label htmlFor="auth-name">
                Full name
                <input
                  id="auth-name"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={100}
                  placeholder="Your name"
                  disabled={busy}
                />
              </label>
            )}
            <label htmlFor="auth-email">
              Work email
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="dev@company.com"
                disabled={busy}
              />
            </label>
            <div className="auth-password-field">
              <label htmlFor="auth-password">Password</label>
              <div className="password-input">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={signup ? 12 : 1}
                  placeholder={
                    signup ? "At least 12 characters" : "Enter password"
                  }
                  disabled={busy}
                  aria-describedby={signup ? "password-hint" : undefined}
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {signup && (
                <small id="password-hint" className="auth-password-hint">
                  At least 12 characters; at most 72 UTF-8 bytes.
                </small>
              )}
            </div>
            {error && (
              <div className="callout error" role="alert">
                <CircleAlert size={16} />
                {error}
              </div>
            )}
            <button
              type="submit"
              className="primary full"
              disabled={busy || loading || !health?.auth_configured}
            >
              {busy
                ? <><Loader2 size={16} className="spin" aria-hidden="true" /> Please wait…</>
                : signup
                  ? "Create workspace account"
                  : "Sign in to workspace"}
            </button>
          </form>
          <footer className="auth-toggle">
            <span>
              {signup ? "Already have an account?" : "New to BriefReady?"}
            </span>
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => {
                onSwitch(!signup);
                setError("");
                setShowPassword(false);
              }}
            >
              {signup ? "Sign in" : "Create an account"}
            </button>
          </footer>
          {health?.auth_mode === "dev" && (
            <div className="auth-local">
              <button type="button" className="secondary full" onClick={onDev}>
                <Terminal size={15} /> Continue to local workspace{" "}
                <ArrowRight size={15} />
              </button>
              <small className="auth-note">
                Shared local demo namespace. Not for production.
              </small>
            </div>
          )}
          {loading && (
            <p className="auth-note" role="status">
              Connecting to FastAPI…
            </p>
          )}
        </section>
        <aside className="auth-art" aria-hidden="true">
          <div className="auth-grain-wave" />
        </aside>
      </div>
    </main>
  );
}
function DownloadButton({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button className="secondary" disabled={disabled} onClick={onClick}>
      <ArrowDownToLine size={16} /> <span>Export brief</span>
    </button>
  );
}
function SourceEditor({
  draft,
  setDraft,
  onCompile,
  dirty,
  busy,
  span,
  source,
  existing,
  title,
  setTitle,
}: {
  draft: string;
  setDraft: (v: string) => void;
  onCompile: () => void;
  dirty: boolean;
  busy: boolean;
  span: SourceSpan | null;
  source: string;
  existing: boolean;
  title: string;
  setTitle: (s: string) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const lines = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const report = useWorkspace((state) => state.report);
  const markedLines = new Map<number, CompileDiagnostic>();
  const lineTotal = draft.split("\n").length;
  const priority = (severity: Severity) =>
    severity === "error" ? 2 : severity === "warning" ? 1 : 0;
  if (!dirty && report)
    for (const d of report.diagnostics)
      for (const evidence of d.evidence)
        for (
          let line = evidence.start_line;
          line <= evidence.end_line;
          line++
        ) {
          const previous = markedLines.get(line);
          if (!previous || priority(d.severity) > priority(previous.severity))
            markedLines.set(line, d);
        }
  const renderedLines = draft.split("\n");
  const syncScroll = () => {
    if (input.current) {
      if (lines.current) lines.current.scrollTop = input.current.scrollTop;
      if (overlay.current) {
        overlay.current.scrollTop = input.current.scrollTop;
        overlay.current.scrollLeft = input.current.scrollLeft;
      }
    }
  };
  useEffect(() => {
    if (!span || draft !== source || !input.current) return;
    const top = Array.from(source).slice(0, span.start_offset).join("").length;
    const end = Array.from(source).slice(0, span.end_offset).join("").length;
    input.current.focus();
    input.current.setSelectionRange(top, end);
    input.current.scrollTop = Math.max(0, (span.start_line - 3) * 34);
    syncScroll();
  }, [span, source, draft]);
  return (
    <section className="panel editor-panel">
      <div className="panel-head">
        <div className="panel-title">
          <FileText size={17} />
          <span className="editor-caption">Project brief</span>
          <span className="file-chip">
            {existing ? "brief.txt" : "New project brief"}
          </span>
          {dirty && <span className="unsaved" title="Unsaved changes" />}
        </div>
        <div className="panel-actions">
          <span className="editor-meta">
            {lineTotal} {lineTotal === 1 ? "line" : "lines"} ·{" "}
            {report?.engine === "llm" ? "AI enhanced" : "Python Rules Engine"}
          </span>
          <button
            className="ghost small"
            onClick={() => {
              setDraft(EXAMPLE_BRIEF);
              if (!existing && !title.trim()) setTitle(EXAMPLE_TITLE);
            }}
            disabled={busy}
          >
            <Sparkles size={14} /> Load sample
          </button>
        </div>
      </div>
      <div className="compile-help" role="status">
        <strong>{!report ? "Start with your project brief" : dirty ? "Your edits need a fresh check" : report.diagnostics.length ? "Review what needs attention" : "Your brief has been checked"}</strong>
        <span>{!report ? "Name your project, describe what it should do, then select Compile brief. One clear requirement per line works best." : dirty ? "Select Compile brief to check your latest changes. The results on the right still refer to the previous version." : report.diagnostics.length ? "Select an issue on the right to see its source lines. Edit the brief or use Resolve to make a decision." : "No issues were found. You can keep editing or export your brief."}</span>
      </div>
      {!existing && (
        <div className="project-name">
          <label htmlFor="project-title">Project name</label>
          <input
            id="project-title"
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Commerce checkout"
            disabled={busy}
          />
        </div>
      )}
      <div className="editor-shell">
        <div className="line-numbers" ref={lines} aria-hidden="true">
          {Array.from({ length: Math.max(lineTotal + 1, 6) }, (_, i) => (
            <div key={i} className={markedLines.get(i + 1)?.severity || ""}>
              {String(i + 1).padStart(2, "0")}
            </div>
          ))}
        </div>
        <div className="editor-content">
          {!dirty && draft && (
            <div className="source-overlay" ref={overlay} aria-hidden="true">
              {renderedLines.map((line, i) => {
                const d = markedLines.get(i + 1);
                return (
                  <div key={i} className={"source-line " + (d?.severity || "")}>
                    <span>{line || " "}</span>
                    {d && <small className="source-rule">{d.code}</small>}
                  </div>
                );
              })}
            </div>
          )}
          <textarea
            ref={input}
            className={!dirty && draft ? "decorated-editor" : ""}
            spellCheck={false}
            wrap="off"
            aria-label="Raw project brief"
            value={draft}
            disabled={busy}
            onScroll={syncScroll}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              "Describe what you want to build.\n\nExample:\nR1: Users must create an account.\nR2: Users must reset their passwords."
            }
            maxLength={20000}
          />
        </div>
      </div>
      <div className="editor-footer">
        <div>
          {draft.length} characters
          {dirty && (
            <>
              <span>·</span>
              <span className="warning-text">Uncompiled</span>
            </>
          )}
        </div>
        <button
          className="ghost small"
          disabled={
            busy || draft.trim().length < 5
          }
          onClick={onCompile}
        >
          <Zap size={14} /> Compile brief{" "}
          <span className="muted">⌘ / Ctrl ↵</span>
        </button>
      </div>
    </section>
  );
}
function DiagnosticCard({
  d,
  active,
  onClick,
}: {
  d: CompileDiagnostic;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={"diag-card " + d.severity + (active ? " selected" : "")}
      onClick={onClick}
    >
      <span className={"severity-icon " + d.severity}>
        <IconFor severity={d.severity} />
      </span>
      <div>
        <div className="diag-meta">
          <span className={"severity-label " + d.severity}>{d.severity}</span>
          <span>{d.code}</span>
          {d.evidence[0] && <span>Ln {d.evidence[0].start_line}</span>}
        </div>
        <strong>{d.code === "BR303" ? "Checkout rules conflict" : d.title}</strong>
        <p>{d.code === "BR303" ? "One rule allows guest checkout, while another requires login. Choose which checkout flow your product should use." : d.message}</p>
      </div>
      <ChevronRight size={15} />
    </button>
  );
}
function CompileView({
  busy,
  onCompile,
  onChat,
  title,
  setTitle,
  onMode,
  focusSpan,
  onFocusConsumed,
}: {
  busy: boolean;
  onCompile: () => void;
  onChat: (message: string) => Promise<void>;
  title: string;
  setTitle: (s: string) => void;
  onMode: (m: Mode) => void;
  focusSpan: SourceSpan | null;
  onFocusConsumed: () => void;
}) {
  const { project, report, draft, selectedDiagnostic, set, queue } =
    useWorkspace();
  const [tab, setTab] = useState<"problems" | "requirements">("problems");
  const [simpleView, setSimpleView] = useState(true);
  const [chatInput, setChatInput] = useState("");
  const [showAllTemplates, setShowAllTemplates] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const conversationEnd = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState<SourceSpan | null>(focusSpan);
  const dirty = draft !== (project?.raw_brief ?? "");
  const diagnostics = report?.diagnostics ?? [];
  const chosen =
    diagnostics.find((d) => d.id === selectedDiagnostic) ?? diagnostics[0];
  useEffect(() => {
    setSpan(focusSpan);
    setTab("problems");
    if (focusSpan) onFocusConsumed();
  }, [project?.id, project?.revision]);
  const select = (d: CompileDiagnostic) => {
    set({ selectedDiagnostic: d.id });
    setSpan(d.evidence[0] ?? null);
  };
  const sendChat = async (event: FormEvent) => {
    event.preventDefault();
    const message = chatInput.trim();
    if (!message || busy) return;
    try {
      await onChat(message);
      setChatInput("");
    } catch {
      // App-level request handling displays the error; keep the user's draft.
    }
  };
  const quickPrompts = [
    { label: "Check checkout conflicts", prompt: "Allow guest checkout. Login is mandatory for checkout." },
    { label: "Audit search latency", prompt: "Search must be fast across 50k SKUs." },
    { label: "Verify catalog gate", prompt: "Users can browse products and save a wishlist." },
  ];
  const templates = [
    { title: "SaaS & Billing", detail: "Subscriptions, team seats, and Stripe webhooks", icon: Layers3, prompt: "Build a SaaS web app with tiered monthly and annual billing, team seat invitations, role-based access, and Stripe webhook sync." },
    { title: "E-Commerce Store", detail: "Catalog search, wishlists, and guest checkout", icon: FolderOpen, prompt: "Create an online storefront with 50k SKU search, saved wishlists, promo code stacking rules, and sub-200ms guest checkout." },
    { title: "Portfolio & Studio", detail: "Case studies, service tiers, and inquiry flow", icon: FileText, prompt: "Design a studio portfolio website with filterable case studies, interactive project previews, service tiers, and a contact intake flow." },
    { title: "Booking Platform", detail: "Calendar slots, deposit holds, and host payouts", icon: Clock3, prompt: "Build a two-sided booking website with real-time calendar availability, 20% deposit holds, cancellation windows, and automated host payouts." },
    { title: "Learning Platform", detail: "Courses, lessons, quizzes, and progress", icon: BookOpen, prompt: "Build a learning platform where instructors publish courses and lessons, students take quizzes, and both can track completion and progress." },
    { title: "Community Forum", detail: "Discussions, moderation, and member roles", icon: CircleHelp, prompt: "Create a community forum with topic-based discussions, replies, search, member roles, and moderator review tools." },
    { title: "Analytics Dashboard", detail: "Metrics, filters, reports, and exports", icon: Activity, prompt: "Build an analytics dashboard with configurable metrics, date and segment filters, scheduled reports, and CSV exports." },
    { title: "Event Website", detail: "Registration, tickets, schedules, and updates", icon: Bell, prompt: "Create an event website with attendee registration, ticket tiers, a session schedule, organizer updates, and check-in tools." },
    { title: "Healthcare Portal", detail: "Appointments, records, and patient access", icon: CheckCircle2, prompt: "Build a patient portal for appointment requests, secure access to visit summaries, care team messages, and staff administration. Clarify privacy and compliance requirements before implementation." },
    { title: "Job Board", detail: "Listings, applications, and employer tools", icon: Search, prompt: "Build a job board where employers publish and manage listings, candidates search and apply, and both receive status notifications." },
    { title: "Inventory Manager", detail: "Stock levels, suppliers, and reorder alerts", icon: Layers3, prompt: "Create an inventory management app with product stock levels, supplier records, low-stock alerts, and purchase order tracking." },
    { title: "Restaurant Ordering", detail: "Menus, online orders, and pickup windows", icon: FolderOpen, prompt: "Build a restaurant ordering website with editable menus, online orders, pickup scheduling, order status, and staff controls." },
  ];
  if (simpleView) {
    const messages = project?.chat_messages ?? [];
    return <div className="compile-canvas compile-canvas-start">
      <div className="compile-canvas-inner">
        <div className="compile-canvas-heading">
          <h1>Compile your brief.</h1>
        </div>
        {project && <div className={"compile-history-reveal" + (showHistory ? " expanded" : "")} aria-hidden={!showHistory}><div className="compile-history-reveal-inner"><div className="compile-conversation compile-history" aria-live="polite">
          {messages.length ? messages.map((message, index) => <div key={index} className={"compile-chat-row " + message.role}><span className="compile-chat-avatar" aria-hidden="true">{message.role === "user" ? "U" : <Bot size={14} strokeWidth={1.8} />}</span><div className="compile-chat-body"><div className="compile-chat-meta"><strong>{message.role === "user" ? "You" : "BriefReady"}</strong><time dateTime={message.created_at}>{new Date(message.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time></div><p>{message.content}</p></div></div>) : project && <><div className="compile-chat-row user"><span className="compile-chat-avatar" aria-hidden="true">U</span><div className="compile-chat-body"><div className="compile-chat-meta"><strong>You</strong></div><p>{project.raw_brief}</p></div></div><div className="compile-chat-row assistant"><span className="compile-chat-avatar" aria-hidden="true"><Bot size={14} strokeWidth={1.8} /></span><div className="compile-chat-body"><div className="compile-chat-meta"><strong>BriefReady</strong></div><p>{queue?.items[0]?.question ?? "I saved your brief. What else should the product do?"}</p></div></div></>}
          {busy && <div className="compile-chat-row assistant" role="status"><span className="compile-chat-avatar"><Bot size={14} strokeWidth={1.8} /></span><div className="compile-chat-body compile-chat-typing"><Loader2 size={15} className="spin" /> Reviewing your requirements…</div></div>}
          <div ref={conversationEnd} />
        </div></div></div>}
        <form className="compile-prompt-card" onSubmit={sendChat}>
          <label className="sr-only" htmlFor="compile-prompt-input">{project ? "Reply to BriefReady" : "Enter your project brief"}</label>
          <textarea id="compile-prompt-input" value={chatInput} onChange={event => setChatInput(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } else if (event.key === "Escape") setChatInput(""); }} placeholder="Allow guest checkout. Login is mandatory for checkout." rows={2} maxLength={4000} disabled={busy} />
          <div className="compile-prompt-actions"><span>esc clear · ↵ compile</span><button type="submit" aria-label={project ? "Send reply" : "Compile brief"} disabled={busy || chatInput.trim().length < (project ? 1 : 5)}>{busy ? <Loader2 size={16} className="spin" /> : <ArrowRight size={17} className="compile-send-arrow" />}</button></div>
        </form>
          <div className="compile-quick-prompts" role="group" aria-label="Quick compile prompts">{quickPrompts.map(item => <button type="button" key={item.label} onClick={() => setChatInput(item.prompt)}>{item.label}</button>)}</div>
          <section className="compile-templates" aria-label="Pre-built website templates">
            <div className="compile-templates-heading">
              <span>START FROM A TEMPLATE</span>
              <button type="button" onClick={() => setShowAllTemplates(value => !value)} aria-expanded={showAllTemplates}>
                {showAllTemplates ? "Show fewer" : `Browse all ${templates.length}`} <ChevronDown size={12} />
              </button>
            </div>
            <div className="compile-template-grid">
              {templates.slice(0, 4).map(item => {
                const Icon = item.icon;
                return <button type="button" key={item.title} className={chatInput === item.prompt ? "selected" : ""} onClick={() => setChatInput(item.prompt)}><span className="compile-template-icon"><Icon size={17} /></span><span><strong>{item.title}</strong><small>{item.detail}</small></span></button>;
              })}
            </div>
            <div className={"compile-extra-templates" + (showAllTemplates ? " expanded" : "")} aria-hidden={!showAllTemplates}>
              <div className="compile-extra-templates-inner">
                <div className="compile-template-grid">
                  {templates.slice(4).map(item => {
                    const Icon = item.icon;
                    return <button type="button" key={item.title} tabIndex={showAllTemplates ? 0 : -1} className={chatInput === item.prompt ? "selected" : ""} onClick={() => setChatInput(item.prompt)}><span className="compile-template-icon"><Icon size={17} /></span><span><strong>{item.title}</strong><small>{item.detail}</small></span></button>;
                  })}
                </div>
              </div>
            </div>
          </section>
        {project && <button type="button" className="compile-history-toggle" onClick={() => setShowHistory(value => !value)}>{showHistory ? "Hide conversation" : "View conversation"}</button>}
      </div>
    </div>;
  }
  return (
    <div className="compile-grid ide-split">
      <button type="button" className="compile-simple-return" onClick={() => setSimpleView(true)}><ArrowLeft size={14} /> Simple view</button>
      <SourceEditor
        existing={!!project}
        draft={draft}
        setDraft={(v) => set({ draft: v })}
        title={title}
        setTitle={setTitle}
        onCompile={onCompile}
        dirty={dirty}
        busy={busy}
        span={span}
        source={project?.raw_brief ?? ""}
      />
      <section className="panel diagnostics-panel">
        <div
          className="panel-head problem-tabs"
          role="tablist"
          aria-label="Compile results"
        >
          <button
            role="tab"
            aria-selected={tab === "problems"}
            className={tab === "problems" ? "active" : ""}
            onClick={() => setTab("problems")}
          >
            Needs attention <span>{diagnostics.length}</span>
          </button>
          <button
            role="tab"
            aria-selected={tab === "requirements"}
            className={tab === "requirements" ? "active" : ""}
            onClick={() => setTab("requirements")}
          >
            Requirements <span>{report?.summary.requirements ?? 0}</span>
          </button>
        </div>
        {dirty && project && (
          <div className="callout warning compact problem-notice">
            <Info size={14} /> Source changed. Results refer to the saved
            revision.
          </div>
        )}
        {tab === "problems" ? (
          <>
            <div className="diagnostic-list">
              {busy && !report ? (
                <div aria-busy="true" aria-label="Compiling brief">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className="skeleton-card">
                      <div className="row-between">
                        <span
                          className="skeleton skeleton-line lg"
                          style={{ width: "55%" }}
                        />
                        <span
                          className="skeleton skeleton-line sm"
                          style={{ width: 72 }}
                        />
                      </div>
                      <span
                        className="skeleton skeleton-line sm"
                        style={{ width: "88%" }}
                      />
                    </div>
                  ))}
                </div>
              ) : !report ? (
                <Empty
                  icon={<Terminal size={26} />}
                  heading="Compile your first brief"
                >
                  Detected contradictions, vague criteria, and missing decisions
                  appear here.
                </Empty>
              ) : diagnostics.length ? (
                diagnostics.map((d) => (
                  <button
                    key={d.id}
                    className={
                      "diag-card " +
                      d.severity +
                      (chosen?.id === d.id ? " selected" : "")
                    }
                    onClick={() => select(d)}
                  >
                    <div className="diagnostic-card-head">
                      <strong>
                        <span className={"severity-label " + d.severity}>
                          <IconFor severity={d.severity} />
                        </span>
                        {d.code === "BR303" ? "Checkout rules conflict" : d.title}
                      </strong>
                      <span
                        className={"diagnostic-code " + d.severity + "-text"}
                      >
                        {d.code}
                        {d.evidence.length
                          ? " · " +
                          (d.evidence.length > 1 ? "Lines " : "Line ") +
                          [
                            ...new Set(d.evidence.map((e) => e.start_line)),
                          ].join(", ")
                          : ""}
                      </span>
                    </div>
                    <p>{d.code === "BR303" ? "Guest checkout is allowed in one line, but login is required in another." : d.message}</p>
                    <span className="diagnostic-card-next">Next: {d.code === "BR303" ? "Choose one checkout rule and update the brief." : d.fix.question || d.fix.instruction}</span>
                  </button>
                ))
              ) : (
                <Empty
                  icon={<CheckCircle2 size={25} />}
                  heading="No detected issues"
                >
                  The compiler found no issues in this revision.
                </Empty>
              )}
            </div>
            {chosen && (
              <div className="diag-detail">
                <div className="row-between">
                  <strong>How to fix this</strong>
                  <span
                    className={"diagnostic-code " + chosen.severity + "-text"}
                  >
                    {chosen.code}
                  </span>
                </div>
                {chosen.code === "BR303" ? (
                  <div className="diagnostic-guidance">
                    <p><strong>What this means</strong> Customers cannot both check out as guests and be required to log in for every checkout.</p>
                    <p><strong>What to do next</strong> Decide whether guest checkout is allowed. Then update one of the highlighted lines so both rules agree, and compile again.</p>
                  </div>
                ) : <p><strong>Next step</strong> {chosen.fix.instruction}</p>}
                <div className="selected-problem-actions">
                  <div className="evidence-pills">
                    {chosen.evidence.map((e, i) => (
                      <button
                        key={i}
                        disabled={dirty}
                        onClick={() => setSpan(e)}
                      >
                        Line {e.start_line}
                        {e.end_line !== e.start_line ? "–" + e.end_line : ""}
                      </button>
                    ))}
                  </div>
                  <button
                    className="primary small"
                    disabled={
                      dirty ||
                      !queue?.items.some((q) => q.diagnostic_id === chosen.id)
                    }
                    onClick={() => {
                      const q = queue?.items.find(
                        (q) => q.diagnostic_id === chosen.id,
                      );
                      if (q) {
                        set({ selectedQuestion: q.question_id });
                        onMode("resolve");
                      }
                    }}
                  >
                    Decide in Resolve <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="requirements-pane">
            {report?.requirements.length ? (
              report.requirements.map(({ requirement: r, evidence }) => (
                <div className="requirement-card" key={r.id}>
                  <div className="row-between">
                    <strong>{r.title}</strong>
                    <Badge
                      tone={
                        r.status === "confirmed"
                          ? "success"
                          : r.status === "blocked"
                            ? "error"
                            : "warning"
                      }
                    >
                      {pretty(r.status)}
                    </Badge>
                  </div>
                  <p>{r.description}</p>
                  <div className="row-between">
                    <span className="muted">{pretty(r.kind)}</span>
                    {evidence[0] && (
                      <button
                        className="text-button"
                        disabled={dirty}
                        onClick={() => setSpan(evidence[0])}
                      >
                        View line {evidence[0].start_line}
                      </button>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <Empty
                icon={<Layers3 size={26} />}
                heading="No requirements to show"
              >
                Compile the source to see identified requirements.
              </Empty>
            )}
            {report && (
              <button
                className="secondary full"
                disabled={dirty}
                onClick={() => onMode("graph")}
              >
                Open dependency graph <ArrowUpRight size={14} />
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
function GraphView({
  onCompile,
  onSource,
  onResolve,
}: {
  onCompile: () => void;
  onSource: (span: SourceSpan) => void;
  onResolve: (question: string) => void;
}) {
  const { graph, project, report, queue } = useWorkspace();
  const [selection, setSelection] = useState<GraphNode | null>(null),
    [impact, setImpact] = useState<Impact | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [filter, setFilter] = useState<"all" | "explicit" | "inferred" | "issues">(
      "all",
    );
  useEffect(() => {
    setSelection(null);
    setImpact(null);
    setError("");
  }, [graph]);
  useEffect(() => {
    if (!project || !selection || selection.type !== "requirement") {
      setImpact(null);
      setLoading(false);
      return;
    }
    let active = true;
    setImpact(null);
    setError("");
    setLoading(true);
    api
      .impact(project.id, selection.id)
      .then((x) => {
        if (active) setImpact(x);
      })
      .catch((e) => {
        if (active) setError(err(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [project, selection]);
  if (!graph)
    return (
      <section className="panel graph-empty">
        <Empty
          icon={<Workflow size={30} />}
          heading="No dependency graph yet"
          action={
            <button className="primary" onClick={onCompile}>
              Go to Compile <ArrowRight size={16} />
            </button>
          }
        >
          Compile a brief to visualize requirements and their relationships.
        </Empty>
      </section>
    );
  const incidentIssues = new Set(
    graph.edges
      .filter((e) => e.type === "issue")
      .flatMap((e) => [e.source, e.target]),
  );
  const visible = graph.nodes.filter((n) =>
    filter === "issues"
      ? incidentIssues.has(n.id) || n.type === "issue"
      : n.type === "requirement",
  );
  const idSet = new Set(visible.map((n) => n.id));
  const buckets = new Map<number, number>(),
    maxLayer = Math.max(0, ...graph.nodes.map((n) => n.layer ?? 0));
  const issueColumn =
    maxLayer +
    (graph.nodes.some((n) => n.type === "requirement" && n.layer === null)
      ? 2
      : 1);
  const toneFor = (n: GraphNode) =>
    n.type === "issue"
      ? n.status === "open"
        ? "error"
        : "success"
      : n.status === "blocked" ||
        n.dependency_status === "upstream_blocked" ||
        n.dependency_status === "cycle"
        ? "error"
        : n.status === "confirmed" && n.dependency_status === "clear"
          ? "success"
          : "warning";
  const labelFor = (id: string) =>
    graph.nodes.find((n) => n.id === id)?.label ?? id;
  const shortId = (n: GraphNode) =>
    n.type === "requirement"
      ? "R" +
      (graph.nodes
        .filter((x) => x.type === "requirement")
        .findIndex((x) => x.id === n.id) +
        1)
      : "Issue";
  const nodes: Node[] = visible.map((n) => {
    const col = n.type === "issue" ? issueColumn : (n.layer ?? maxLayer + 1);
    const row = buckets.get(col) ?? 0;
    buckets.set(col, row + 1);
    const tone = toneFor(n);
    return {
      id: n.id,
      position: { x: col * 280, y: row * 111 },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      data: {
        label: (
          <div className="graph-node-content">
            <div>
              <small>{shortId(n)}</small>
              <span className={tone + "-text"}>
                {tone === "success" ? (
                  <span className="dot success" />
                ) : tone === "error" ? (
                  "Blocked"
                ) : (
                  "Unclear"
                )}
              </span>
            </div>
            <strong title={n.label}>{n.label.replace(/^R\d+:\s*/, "")}</strong>
          </div>
        ),
      },
      className: "graph-node " + tone,
      selected: selection?.id === n.id,
      draggable: true,
    };
  });
  const edges: Edge[] = graph.edges
    .filter(
      (e) =>
        idSet.has(e.source) &&
        idSet.has(e.target) &&
        (filter === "issues"
          ? e.type === "issue"
          : e.type === "dependency" &&
          (filter === "all" || e.confidence === filter)),
    )
    .map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color:
          e.type === "issue"
            ? "#FF9A90"
            : e.confidence === "inferred"
              ? "#9A9AA6"
              : "#C9C9D2",
      },
      style: {
        stroke:
          e.type === "issue"
            ? "#FF9A90"
            : e.confidence === "inferred"
              ? "#9A9AA6"
              : "#C9C9D2",
        strokeWidth: 1.8,
        strokeDasharray: e.confidence === "inferred" ? "5 4" : undefined,
      },
    }));
  const linked = selection
    ? (queue?.items.filter(
      (q) =>
        q.issue_id === selection.id ||
        q.affected_requirement_ids.includes(selection.id) ||
        q.downstream_requirement_ids.includes(selection.id),
    ) ?? [])
    : [];
  const selectedSource =
    selection?.type === "requirement"
      ? report?.requirements.find((r) => r.requirement.id === selection.id)
        ?.evidence[0]
      : report?.diagnostics.find((d) => d.id === selection?.id)?.evidence[0];
  const renderList = (ids: string[]) =>
    ids.length ? (
      ids.map((id) => (
        <div className="inspector-chip" key={id}>
          {labelFor(id)}
        </div>
      ))
    ) : (
      <div className="inspector-empty">None</div>
    );
  return (
    <div className="graph-grid ide-split">
      <section className="panel graph-panel">
        <div className="graph-canvas">
          <div className="graph-overlay">
            <div className="graph-map-label">
              Dependency map <span>{visible.length} nodes</span>
            </div>
            <div className="graph-filter" aria-label="Dependency filter">
              {(["all", "explicit", "inferred", "issues"] as const).map((f) => (
                <button
                  key={f}
                  className={filter === f ? "active" : ""}
                  aria-pressed={filter === f}
                  onClick={() => {
                    setFilter(f);
                    setSelection(null);
                  }}
                >
                  {f === "issues" ? "Issues only" : pretty(f)}
                </button>
              ))}
            </div>
          </div>
          <ReactFlow
            key={graph.project_id + ":" + graph.revision + ":" + filter}
            defaultNodes={nodes}
            defaultEdges={edges}
            onNodeClick={(_, node) =>
              setSelection(graph.nodes.find((n) => n.id === node.id) ?? null)
            }
            onPaneClick={() => setSelection(null)}
            fitView
            fitViewOptions={{ padding: 0.17, maxZoom: 1.1 }}
            minZoom={0.12}
            maxZoom={2}
            nodesConnectable={false}
            elementsSelectable
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#3E3E45" gap={20} />
            <Controls showInteractive={false} position="bottom-right" />
          </ReactFlow>
          {visible.length === 0 && (
            <div className="graph-no-results">No nodes match this filter.</div>
          )}
          <div className="legend">
            <span>
              <span className="dot success" /> Clear
            </span>
            <span>
              <span className="dot warning" /> Unclear
            </span>
            <span>
              <span className="dot error" /> Blocked
            </span>
            <span>
              <i className="line-solid" /> Explicit
            </span>
            <span>
              <i className="line-dashed" /> Inferred
            </span>
          </div>
        </div>
      </section>
      <section className="panel graph-inspector">
        <div className="panel-head">
          <span className="eyebrow">NODE INSPECTOR</span>
          {selection && (
            <span className="diagnostic-code">{shortId(selection)}</span>
          )}
        </div>
        {selection ? (
          <div className="inspector-body">
            <h2>{selection.label}</h2>
            <Badge tone={toneFor(selection)}>
              <span className={"dot " + toneFor(selection)} />
              {selection.dependency_status &&
                selection.dependency_status !== "clear"
                ? pretty(selection.dependency_status)
                : pretty(selection.status)}
            </Badge>
            <p>{selection.description}</p>
            {loading && (
              <div aria-busy="true" aria-label="Calculating impact">
                <div className="skeleton skeleton-chip" />
                <div className="skeleton skeleton-chip" style={{ width: "82%" }} />
              </div>
            )}
            {error && <div className="callout error">{error}</div>}
            {impact && (
              <>
                <h4>Prerequisites</h4>
                {renderList(impact.prerequisite_ids)}
                <h4>Downstream impact</h4>
                {renderList(impact.impacted_requirement_ids)}
                {impact.blocked_by.length > 0 && (
                  <>
                    <h4>Blocked by</h4>
                    {renderList(impact.blocked_by)}
                  </>
                )}
                {impact.inferred_only_impacted_ids.length > 0 && (
                  <div className="callout warning compact">
                    Some impact is inferred, not confirmed.
                  </div>
                )}
              </>
            )}
            <h4>Open issues</h4>
            {linked.length ? (
              linked.map((q) => (
                <button
                  className={"inspector-issue " + q.severity}
                  key={q.question_id}
                  onClick={() => onResolve(q.question_id)}
                >
                  <IconFor severity={q.severity} />
                  {q.title}
                </button>
              ))
            ) : (
              <div className="inspector-empty">None linked to this node</div>
            )}
          </div>
        ) : (
          <Empty icon={<GitBranch size={27} />} heading="Inspect a requirement">
            Select a node to see its prerequisites, downstream impact and open
            issues.
          </Empty>
        )}
        {selection && (
          <div className="inspector-actions">
            <button
              className="secondary full"
              disabled={!selectedSource}
              onClick={() => {
                if (selectedSource) onSource(selectedSource);
              }}
            >
              View source requirement
            </button>
            <button
              className="primary full"
              disabled={!linked.length}
              onClick={() => {
                if (linked[0]) onResolve(linked[0].question_id);
              }}
            >
              Resolve issue
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
function ResolveView({
  busy,
  run,
  onInstalled,
  onCompile,
}: {
  busy: boolean;
  run: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
  onInstalled: (p: Project) => Promise<void>;
  onCompile: () => void;
}) {
  const { project, queue, selectedQuestion, set } = useWorkspace();
  const selected =
    queue?.items.find((q) => q.question_id === selectedQuestion) ??
    queue?.items[0];
  const [answer, setAnswer] = useState(""),
    [replacement, setReplacement] = useState(""),
    [operation, setOperation] = useState<"replace" | "append">("replace"),
    [spanIndex, setSpanIndex] = useState(0),
    [preview, setPreview] = useState<FixPreview | null>(null),
    [feedback, setFeedback] = useState("");
  useEffect(() => {
    setAnswer(selected?.recorded_answer ?? "");
    setReplacement(selected?.evidence[0]?.text ?? "");
    setOperation(
      selected?.suggested_fix.allowed_operations.includes("replace")
        ? "replace"
        : "append",
    );
    setSpanIndex(0);
    setPreview(null);
    setFeedback("");
  }, [selected?.question_id, project?.revision]);
  const change = (fn: () => void) => {
    fn();
    setPreview(null);
    setFeedback("");
  };
  const payload = (): ResolveEdit => ({
    expected_revision: project!.revision,
    question_id: selected!.question_id,
    answer,
    operation,
    span_index: operation === "replace" ? spanIndex : null,
    replacement,
  });
  if (!project || !queue)
    return (
      <section className="panel graph-empty">
        <Empty
          icon={<CircleHelp size={30} />}
          heading="No questions to resolve"
          action={
            <button className="primary" onClick={onCompile}>
              Go to Compile <ArrowRight size={16} />
            </button>
          }
        >
          Compile a brief first to get your prioritized clarification queue.
        </Empty>
      </section>
    );
  const canPreview =
    !!selected &&
    !!answer.trim() &&
    (operation === "replace" || !!replacement.trim()) &&
    !busy;
  const selectQuestion = (q: ResolveItem) =>
    set({ selectedQuestion: q.question_id });
  return (
    <>
      <div className="resolve-grid ide-split">
        <section className="panel queue-panel">
          <div className="panel-head">
            <div className="panel-title">Resolve issues</div>
            <span className="diagnostic-code">
              {queue.validated_fix_count} validated · {queue.open_count} open
            </span>
          </div>
          <div className="queue-list">
            <span className="eyebrow">ISSUE QUEUE</span>
            {queue.items.length ? (
              queue.items.map((q, i) => (
                <button
                  key={q.question_id}
                  className={
                    "queue-item " +
                    (selected?.question_id === q.question_id ? "selected" : "")
                  }
                  onClick={() => selectQuestion(q)}
                  disabled={busy}
                >
                  <div>
                    <div className="row-between">
                      <span className={q.severity + "-text diagnostic-code"}>
                        {q.code}
                      </span>
                      <span className={q.severity + "-text"}>
                        {pretty(q.priority)}
                      </span>
                    </div>
                    <strong>{q.code === "BR303" ? "Checkout rules conflict" : q.title}</strong>
                    <span>
                      {q.evidence.length
                        ? "Lines " +
                        [
                          ...new Set(q.evidence.map((e) => e.start_line)),
                        ].join(", ")
                        : "No source line"}
                    </span>
                  </div>
                </button>
              ))
            ) : (
              <Empty icon={<CheckCircle2 size={28} />} heading="Queue cleared">
                No outstanding questions detected.
              </Empty>
            )}
          </div>
        </section>
        <section className="panel resolve-detail">
          {selected ? (
            <div className="resolve-form">
              <div className="question">
                <div className="question-meta">
                  <Badge tone={selected.severity}>
                    <span className={"dot " + selected.severity} />
                    {pretty(selected.priority)} issue
                  </Badge>
                  <span className="diagnostic-code">
                    {selected.code}
                    {selected.evidence.length
                      ? " · Lines " +
                      [
                        ...new Set(
                          selected.evidence.map((e) => e.start_line),
                        ),
                      ].join(", ")
                      : ""}
                  </span>
                </div>
                <h2>{selected.question}</h2>
                <p>{selected.rationale}</p>
                {selected.code === "BR303" && (
                  <p className="resolve-next-step"><strong>Next step:</strong> Choose whether shoppers may check out without logging in. Update the conflicting source line below, then preview and apply the fix.</p>
                )}
                <div className="resolve-evidence-grid">
                  <div className="source-quote">
                    <span className="source-card-title">Source statements</span>
                    {selected.evidence.length ? (
                      selected.evidence.map((e, i) => (
                        <p key={i} className={selected.severity}>
                          <small>{String(e.start_line).padStart(2, "0")}</small>
                          {e.text}
                        </p>
                      ))
                    ) : (
                      <p>No specific source span. Add a clear requirement.</p>
                    )}
                  </div>
                  <div className="affected-card">
                    <span className="source-card-title">
                      Affected requirements
                    </span>
                    {selected.affected_requirement_ids.length ? (
                      selected.affected_requirement_ids.map((id) => (
                        <div className="affected-pill" key={id}>
                          {project.analysis.requirements.find(
                            (r) => r.id === id,
                          )?.title ?? id}
                        </div>
                      ))
                    ) : (
                      <p className="muted">No linked requirements</p>
                    )}
                    {selected.downstream_requirement_ids.length > 0 && (
                      <span className="muted">
                        {selected.downstream_requirement_ids.length} downstream
                        requirements
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <label>
                Your decision
                <textarea
                  value={answer}
                  onChange={(e) => change(() => setAnswer(e.target.value))}
                  placeholder="Write a concrete decision…"
                  rows={2}
                  maxLength={4000}
                  disabled={busy}
                />
              </label>
              {selected.suggested_fix.options.length > 0 && (
                <div className="option-chips">
                  {selected.suggested_fix.options.map((opt, i) => (
                    <button
                      key={i}
                      className={answer === opt ? "chosen" : ""}
                      onClick={() => change(() => setAnswer(opt))}
                      disabled={busy}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
              <div className="diff-panel">
                <div className="diff-heading">
                  <strong>Revised requirement · Before & after</strong>
                  <span
                    className={
                      "diagnostic-code " +
                      (preview?.target_status === "not_detected_after_recompile"
                        ? "success-text"
                        : "muted")
                    }
                  >
                    {preview?.target_status === "not_detected_after_recompile"
                      ? "Verified · Target diagnostic cleared"
                      : preview
                        ? "Issue persists"
                        : "Unverified · Run compiler"}
                  </span>
                </div>
                <div className="diff-content">
                  <p className="muted">{selected.suggested_fix.instruction}</p>
                  <div className="operation-row">
                    <label>
                      Edit action
                      <select
                        disabled={busy}
                        value={operation}
                        onChange={(e) =>
                          change(() => {
                            const op = e.target.value as "replace" | "append";
                            setOperation(op);
                            setReplacement(
                              op === "replace"
                                ? (selected.evidence[spanIndex]?.text ?? "")
                                : "",
                            );
                          })
                        }
                      >
                        {selected.suggested_fix.allowed_operations.map((op) => (
                          <option key={op} value={op}>
                            {op === "replace"
                              ? "Replace evidence"
                              : "Append requirement"}
                          </option>
                        ))}
                      </select>
                    </label>
                    {operation === "replace" && (
                      <label>
                        Evidence span
                        <select
                          value={spanIndex}
                          disabled={busy}
                          onChange={(e) =>
                            change(() => {
                              const i = Number(e.target.value);
                              setSpanIndex(i);
                              setReplacement(selected.evidence[i]?.text ?? "");
                            })
                          }
                        >
                          {selected.evidence.map((e, i) => (
                            <option key={i} value={i}>
                              Line {e.start_line}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  {operation === "replace" && selected.evidence[spanIndex] && (
                    <div className="diff-line error-text">
                      <span>−</span>
                      {selected.evidence[spanIndex].text}
                    </div>
                  )}
                  <label className="diff-edit">
                    {operation === "replace"
                      ? "Replacement text"
                      : "New requirement"}
                    <textarea
                      rows={3}
                      maxLength={4000}
                      value={replacement}
                      onChange={(e) =>
                        change(() => setReplacement(e.target.value))
                      }
                      disabled={busy}
                      placeholder="Write the exact source text to save."
                    />
                  </label>
                </div>
              </div>
              {feedback && (
                <div className="callout success">
                  <CheckCircle2 size={16} />
                  {feedback}
                </div>
              )}
              {preview && (
                <div
                  className={
                    "preview-card " +
                    (preview.target_status === "still_detected"
                      ? "warning"
                      : "success")
                  }
                >
                  <div className="row-between">
                    <strong>
                      {preview.target_status === "still_detected"
                        ? "Issue persists"
                        : "Compiler no longer detects this issue"}
                    </strong>
                    <Badge
                      tone={
                        preview.target_status === "still_detected"
                          ? "warning"
                          : "success"
                      }
                    >
                      {preview.previous_readiness_score} →{" "}
                      {preview.report.readiness_score}
                    </Badge>
                  </div>
                  <p>{preview.note}</p>
                  <small>
                    {preview.removed_diagnostic_ids.length} diagnostics removed
                    · {preview.added_diagnostic_ids.length} added
                  </small>
                  {preview.added_diagnostic_ids.length > 0 && (
                    <div className="added-issues">
                      <b>New diagnostics to review</b>
                      {preview.report.diagnostics
                        .filter((d) =>
                          preview.added_diagnostic_ids.includes(d.id),
                        )
                        .map((d) => (
                          <p key={d.id}>
                            <IconFor severity={d.severity} size={13} />{" "}
                            {d.title}
                          </p>
                        ))}
                    </div>
                  )}
                  <details>
                    <summary>View updated source</summary>
                    <pre>{preview.raw_brief}</pre>
                  </details>
                </div>
              )}
              <div className="resolve-actions">
                <span className="verification-note">
                  Fixes must pass the Python Rules Engine before the targeted
                  issue can be marked resolved.
                </span>
                <button
                  className="ghost"
                  disabled={busy || !answer.trim()}
                  onClick={async () => {
                    const result = await run(() =>
                      api.record(
                        project.id,
                        selected.question_id,
                        answer,
                        project.revision,
                      ),
                    );
                    if (result) {
                      await run(() => onInstalled(result));
                      setFeedback(
                        "Decision recorded. The diagnostic remains open until a source fix is validated.",
                      );
                    }
                  }}
                >
                  Record only
                </button>
                <button
                  className="secondary"
                  disabled={!canPreview}
                  onClick={async () => {
                    const result = await run(() =>
                      api.preview(project.id, payload()),
                    );
                    if (result) setPreview(result);
                  }}
                >
                  Preview &amp; verify
                </button>
                <button
                  className="primary"
                  disabled={
                    busy ||
                    preview?.target_status !== "not_detected_after_recompile"
                  }
                  onClick={async () => {
                    const result = await run(() =>
                      api.apply(project.id, payload()),
                    );
                    if (result) {
                      await run(() => onInstalled(result.project));
                      setFeedback("Validated fix saved as a new revision.");
                    }
                  }}
                >
                  <Check size={15} /> Apply validated fix
                </button>
              </div>
            </div>
          ) : (
            <Empty
              icon={<CheckCircle2 size={32} />}
              heading="No remaining decisions"
            >
              All detected clarification questions are resolved. Review the
              exported brief before building.
            </Empty>
          )}
        </section>
      </div>
    </>
  );
}
export function App() {
  const {
    session,
    local,
    health,
    projects,
    project,
    report,
    queue,
    draft,
    mode,
    set,
    clear,
    install,
  } = useWorkspace();
  const [checking, setChecking] = useState(true),
    [projectsLoading, setProjectsLoading] = useState(false),
    [healthError, setHealthError] = useState(""),
    [busy, setBusy] = useState(false),
    [showActionLoading, setShowActionLoading] = useState(false),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [title, setTitle] = useState(""),
    [accountMenu, setAccountMenu] = useState(false),
    [showLanding, setShowLanding] = useState(false),
    [authRoute, setAuthRoute] = useState<"landing" | "login" | "signup">(
      "landing",
    ),
    [sourceFocus, setSourceFocus] = useState<SourceSpan | null>(null),
    [modal, setModal] = useState<"history" | "export" | null>(null),
    [revisions, setRevisions] = useState<Revision[]>([]),
    [snapshot, setSnapshot] = useState<Project | null>(null),
    [brief, setBrief] = useState<Brief | null>(null);
  const lock = useRef(false);
  const generation = useRef(0);
  const pageRestored = useRef(false);
  const checkStarted = useRef(false);
  const actionFromNavbar = useRef(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const dirty = draft !== (project?.raw_brief ?? "");
  const check = async () => {
    setChecking(true);
    setHealthError("");
    try {
      const saved = savedPageState();
      const restored = await api.restore();
      const nextHealth = await api.health();
      set({ health: nextHealth });
      const restoreLocal = !restored && saved?.local && nextHealth.auth_mode === "dev";
      if (restoreLocal) set({ local: true });
      if (restored || restoreLocal) {
        await list();
        if (saved?.projectId) {
          try {
            await hydrate(await api.project(saved.projectId));
          } catch {
            // The project may have been deleted since this tab was last loaded.
          }
        }
        if (saved) {
          set({ mode: saved.mode === "projects" || saved.projectId ? saved.mode : "projects" });
          if (saved.projectId && useWorkspace.getState().project?.id === saved.projectId) {
            set({ draft: saved.draft });
            setTitle(saved.title);
          } else if (!saved.projectId && saved.mode === "compile") {
            set({ mode: "compile", draft: saved.draft });
            setTitle(saved.title);
          }
          setShowLanding(saved.showLanding);
        }
      } else if (saved) {
        setShowLanding(saved.showLanding);
        setAuthRoute(saved.authRoute);
      }
    } catch (e) {
      set({ health: null });
      setHealthError(err(e));
    } finally {
      pageRestored.current = true;
      setChecking(false);
    }
  };
  useEffect(() => {
    const unbind = bindSession((next) => {
      if (!next) {
        generation.current++;
        clear();
      } else set({ session: next, local: false });
    });
    if (!checkStarted.current) {
      checkStarted.current = true;
      void check();
    }
    return unbind;
  }, []);
  useEffect(() => {
    if (!pageRestored.current) return;
    sessionStorage.setItem(pageStateKey, JSON.stringify({
      mode, projectId: project?.id ?? null, draft, title, local,
      showLanding, authRoute,
    } satisfies PageState));
  }, [mode, project?.id, draft, title, local, showLanding, authRoute, checking]);
  useEffect(() => {
    if (!busy) {
      setShowActionLoading(false);
      return;
    }
    if (actionFromNavbar.current) return;
    const timer = window.setTimeout(() => setShowActionLoading(true), 180);
    return () => window.clearTimeout(timer);
  }, [busy]);
  useEffect(() => {
    if (!accountMenu) return;
    const onPointer = (e: MouseEvent) => {
      if (
        accountMenuRef.current &&
        e.target instanceof globalThis.Node &&
        !accountMenuRef.current.contains(e.target)
      ) {
        setAccountMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountMenu(false);
    };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [accountMenu]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const stamp = generation.current;
    try {
      const result = await fn();
      return stamp === generation.current ? result : undefined;
    } catch (e) {
      setError(err(e));
      return undefined;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const hydrate = async (p: Project) => {
    const stamp = generation.current;
    const [r, g, q] = await Promise.all([
      api.report(p.id),
      api.graph(p.id),
      api.queue(p.id),
    ]);
    if (stamp !== generation.current) return;
    if (g.revision !== p.revision || q.revision !== p.revision)
      throw new Error(
        "Project changed while loading. Open it again to refresh.",
      );
    install(p, r, g, q);
    setTitle(p.title);
  };
  const list = async () => {
    const stamp = generation.current;
    setProjectsLoading(true);
    try {
      const p = await api.projects();
      if (stamp === generation.current) set({ projects: p });
    } finally {
      if (stamp === generation.current) setProjectsLoading(false);
    }
  };
  const auth = async (
    signup: boolean,
    email: string,
    password: string,
    name: string,
  ) => {
    const next = signup
      ? await api.signup(email, password, name)
      : await api.login(email, password);
    updateSession(next);
    setShowLanding(false);
    set({ mode: "projects" });
    try {
      await list();
    } catch (e) {
      setError(err(e));
    }
  };
  const localStart = async () => {
    generation.current++;
    set({ local: true, session: null, mode: "projects" });
    setError("");
    await run(list);
  };
  const confirmDiscard = () =>
    !dirty || window.confirm("Discard the uncompiled source changes?");
  const newProject = () => {
    if (busy || !confirmDiscard()) return;
    set({
      project: null,
      report: null,
      graph: null,
      queue: null,
      draft: "",
      mode: "compile",
      selectedDiagnostic: null,
      selectedQuestion: null,
    });
    setTitle("");
    setError("");
  };
  const open = async (id: string, targetMode: Mode = "compile") => {
    if (busy) return;
    if (id === project?.id) {
      if (targetMode !== "compile" && dirty) {
        setError("Compile your source changes before opening this mode.");
        return;
      }
      set({ mode: targetMode });
      return;
    }
    if (!confirmDiscard()) return;
    await run(async () => {
      await hydrate(await api.project(id));
      set({ mode: targetMode });
    });
  };
  const renameProject = async (id: string, nextTitle: string) => {
    const updated = await run(async () => {
      const p = await api.rename(id, nextTitle);
      if (project?.id === id) {
        await hydrate(p);
      } else {
        set({
          projects: projects.map((item) =>
            item.id === id
              ? {
                ...item,
                title: p.title,
                revision: p.revision,
                updated_at: p.updated_at,
              }
              : item,
          ),
        });
      }
      return p;
    });
    if (updated) setToast("Project renamed");
  };
  const deleteProject = async (id: string) => {
    const ok = await run(async () => {
      await api.remove(id);
      if (project?.id === id) {
        set({
          project: null,
          report: null,
          graph: null,
          queue: null,
          draft: "",
          selectedDiagnostic: null,
          selectedQuestion: null,
          projects: projects.filter((item) => item.id !== id),
        });
        setTitle("");
      } else {
        set({
          projects: projects.filter((item) => item.id !== id),
        });
      }
      return true;
    });
    if (ok) setToast("Project deleted");
  };
  const openProjectHistory = async (id: string) => {
    await run(async () => {
      if (project?.id !== id) {
        await hydrate(await api.project(id));
      }
      const r = await api.history(id);
      setRevisions(r);
      setSnapshot(null);
      setModal("history");
    });
  };
  const exportProjectBrief = async (id: string) => {
    await run(async () => {
      if (project?.id !== id) {
        await hydrate(await api.project(id));
      }
      const b = await api.brief(id);
      setBrief(b);
      setModal("export");
    });
  };
  const createFromProjects = async (newTitle: string, newBrief: string) => {
    const p = await run(async () => {
      const created = await api.create(newTitle, newBrief);
      await hydrate(created);
      set({ mode: "compile" });
      return created;
    });
    if (p) setToast("Created and compiled revision " + p.revision);
  };
  const startDraftFromProjects = (newTitle: string, newBrief: string) => {
    if (busy || !confirmDiscard()) return;
    set({
      project: null,
      report: null,
      graph: null,
      queue: null,
      draft: newBrief,
      mode: "compile",
      selectedDiagnostic: null,
      selectedQuestion: null,
    });
    setTitle(newTitle);
    setError("");
  };
  const compile = async () => {
    if (draft.trim().length < 5) return;
    const p = await run(async () => {
      const p = project
        ? await api.compile(project.id, draft, project.revision)
        : await api.create(title.trim() || draft.trim().split(/[.!?\n]/)[0].slice(0, 60).trim() || "New project", draft);
      await hydrate(p);
      return p;
    });
    if (p) setToast("Compiled and saved revision " + p.revision);
  };
  const chat = async (message: string) => {
    const saved = await run(async () => {
      let next: Project;
      if (project) {
        try {
          next = await api.chat(project.id, message, project.revision);
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 404) throw error;
          next = await api.compile(project.id, `${project.raw_brief}\n${message}`, project.revision);
        }
      } else {
        next = await api.create(title.trim() || message.split(/[.!?\n]/)[0].slice(0, 60).trim() || "New project", message);
      }
      await hydrate(next);
      return next;
    });
    if (!saved) throw new Error("Could not save the reply.");
  };
  const switchMode = (m: Mode) => {
    if (m !== "compile" && m !== "projects" && dirty && project) {
      setError("Compile your source changes before opening this mode.");
      return;
    }
    set({ mode: m });
    setError("");
  };
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && mode === "compile") {
        e.preventDefault();
        if (!busy) {
          actionFromNavbar.current = false;
          void compile();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [draft, title, project, mode, busy]);
  const logout = async () => {
    if (!confirmDiscard()) return;
    await run(async () => {
      try {
        if (session) await api.logout();
      } finally {
        updateSession(null);
        setTitle("");
        setModal(null);
        setAuthRoute("login");
        setError("");
      }
    });
  };
  const openHistory = async () => {
    if (!project) return;
    const r = await run(() => api.history(project.id));
    if (r) {
      setRevisions(r);
      setSnapshot(null);
      setModal("history");
    }
  };
  const exportBrief = async () => {
    if (!project || dirty) return;
    const b = await run(() => api.brief(project.id));
    if (b) {
      setBrief(b);
      setModal("export");
    }
  };
  const download = () => {
    if (!brief) return;
    const href = URL.createObjectURL(
      new Blob([brief.markdown], { type: "text/markdown;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = href;
    a.download =
      (brief.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "brief") +
      "-r" +
      brief.revision +
      ".md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    setToast("Brief downloaded");
  };
  if (checking && !session && !local)
    return (
      <div className="workspace app-boot-skeleton" aria-busy="true" aria-label="Loading workspace">
        <header className="topbar">
          <div className="workspace-identity">
            <Logo />
          </div>
          {mode !== "projects" && <nav className="mode-tabs" aria-label="Workspace modes">
            {modes.filter(({ id }) => id !== "projects").map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={mode === id ? "active" : ""}
                disabled
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </nav>}
          <div className="top-actions" />
        </header>
        <div className="app-boot-body">
          <span className="skeleton skeleton-line lg" style={{ width: 180, height: 26 }} />
          <div className="projects-card-list">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="projects-row projects-row-skeleton">
                <div className="projects-row-main">
                  <span className="skeleton skeleton-line lg" style={{ width: 170 }} />
                  <span className="skeleton skeleton-line sm" style={{ width: 110 }} />
                </div>
                <span className="skeleton skeleton-pill" style={{ width: 84 }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  if (showLanding)
    return (
      <Landing
        onLogin={() => {
          setShowLanding(false);
          window.scrollTo(0, 0);
        }}
        onSignup={() => {
          setShowLanding(false);
          window.scrollTo(0, 0);
        }}
        onExplore={() => {
          setShowLanding(false);
          window.scrollTo(0, 0);
        }}
      />
    );
  if (!session && !local && authRoute === "landing")
    return (
      <Landing
        onLogin={() => {
          setAuthRoute("login");
          window.scrollTo(0, 0);
        }}
        onSignup={() => {
          setAuthRoute("signup");
          window.scrollTo(0, 0);
        }}
        onExplore={() => {
          if (health?.auth_mode === "dev") {
            void localStart();
          } else {
            setAuthRoute("login");
            window.scrollTo(0, 0);
          }
        }}
      />
    );
  if (!session && !local)
    return (
      <AuthScreen
        signup={authRoute === "signup"}
        onSwitch={(next) => setAuthRoute(next ? "signup" : "login")}
        onBack={() => setAuthRoute("landing")}
        healthError={healthError}
        loading={checking}
        onRetry={check}
        onDev={localStart}
        onAuth={auth}
      />
    );
  const userName = session?.user.display_name || "Local workspace";
  const initials =
    userName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "U";
  return (
    <div className="workspace" onClickCapture={(event) => {
      actionFromNavbar.current = !!(event.target as HTMLElement).closest(".topbar");
    }}>
      {showActionLoading && (
        <div className="action-loading" role="status" aria-live="polite">
          <Loader2 size={18} className="spin" aria-hidden="true" />
          <span>Working…</span>
        </div>
      )}
      <header className={"topbar" + (mode === "projects" ? " projects-topbar" : "")}>
        <div className="workspace-identity">
          <Logo />
          <span className="identity-divider">/</span>
          <button
            className="project-trigger"
            onClick={() => switchMode("projects")}
            aria-label="All projects"
            title="View all projects"
          >
            <span>{project?.title || title || "Untitled project"}</span>
          </button>
          <button
            className="revision-pill"
            disabled={!project || busy}
            onClick={openHistory}
          >
            {project
              ? "Revision " + String(project.revision).padStart(2, "0")
              : "Draft"}{" "}
          </button>
        </div>
        {mode !== "projects" && <nav className="mode-tabs" aria-label="Workspace modes">
          {modes.filter(({ id }) => id !== "projects").map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={mode === id ? "active" : ""}
              aria-current={mode === id ? "page" : undefined}
              onClick={() => switchMode(id)}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </nav>}
        <div className="top-actions">
          <span className="top-readiness">
            {report ? report.readiness_score + "% readiness" : "Not compiled"}
          </span>
          <button
            className="primary top-compile"
            disabled={busy || (mode !== "compile" && draft.trim().length < 5)}
            onClick={() => {
              const prompt = mode === "compile" ? document.getElementById("compile-prompt-input") as HTMLTextAreaElement | null : null;
              if (prompt?.form) prompt.form.requestSubmit();
              else {
                set({ mode: "compile" });
                void compile();
              }
            }}
          >
            <Zap size={13} />
            {busy ? "Working…" : "Compile"}
          </button>
          <button
            className="icon-button export-icon"
            title="Export brief"
            aria-label="Export brief"
            disabled={!project || dirty || busy}
            onClick={exportBrief}
          >
            <ArrowDownToLine size={16} />
          </button>
          <div className="account-menu-wrap" ref={accountMenuRef}>
            <button
              type="button"
              className="topbar-avatar account-trigger"
              title={userName}
              aria-label={`Account menu (${userName})`}
              aria-haspopup="menu"
              aria-expanded={accountMenu}
              onClick={() => {
                setAccountMenu((v) => !v);
              }}
            >
              {initials}
            </button>
            {accountMenu && (
              <div
                className="account-dropdown"
                role="menu"
                aria-label="Account options"
              >
                <div className="account-dropdown-header">
                  <div className="avatar">{initials}</div>
                  <div>
                    <strong>{userName}</strong>
                    <small>{session?.user.email ?? "Development mode"}</small>
                  </div>
                </div>
                <div className="account-dropdown-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="account-dropdown-item"
                  onClick={() => {
                    setAccountMenu(false);
                    switchMode("projects");
                  }}
                >
                  <FolderOpen size={15} />
                  <span>All projects</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="account-dropdown-item"
                  disabled={busy}
                  onClick={() => {
                    setAccountMenu(false);
                    newProject();
                  }}
                >
                  <Plus size={15} />
                  <span>New project</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="account-dropdown-item"
                  disabled={busy}
                  onClick={() => {
                    setAccountMenu(false);
                    void run(list);
                  }}
                >
                  <RefreshCw size={15} />
                  <span>Refresh projects</span>
                </button>
                <div className="account-dropdown-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="account-dropdown-item"
                  disabled={!project || busy}
                  onClick={() => {
                    setAccountMenu(false);
                    void openHistory();
                  }}
                >
                  <History size={15} />
                  <span>Revision history</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="account-dropdown-item"
                  disabled={!project || dirty || busy}
                  onClick={() => {
                    setAccountMenu(false);
                    void exportBrief();
                  }}
                >
                  <ArrowDownToLine size={15} />
                  <span>Export brief</span>
                </button>
                <div className="account-dropdown-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="account-dropdown-item danger"
                  disabled={busy}
                  onClick={() => {
                    setAccountMenu(false);
                    void logout();
                  }}
                >
                  <LogOut size={15} />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="main ide-main">
        {error && (
          <div className="callout error ide-alert" role="alert">
            <CircleAlert size={17} />
            <span>{error}</span>
            <button
              className="icon-button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
            >
              <X size={16} />
            </button>
          </div>
        )}
        {report?.notice &&
          !report.notice.startsWith("Python rules are active.") && (
            <div className="callout warning ide-alert">
              <Info size={16} />
              {report.notice}
            </div>
          )}
        {mode === "projects" ? (
          <ProjectsView
            projects={projects}
            loading={projectsLoading}
            busy={busy}
            onOpen={open}
            onCreate={createFromProjects}
            onStartDraft={startDraftFromProjects}
            onRename={renameProject}
            onDelete={deleteProject}
            onHistory={openProjectHistory}
            onExport={exportProjectBrief}
            onBackToLanding={() => {
              setShowLanding(true);
              window.scrollTo(0, 0);
            }}
          />
        ) : mode === "compile" ? (
          <CompileView
            busy={busy}
            onCompile={compile}
            onChat={chat}
            title={title}
            setTitle={setTitle}
            onMode={switchMode}
            focusSpan={sourceFocus}
            onFocusConsumed={() => setSourceFocus(null)}
          />
        ) : mode === "graph" ? (
          <GraphView
            onCompile={() => switchMode("compile")}
            onSource={(span) => {
              setSourceFocus(span);
              switchMode("compile");
            }}
            onResolve={(question) => {
              set({ selectedQuestion: question });
              switchMode("resolve");
            }}
          />
        ) : (
          <ResolveView
            busy={busy}
            run={run}
            onInstalled={hydrate}
            onCompile={() => switchMode("compile")}
          />
        )}
      </main>
      <footer className="ide-status">
        <div>
          <span className="error-text">
            <span className="dot error" />
            {report?.summary.errors ?? 0}{" "}
            {report?.summary.errors === 1 ? "Error" : "Errors"}
          </span>
          <span className="warning-text">
            <span className="dot warning" />
            {report?.summary.warnings ?? 0}{" "}
            {report?.summary.warnings === 1 ? "Warning" : "Warnings"}
          </span>
          <span>
            {report ? report.readiness_score + "% readiness" : "Not compiled"}
          </span>
          {dirty && project && (
            <span className="warning-text">Uncompiled changes</span>
          )}
        </div>
        <div>
          <span>{local ? "Local demo" : "Signed in"}</span>
          <span>
            <span
              className={
                "dot " + (health?.status === "ok" ? "success" : "warning")
              }
            />
            {report?.engine === "llm"
              ? "AI enhanced"
              : health?.engine_configured === "llm"
                ? "Hybrid configured"
                : "Python Rules Engine"}
          </span>
        </div>
      </footer>
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={19} />
          {toast}
          <button
            className="icon-button"
            onClick={() => setToast("")}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {modal === "history" && (
        <Modal title="Revision history" onClose={() => setModal(null)}>
          <div className="history-list">
            {revisions.map((r) => (
              <button
                className="history-row"
                disabled={busy}
                key={r.revision}
                onClick={async () => {
                  if (project) {
                    const p = await run(() =>
                      api.revision(project.id, r.revision),
                    );
                    if (p) setSnapshot(p);
                  }
                }}
              >
                <Clock3 size={17} />
                <div>
                  <strong>Revision {r.revision}</strong>
                  <small>
                    {pretty(r.reason)} · {dateLabel(r.created_at)}
                  </small>
                </div>
                <Badge>{r.readiness_score}/100</Badge>
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
          {snapshot && (
            <div className="snapshot">
              <h3>Revision {snapshot.revision} · Read-only</h3>
              <pre>{snapshot.raw_brief}</pre>
            </div>
          )}
        </Modal>
      )}
      {modal === "export" && brief && (
        <Modal title="Export project brief" onClose={() => setModal(null)}>
          <div className="row-between">
            <Badge tone={brief.ready ? "success" : "warning"}>
              {brief.ready ? "Ready" : "Unresolved issues remain"}
            </Badge>
            <Badge>Revision {brief.revision}</Badge>
          </div>
          <p className="muted">
            {brief.readiness_score}/100 readiness · Markdown includes
            requirements, dependencies, decisions, and unresolved issues.
          </p>
          <pre className="export-preview">{brief.markdown}</pre>
          <div className="modal-actions">
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(brief.markdown);
                  setToast("Copied to clipboard");
                } catch {
                  setError(
                    "Clipboard unavailable. Download the brief instead.",
                  );
                }
              }}
            >
              Copy markdown
            </button>
            <button className="primary" onClick={download}>
              <ArrowDownToLine size={16} /> Download .md
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
