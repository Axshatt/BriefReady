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
  BookOpen,
  Braces,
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
  GitBranch,
  History,
  Info,
  Layers3,
  LogOut,
  Menu,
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
import { api, bindSession, updateSession } from "./api";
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
    <div className="brand">
      <div className="brand-mark">
        <Braces size={23} strokeWidth={2.4} />
        <span />
      </div>
      <div>
        Brief<span>Ready</span>
        <small>REQUIREMENTS WORKSPACE</small>
      </div>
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
}: {
  loading: boolean;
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
  const [signup, setSignup] = useState(false),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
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
    <div className="auth-page">
      <div className="auth-story">
        <Logo />
        <div className="auth-copy">
          <Badge tone="lavender">
            <Zap size={12} /> Build with confidence
          </Badge>
          <h1>
            Clarity before
            <br />
            the first <em>commit.</em>
          </h1>
          <p>
            Turn messy project briefs into a structured, traceable plan. Catch
            contradictions, map dependencies, and resolve decisions before
            development begins.
          </p>
          <div className="auth-preview">
            {modes.map(({ label, icon: Icon, description }) => (
              <div key={label}>
                <span className="mode-icon">
                  <Icon size={19} />
                </span>
                <div>
                  <b>{label}</b>
                  <small>{description}</small>
                </div>
                <ChevronRight size={17} />
              </div>
            ))}
          </div>
        </div>
        <span className="auth-foot">
          BriefReady <span>•</span> Built for clearer requirements.
        </span>
      </div>
      <div className="auth-main">
        <div className="auth-card">
          <span className="auth-mobile">
            <Logo />
          </span>
          <h2>{signup ? "Create your workspace" : "Welcome back"}</h2>
          <p>
            {signup
              ? "Start organizing your project requirements."
              : "Sign in to continue to your projects."}
          </p>
          {healthError && (
            <div className="callout error">
              <CircleAlert size={16} />
              <div>
                {healthError}
                <button className="text-button" onClick={onRetry}>
                  Retry connection
                </button>
              </div>
            </div>
          )}
          {health && !health.auth_configured && (
            <div className="callout warning">
              <TriangleAlert size={16} />
              <div>
                Authentication is not configured on the backend.{" "}
                {health.auth_mode === "dev"
                  ? "You can use the local demo below."
                  : "Configure Supabase and a JWT secret to sign in."}
              </div>
            </div>
          )}
          <form onSubmit={submit}>
            {signup && (
              <label>
                Name
                <input
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={100}
                  placeholder="Akshat Singh"
                />
              </label>
            )}
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@example.com"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete={signup ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={signup ? 12 : 1}
                placeholder="Enter your password"
              />
            </label>
            {error && (
              <div className="callout error">
                <CircleAlert size={16} />
                {error}
              </div>
            )}
            <button
              className="primary full"
              disabled={busy || loading || !health?.auth_configured}
            >
              {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
              <ArrowRight size={16} />
            </button>
          </form>
          <p className="auth-toggle">
            {signup ? "Already have an account?" : "New to BriefReady?"}{" "}
            <button
              className="text-button"
              onClick={() => {
                setSignup(!signup);
                setError("");
              }}
            >
              {signup ? "Sign in" : "Create an account"}
            </button>
          </p>
          {health?.auth_mode === "dev" && (
            <>
              <div className="or">
                <span />
                Local development
                <span />
              </div>
              <button className="secondary full" onClick={onDev}>
                <Terminal size={17} /> Continue to local workspace{" "}
                <ArrowRight size={15} />
              </button>
              <small className="auth-note">
                Shared local demo namespace. Not for production.
              </small>
            </>
          )}
          {loading && <p className="auth-note">Connecting to FastAPI…</p>}
        </div>
      </div>
    </div>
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
  useEffect(() => {
    if (!span || draft !== source || !input.current) return;
    const top = Array.from(source).slice(0, span.start_offset).join("").length;
    const end = Array.from(source).slice(0, span.end_offset).join("").length;
    input.current.focus();
    input.current.setSelectionRange(top, end);
    input.current.scrollTop = Math.max(0, (span.start_line - 3) * 25);
    if (lines.current) lines.current.scrollTop = input.current.scrollTop;
  }, [span, source, draft]);
  return (
    <section className="panel editor-panel">
      <div className="panel-head">
        <div className="panel-title">
          <FileText size={17} />
          <span>{existing ? "brief.md" : "New project brief"}</span>
          {dirty && <span className="unsaved" title="Unsaved changes" />}
        </div>
        <div className="panel-actions">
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
        <div className="line-numbers" ref={lines} aria-hidden>
          {Array.from(
            { length: Math.max(20, draft.split("\n").length) },
            (_, i) => (
              <div key={i}>{i + 1}</div>
            ),
          )}
        </div>
        <textarea
          ref={input}
          spellCheck={false}
          wrap="off"
          aria-label="Raw project brief"
          value={draft}
          disabled={busy}
          onScroll={() => {
            if (lines.current && input.current)
              lines.current.scrollTop = input.current.scrollTop;
          }}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            "Describe what you want to build.\n\nExample:\nR1: Users must create an account.\nR2: Users must reset their passwords."
          }
          maxLength={20000}
        />
      </div>
      <div className="editor-footer">
        <div>
          <span className="dot lavender" />
          {draft.trim() ? draft.trim().split(/\s+/).length : 0} words{" "}
          <span className="muted">·</span> {draft.length} characters
        </div>
        <button
          className="primary"
          disabled={
            busy || draft.trim().length < 5 || (!existing && !title.trim())
          }
          onClick={onCompile}
        >
          <Zap size={16} />
          {busy ? "Working…" : "Compile brief"}
          <span className="shortcut">⌘ ↵</span>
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
        <strong>{d.title}</strong>
        <p>{d.message}</p>
      </div>
      <ChevronRight size={15} />
    </button>
  );
}
function CompileView({
  busy,
  onCompile,
  title,
  setTitle,
  onMode,
}: {
  busy: boolean;
  onCompile: () => void;
  title: string;
  setTitle: (s: string) => void;
  onMode: (m: Mode) => void;
}) {
  const { project, report, draft, selectedDiagnostic, set } = useWorkspace();
  const [filter, setFilter] = useState<"all" | Severity>("all");
  const [span, setSpan] = useState<SourceSpan | null>(null);
  const [search, setSearch] = useState("");
  const dirty = draft !== (project?.raw_brief ?? "");
  const diagnostics = report?.diagnostics ?? [];
  const chosen = diagnostics.find((d) => d.id === selectedDiagnostic);
  const filtered = diagnostics.filter(
    (d) =>
      (filter === "all" || d.severity === filter) &&
      (!search ||
        [d.title, d.message, d.code].some((v) =>
          v.toLowerCase().includes(search.toLowerCase()),
        )),
  );
  useEffect(() => {
    setSpan(null);
    setFilter("all");
    setSearch("");
  }, [project?.id, project?.revision]);
  const select = (d: CompileDiagnostic) => {
    set({ selectedDiagnostic: d.id });
    setSpan(d.evidence[0] ?? null);
  };
  return (
    <>
      <div className="overview">
        <Readiness
          score={report?.readiness_score ?? null}
          ready={report?.ready ?? false}
        />
        {[
          ["Errors", report?.summary.errors, "error"],
          ["Warnings", report?.summary.warnings, "warning"],
          ["Confirmed", report?.summary.confirmed_requirements, "success"],
          ["Missing decisions", report?.summary.missing_decisions, "lavender"],
        ].map(([label, value, tone]) => (
          <div className="metric" key={label}>
            <span className={"metric-icon " + tone}>
              {tone === "error" ? (
                <CircleAlert size={17} />
              ) : tone === "warning" ? (
                <TriangleAlert size={17} />
              ) : tone === "success" ? (
                <CheckCircle2 size={17} />
              ) : (
                <CircleHelp size={17} />
              )}
            </span>
            <div>
              <small>{label}</small>
              <strong>{value ?? "–"}</strong>
            </div>
          </div>
        ))}
      </div>
      {dirty && project && (
        <div className="callout warning compact">
          <Info size={16} /> The source has changed. Results below refer to
          revision {project.revision}. Compile again before resolving or
          exporting.
        </div>
      )}
      <div className="compile-grid">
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
          <div className="panel-head">
            <div className="panel-title">
              <Activity size={18} /> Diagnostics{" "}
              <Badge>{diagnostics.length}</Badge>
            </div>
            <button
              className="icon-button"
              aria-label="Search diagnostics"
              onClick={() =>
                document.getElementById("diagnostic-search")?.focus()
              }
            >
              <Search size={17} />
            </button>
          </div>
          <div className="diagnostic-toolbar">
            <div className="filter-tabs">
              {(["all", "error", "warning", "info"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={filter === f ? "active" : ""}
                >
                  {f === "all" ? "All" : pretty(f)}{" "}
                  <small>
                    {f === "all"
                      ? diagnostics.length
                      : diagnostics.filter((d) => d.severity === f).length}
                  </small>
                </button>
              ))}
            </div>
            <div className="search-field">
              <Search size={15} />
              <input
                id="diagnostic-search"
                aria-label="Search diagnostics"
                placeholder="Search diagnostics"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="diagnostic-list">
            {!report ? (
              <Empty
                icon={<Terminal size={26} />}
                heading="Start with your brief"
              >
                Run Compile to surface contradictory requirements, vague
                language, and missing decisions.
              </Empty>
            ) : filtered.length ? (
              filtered.map((d) => (
                <DiagnosticCard
                  key={d.id}
                  d={d}
                  active={d.id === selectedDiagnostic}
                  onClick={() => select(d)}
                />
              ))
            ) : (
              <Empty
                icon={<CheckCircle2 size={25} />}
                heading={
                  diagnostics.length
                    ? "No matching diagnostics"
                    : "No detected issues"
                }
              >
                {diagnostics.length
                  ? "Try another search or filter."
                  : "The compiler found no issues in this revision."}
              </Empty>
            )}
          </div>
          {chosen && report && (
            <div className="diag-detail">
              <div className="row-between">
                <span className="eyebrow">SUGGESTED NEXT STEP</span>
                <Badge tone={chosen.severity}>{chosen.code}</Badge>
              </div>
              <p>{chosen.fix.instruction}</p>
              {chosen.evidence.length > 0 && (
                <div className="evidence-pills">
                  {chosen.evidence.map((e, i) => (
                    <button key={i} disabled={dirty} onClick={() => setSpan(e)}>
                      <FileText size={12} /> Line {e.start_line}
                      {e.end_line !== e.start_line ? "–" + e.end_line : ""}
                    </button>
                  ))}
                </div>
              )}
              <button
                className="text-button"
                disabled={
                  dirty ||
                  !useWorkspace
                    .getState()
                    .queue?.items.some((q) => q.diagnostic_id === chosen.id)
                }
                onClick={() => {
                  const q = useWorkspace
                    .getState()
                    .queue?.items.find((q) => q.diagnostic_id === chosen.id);
                  if (q) {
                    set({ selectedQuestion: q.question_id });
                    onMode("resolve");
                  }
                }}
              >
                Open in Resolve <ArrowRight size={14} />
              </button>
            </div>
          )}
        </section>
      </div>
      <section className="panel requirements">
        <div className="panel-head">
          <div className="panel-title">
            <Layers3 size={17} /> Detected requirements{" "}
            <Badge>{report?.requirements.length ?? 0}</Badge>
          </div>
          <button
            className="ghost small"
            disabled={!report || dirty}
            onClick={() => onMode("graph")}
          >
            View dependency graph <ArrowUpRight size={15} />
          </button>
        </div>
        {report?.requirements.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Requirement</th>
                  <th>Type</th>
                  <th>Source</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {report.requirements.map(({ requirement: r, evidence }) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.title}</strong>
                      <small>{r.description}</small>
                    </td>
                    <td>{pretty(r.kind)}</td>
                    <td>
                      {evidence[0] ? (
                        <button
                          className="link"
                          disabled={dirty}
                          onClick={() => {
                            setSpan(evidence[0]);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                        >
                          Ln {evidence[0].start_line}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="panel-placeholder">
            Requirements will appear here after compilation.
          </div>
        )}
      </section>
    </>
  );
}
function GraphView({ onCompile }: { onCompile: () => void }) {
  const { graph, project } = useWorkspace();
  const [selection, setSelection] = useState<GraphNode | null>(null),
    [impact, setImpact] = useState<Impact | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [issues, setIssues] = useState(true);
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
  const visible = graph.nodes.filter((n) => issues || n.type === "requirement");
  const idSet = new Set(visible.map((n) => n.id));
  const buckets = new Map<number, number>();
  const maxLayer = Math.max(0, ...graph.nodes.map((n) => n.layer ?? 0));
  const issueColumn =
    maxLayer +
    (graph.nodes.some((n) => n.type === "requirement" && n.layer === null)
      ? 2
      : 1);
  const nodes: Node[] = visible.map((n) => {
    const col = n.type === "issue" ? issueColumn : (n.layer ?? maxLayer + 1);
    const row = buckets.get(col) ?? 0;
    buckets.set(col, row + 1);
    const tone =
      n.type === "issue"
        ? n.status === "open"
          ? "error"
          : "success"
        : n.status === "confirmed"
          ? "success"
          : n.status === "blocked"
            ? "error"
            : "warning";
    return {
      id: n.id,
      position: { x: col * 246, y: row * 102 },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      data: {
        label: (
          <div className="graph-node-content">
            <div>
              <span className={"dot " + tone} />
              <small>{n.type === "issue" ? "ISSUE" : "REQUIREMENT"}</small>
            </div>
            <strong>{n.label}</strong>
            <span>{pretty(n.dependency_status ?? n.status)}</span>
          </div>
        ),
      },
      className: "graph-node " + tone,
      selected: selection?.id === n.id,
      draggable: true,
    };
  });
  const edges: Edge[] = graph.edges
    .filter((e) => idSet.has(e.source) && idSet.has(e.target))
    .map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: e.type === "issue" ? "#dd7784" : "#9e89dc",
      },
      style: {
        stroke: e.type === "issue" ? "#dd7784" : "#9e89dc",
        strokeWidth: 1.5,
        strokeDasharray: e.confidence === "inferred" ? "5 4" : undefined,
      },
      animated: e.type === "dependency" && selection?.id === e.source,
    }));
  const names = (ids: string[]) =>
    ids.length
      ? ids
          .map((id) => graph.nodes.find((n) => n.id === id)?.label ?? id)
          .join(", ")
      : "None";
  return (
    <>
      <div className="graph-metrics">
        {[
          ["Requirements", graph.metrics.requirement_count],
          [
            "Dependencies",
            graph.metrics.explicit_dependency_count +
              graph.metrics.inferred_dependency_count,
          ],
          ["Blocked upstream", graph.metrics.upstream_blocked_count],
          ["Cycles", graph.metrics.cycle_count],
        ].map(([k, v]) => (
          <div className="metric" key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="graph-grid">
        <section className="panel graph-panel">
          <div className="panel-head">
            <div className="panel-title">
              <Workflow size={17} /> Dependency map
            </div>
            <label className="inline-check">
              <input
                type="checkbox"
                checked={issues}
                onChange={(e) => setIssues(e.target.checked)}
              />{" "}
              Show issues
            </label>
          </div>
          <div className="graph-canvas">
            <ReactFlow
              key={graph.project_id + ":" + graph.revision + ":" + issues}
              defaultNodes={nodes}
              defaultEdges={edges}
              onNodeClick={(_, node) =>
                setSelection(graph.nodes.find((n) => n.id === node.id) ?? null)
              }
              onPaneClick={() => setSelection(null)}
              fitView
              minZoom={0.1}
              maxZoom={2}
              nodesConnectable={false}
              elementsSelectable
            >
              <Background color="#30313e" gap={19} />
              <Controls showInteractive={false} />
              <MiniMap
                pannable
                zoomable
                nodeColor={(n) =>
                  n.className?.includes("error") ? "#e07883" : "#a994f6"
                }
                maskColor="#15151b99"
              />
            </ReactFlow>
          </div>
          <div className="legend">
            <span>
              <i className="line-solid" /> Explicit dependency
            </span>
            <span>
              <i className="line-dashed" /> Inferred dependency
            </span>
            <span>
              <i className="line-issue" /> Issue link
            </span>
            <span className="muted">Select a node to inspect impact</span>
          </div>
        </section>
        <section className="panel graph-inspector">
          <div className="panel-head">
            <div className="panel-title">
              <SlidersHorizontal size={17} /> Impact inspector
            </div>
          </div>
          {selection ? (
            <div className="inspector-body">
              <Badge tone="lavender">{pretty(selection.type)}</Badge>
              <h3>{selection.label}</h3>
              <p>{selection.description}</p>
              <Badge
                tone={
                  selection.status === "confirmed"
                    ? "success"
                    : selection.status === "blocked" ||
                        selection.status === "open"
                      ? "error"
                      : "warning"
                }
              >
                {pretty(selection.status)}
              </Badge>
              {loading && <p>Calculating impact…</p>}
              {error && <div className="callout error">{error}</div>}
              {impact && (
                <>
                  <div className="impact-count">
                    <div>
                      <strong>{impact.prerequisite_ids.length}</strong>
                      <small>Prerequisites</small>
                    </div>
                    <div>
                      <strong>{impact.impacted_requirement_ids.length}</strong>
                      <small>Downstream</small>
                    </div>
                  </div>
                  <h4>Prerequisites</h4>
                  <p>{names(impact.prerequisite_ids)}</p>
                  <h4>Affected requirements</h4>
                  <p>{names(impact.impacted_requirement_ids)}</p>
                  <h4>Blocked by</h4>
                  <p>{names(impact.blocked_by)}</p>
                  {impact.inferred_only_impacted_ids.length > 0 && (
                    <div className="callout warning compact">
                      Some impact is inferred, not confirmed.
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <Empty
              icon={<GitBranch size={27} />}
              heading="Inspect a requirement"
            >
              Click any node to see its status, upstream prerequisites, and
              downstream impact.
            </Empty>
          )}
        </section>
      </div>
    </>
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
      <div className="resolve-summary">
        <Readiness score={queue.readiness_score} ready={queue.ready} />
        <div className="metric">
          <small>Blockers</small>
          <strong className="error-text">{queue.blocker_count}</strong>
        </div>
        <div className="metric">
          <small>Clarifications</small>
          <strong className="warning-text">{queue.clarification_count}</strong>
        </div>
        <div className="metric">
          <small>Validated fixes</small>
          <strong className="success-text">{queue.validated_fix_count}</strong>
        </div>
      </div>
      <div className="resolve-grid">
        <section className="panel queue-panel">
          <div className="panel-head">
            <div className="panel-title">
              <CircleHelp size={17} /> Resolution queue{" "}
              <Badge>{queue.open_count}</Badge>
            </div>
          </div>
          <div className="queue-list">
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
                  <span className={"severity-icon " + q.severity}>
                    <IconFor severity={q.severity} />
                  </span>
                  <div>
                    <small>
                      {String(i + 1).padStart(2, "0")} · {pretty(q.priority)}
                    </small>
                    <strong>{q.title}</strong>
                    <span>{q.code}</span>
                  </div>
                  <ChevronRight size={15} />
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
          <div className="panel-head">
            <div className="panel-title">
              <CircleHelp size={17} /> Clarification details
            </div>
            {selected && (
              <Badge tone={selected.severity}>
                {pretty(selected.priority)}
              </Badge>
            )}
          </div>
          {selected ? (
            <div className="resolve-form">
              <div className="question">
                <span className="eyebrow">{selected.code}</span>
                <h2>{selected.question}</h2>
                <p>{selected.rationale}</p>
                <div className="source-quote">
                  <span className="eyebrow">SOURCE EVIDENCE</span>
                  {selected.evidence.length ? (
                    selected.evidence.map((e, i) => (
                      <p key={i}>
                        <small>Ln {e.start_line}</small>
                        {e.text}
                      </p>
                    ))
                  ) : (
                    <p>No specific source span. Add a clear requirement.</p>
                  )}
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
              <div className="row-between">
                <span className="eyebrow">UPDATE THE SOURCE</span>
                <Badge>
                  {selected.affected_requirement_ids.length} affected ·{" "}
                  {selected.downstream_requirement_ids.length} downstream
                </Badge>
              </div>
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
              <label>
                {operation === "replace"
                  ? "Replacement text"
                  : "New requirement"}
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={replacement}
                  onChange={(e) => change(() => setReplacement(e.target.value))}
                  disabled={busy}
                  placeholder="Write the exact source text to save."
                />
              </label>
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
                  Preview fix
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
    [healthError, setHealthError] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [title, setTitle] = useState(""),
    [sidebar, setSidebar] = useState(false),
    [modal, setModal] = useState<"history" | "export" | null>(null),
    [revisions, setRevisions] = useState<Revision[]>([]),
    [snapshot, setSnapshot] = useState<Project | null>(null),
    [brief, setBrief] = useState<Brief | null>(null),
    [projectSearch, setProjectSearch] = useState("");
  const lock = useRef(false);
  const generation = useRef(0);
  const dirty = draft !== (project?.raw_brief ?? "");
  const check = async () => {
    setChecking(true);
    setHealthError("");
    try {
      set({ health: await api.health() });
    } catch (e) {
      set({ health: null });
      setHealthError(err(e));
    } finally {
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
    void check();
    return unbind;
  }, []);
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
    const p = await api.projects();
    if (stamp === generation.current) set({ projects: p });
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
    try {
      await list();
    } catch (e) {
      setError(err(e));
    }
  };
  const localStart = async () => {
    generation.current++;
    set({ local: true, session: null });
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
    setSidebar(false);
    setError("");
  };
  const open = async (id: string) => {
    if (busy || id === project?.id || !confirmDiscard()) return;
    await run(async () => {
      await hydrate(await api.project(id));
      set({ mode: "compile" });
      setSidebar(false);
    });
  };
  const compile = async () => {
    if (draft.trim().length < 5 || (!project && !title.trim())) return;
    const p = await run(async () => {
      const p = project
        ? await api.compile(project.id, draft, project.revision)
        : await api.create(title.trim(), draft);
      await hydrate(p);
      return p;
    });
    if (p) setToast("Compiled and saved revision " + p.revision);
  };
  const switchMode = (m: Mode) => {
    if (m !== "compile" && dirty && project) {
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
        if (!busy) void compile();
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
  if (!session && !local)
    return (
      <AuthScreen
        healthError={healthError}
        loading={checking}
        onRetry={check}
        onDev={localStart}
        onAuth={auth}
      />
    );
  const userName = session?.user.display_name || "Local workspace";
  return (
    <div className="workspace">
      <aside className={"sidebar " + (sidebar ? "open" : "")}>
        <Logo />
        <button className="new-project" onClick={newProject} disabled={busy}>
          <Plus size={18} /> New project <span>+</span>
        </button>
        <div className="sidebar-group">
          <span className="eyebrow">WORKSPACE</span>
          {modes.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={"nav-item " + (mode === id ? "active" : "")}
              onClick={() => switchMode(id)}
            >
              <Icon size={18} />
              {label}
              {id === "resolve" && queue?.open_count ? (
                <span className="nav-count">{queue.open_count}</span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="sidebar-group projects">
          <div className="row-between">
            <span className="eyebrow">YOUR PROJECTS</span>
            <button
              className="icon-button"
              aria-label="Refresh projects"
              disabled={busy}
              onClick={() => void run(list)}
            >
              <RefreshCw size={14} />
            </button>
          </div>
          <div className="search-field">
            <Search size={15} />
            <input
              aria-label="Search projects"
              value={projectSearch}
              onChange={(e) => setProjectSearch(e.target.value)}
              placeholder="Search projects…"
            />
          </div>
          <div className="project-list">
            {projects
              .filter((p) =>
                p.title.toLowerCase().includes(projectSearch.toLowerCase()),
              )
              .map((p) => (
                <button
                  key={p.id}
                  className={
                    "project-item " + (p.id === project?.id ? "active" : "")
                  }
                  disabled={busy}
                  onClick={() => open(p.id)}
                >
                  <FileText size={16} />
                  <span>
                    {p.title}
                    <small>Revision {p.revision}</small>
                  </span>
                  <span
                    className={"dot " + (p.ready ? "success" : "warning")}
                  />
                </button>
              ))}
            {!projects.length && (
              <p className="sidebar-empty">
                No projects yet. Create one to get started.
              </p>
            )}
          </div>
        </div>
        <div className="sidebar-bottom">
          <div className="engine-status">
            <span className="dot success" />
            <div>
              <b>
                {health?.engine_configured === "llm"
                  ? "Hybrid analysis"
                  : "Python rule engine"}
              </b>
              <small>
                {health?.status === "ok"
                  ? "Backend connected"
                  : "Backend status unknown"}
              </small>
            </div>
          </div>
          <div className="account">
            <div className="avatar">{userName.slice(0, 2).toUpperCase()}</div>
            <div>
              <strong>{userName}</strong>
              <small>{session?.user.email ?? "Development mode"}</small>
            </div>
            <button
              className="icon-button"
              aria-label="Sign out"
              onClick={logout}
              disabled={busy}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      {sidebar && (
        <div className="sidebar-overlay" onClick={() => setSidebar(false)} />
      )}
      <main className="main">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-menu"
              aria-label="Toggle sidebar"
              onClick={() => setSidebar(!sidebar)}
            >
              <Menu size={20} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{project?.title || "Untitled project"}</strong>
          </div>
          <div className="top-actions">
            <Badge tone={local ? "warning" : "success"}>
              <span className={"dot " + (local ? "warning" : "success")} />
              {local ? "Local demo" : "Authenticated"}
            </Badge>
            <button
              className="icon-button"
              aria-label="Revision history"
              title="Revision history"
              disabled={!project || busy}
              onClick={openHistory}
            >
              <History size={18} />
            </button>
            <DownloadButton
              disabled={!project || dirty || busy}
              onClick={exportBrief}
            />
          </div>
        </header>
        <div className="content">
          <div className="workspace-heading">
            <div>
              <div className="heading-kicker">
                <span className="dot lavender" /> PROJECT WORKSPACE{" "}
                <span className="heading-divider" />{" "}
                {project ? "REVISION " + project.revision : "DRAFT"}
              </div>
              <h1>{project?.title || "New project"}</h1>
              <p>
                {mode === "compile"
                  ? "Turn a raw request into actionable, source-linked requirements."
                  : mode === "graph"
                    ? "Explore requirement dependencies and downstream impact."
                    : "Clarify decisions and validate source changes before saving."}
              </p>
            </div>
            <div className="heading-right">
              <span className="eyebrow">ANALYSIS ENGINE</span>
              <Badge tone="lavender">
                <Terminal size={13} />
                {report?.engine === "llm" ? "AI enhanced" : "Python rules"}
              </Badge>
            </div>
          </div>
          <nav className="mode-tabs" aria-label="Workspace modes">
            {modes.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={mode === id ? "active" : ""}
                onClick={() => switchMode(id)}
              >
                <Icon size={18} />
                {label}
                {id === "resolve" && queue?.open_count ? (
                  <Badge tone="lavender">{queue.open_count}</Badge>
                ) : null}
              </button>
            ))}
            <span className="mode-spacer" />
            {project && (
              <span className="saved-status">
                <CheckCircle2 size={14} />
                {dirty ? "Uncompiled changes" : "Revision saved"}
              </span>
            )}
          </nav>
          {error && (
            <div className="callout error" role="alert">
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
              <div className="callout warning">
                <Info size={16} />
                {report.notice}
              </div>
            )}
          {mode === "compile" ? (
            <CompileView
              busy={busy}
              onCompile={compile}
              title={title}
              setTitle={setTitle}
              onMode={switchMode}
            />
          ) : mode === "graph" ? (
            <GraphView onCompile={() => switchMode("compile")} />
          ) : (
            <ResolveView
              busy={busy}
              run={run}
              onInstalled={hydrate}
              onCompile={() => switchMode("compile")}
            />
          )}
          <footer className="workspace-footer">
            <span>
              <Braces size={14} /> BriefReady
            </span>
            <span>
              v0.4 · {project ? dateLabel(project.updated_at) : "New workspace"}
            </span>
          </footer>
        </div>
      </main>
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
