import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  CircleHelp,
  Code2,
  FolderX,
  History,
  Loader2,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { dateLabel } from "./constants";
import type { Mode, ProjectSummary } from "./types";

type StatusFilter = "all" | "blocked" | "unclear" | "clear";

function statusFor(p: ProjectSummary): Exclude<StatusFilter, "all"> {
  if (p.ready) return "clear";
  if (p.readiness_score < 70) return "blocked";
  return "unclear";
}

function statusLabel(status: Exclude<StatusFilter, "all">) {
  if (status === "clear") return "Clear";
  if (status === "blocked") return "Blocked";
  return "Unclear";
}

function statusTone(status: Exclude<StatusFilter, "all">) {
  if (status === "clear") return "success";
  if (status === "blocked") return "error";
  return "warning";
}

export function ProjectsView({
  projects,
  loading = false,
  busy,
  onOpen,
  onCreate,
  onStartDraft,
  onRename,
  onDelete,
  onHistory,
  onExport,
  onBackToLanding,
}: {
  projects: ProjectSummary[];
  loading?: boolean;
  busy: boolean;
  onOpen: (id: string, targetMode?: Mode) => void;
  onCreate: (title: string, rawBrief: string) => Promise<void>;
  onStartDraft: (title: string, rawBrief: string) => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onHistory: (id: string) => Promise<void>;
  onExport: (id: string) => Promise<void>;
  onBackToLanding: () => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [slug, setSlug] = useState("");
  const [scope, setScope] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<ProjectSummary | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [pendingAction, setPendingAction] = useState<"create" | "rename" | "delete" | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const onPointer = (e: MouseEvent) => {
      if (
        menuRef.current &&
        e.target instanceof globalThis.Node &&
        !menuRef.current.contains(e.target)
      ) {
        setOpenMenuId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuId(null);
    };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenuId]);

  const counts = useMemo(() => {
    const c = { all: projects.length, blocked: 0, unclear: 0, clear: 0 };
    for (const p of projects) {
      c[statusFor(p)] += 1;
    }
    return c;
  }, [projects]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const st = statusFor(p);
      const matchesFilter = filter === "all" || st === filter;
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        st.includes(q) ||
        ("rev " + String(p.revision).padStart(2, "0")).includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [projects, filter, search]);

  const closeModal = () => {
    setModalOpen(false);
    setSlug("");
    setScope("");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = slug.trim() || "untitled-spec";
    const cleanBrief = scope.trim();
    if (cleanBrief.length >= 5) {
      setPendingAction("create");
      try {
        await onCreate(cleanTitle, cleanBrief);
        closeModal();
      } finally {
        setPendingAction(null);
      }
    } else {
      closeModal();
      onStartDraft(cleanTitle, cleanBrief);
    }
  };

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const nextTitle = renameValue.trim();
    if (!nextTitle) return;
    setPendingAction("rename");
    try {
      await onRename(renameTarget.id, nextTitle);
      setRenameTarget(null);
      setRenameValue("");
    } finally {
      setPendingAction(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setPendingAction("delete");
    try {
      await onDelete(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <div className="projects-page">
      <div className="projects-container">
        <section className="projects-header" aria-label="Projects header">
          <div className="projects-back-row">
            <button
              type="button"
              className="projects-back-btn"
              onClick={onBackToLanding}
            >
              <ArrowLeft size={14} />
              <span>Back</span>
            </button>
          </div>
          <div className="projects-title-row">
            <div>
              <h1>Projects</h1>
              <p>
                {projects.length} requirement{" "}
                {projects.length === 1 ? "brief" : "briefs"} in your workspace.
              </p>
            </div>
            <div className="projects-header-actions">
              <div className="projects-search">
                <Search size={15} aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search projects"
                  placeholder="Search projects..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="primary projects-new-btn"
                disabled={busy}
                onClick={() => setModalOpen(true)}
              >
                <Plus size={15} />
                New project
              </button>
            </div>
          </div>

          <div className="projects-filter-row">
            <div
              role="group"
              aria-label="Filter projects by status"
              className="projects-filter-pills"
            >
              {(
                [
                  { id: "all", label: "All", count: counts.all },
                  { id: "blocked", label: "Blocked", count: counts.blocked, dot: "error" },
                  { id: "unclear", label: "Unclear", count: counts.unclear, dot: "warning" },
                  { id: "clear", label: "Clear", count: counts.clear, dot: "success" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={filter === item.id}
                  className={
                    "projects-filter-pill" +
                    (filter === item.id ? " active" : "")
                  }
                  onClick={() => setFilter(item.id)}
                >
                  {"dot" in item && (
                    <span className={"dot " + item.dot} aria-hidden="true" />
                  )}
                  <span>{item.label}</span>
                  <span className="pill-count">{item.count}</span>
                </button>
              ))}
            </div>
            <span className="projects-visible-count">
              {visible.length} {visible.length === 1 ? "project" : "projects"}
            </span>
          </div>
        </section>

        <section aria-label="Project list">
          {loading && projects.length === 0 ? (
            <div
              className="projects-card-list"
              aria-busy="true"
              aria-label="Loading projects"
            >
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="projects-row projects-row-skeleton">
                  <div className="projects-row-main">
                    <div className="projects-row-title">
                      <span
                        className="skeleton skeleton-line lg"
                        style={{ width: idx % 2 === 0 ? 150 : 190 }}
                      />
                      <span
                        className="skeleton skeleton-line sm"
                        style={{ width: 48 }}
                      />
                    </div>
                    <span
                      className="skeleton skeleton-line sm"
                      style={{ width: 120 }}
                    />
                  </div>
                  <div className="projects-row-actions">
                    <span
                      className="skeleton skeleton-line sm"
                      style={{ width: 32 }}
                    />
                    <span
                      className="skeleton skeleton-pill"
                      style={{ width: 78 }}
                    />
                    <span
                      className="skeleton skeleton-pill"
                      style={{ width: 74 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : visible.length > 0 ? (
            <div className="projects-card-list">
              {visible.map((p) => {
                const st = statusFor(p);
                const tone = statusTone(st);
                const isMenuOpen = openMenuId === p.id;
                return (
                  <div key={p.id} className="projects-row">
                    <div className="projects-row-main">
                      <div className="projects-row-title">
                        <h2>{p.title}</h2>
                        <span className="projects-rev">
                          Rev {String(p.revision).padStart(2, "0")}
                        </span>
                      </div>
                      <p>Updated {dateLabel(p.updated_at)}</p>
                    </div>
                    <div className="projects-row-actions">
                      <span className="projects-score">
                        {p.readiness_score}%
                      </span>
                      <span
                        role="status"
                        className={"projects-status-badge " + tone}
                      >
                        <span className={"dot " + tone} aria-hidden="true" />
                        {statusLabel(st)}
                      </span>
                      <button
                        type="button"
                        className="projects-open-btn"
                        disabled={busy}
                        onClick={() => onOpen(p.id, "compile")}
                      >
                        Open <ArrowRight size={13} />
                      </button>
                      <div
                        className="project-more-wrap"
                        ref={isMenuOpen ? menuRef : undefined}
                      >
                        <button
                          type="button"
                          className="icon-button project-more-btn"
                          aria-label={`More options for ${p.title}`}
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          disabled={busy}
                          onClick={() =>
                            setOpenMenuId(isMenuOpen ? null : p.id)
                          }
                        >
                          <MoreVertical size={15} />
                        </button>
                        {isMenuOpen && (
                          <div
                            className="project-more-menu"
                            role="menu"
                            aria-label={`${p.title} options`}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              className="account-dropdown-item"
                              onClick={() => {
                                setOpenMenuId(null);
                                setRenameTarget(p);
                                setRenameValue(p.title);
                              }}
                            >
                              <Pencil size={14} />
                              <span>Edit / Rename</span>
                            </button>
                            <div className="account-dropdown-divider" />
                            <button
                              type="button"
                              role="menuitem"
                              className="account-dropdown-item"
                              onClick={() => {
                                setOpenMenuId(null);
                                onOpen(p.id, "compile");
                              }}
                            >
                              <Code2 size={14} />
                              <span>Open in Compile</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="account-dropdown-item"
                              onClick={() => {
                                setOpenMenuId(null);
                                onOpen(p.id, "graph");
                              }}
                            >
                              <Workflow size={14} />
                              <span>Open in Graph</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="account-dropdown-item"
                              onClick={() => {
                                setOpenMenuId(null);
                                onOpen(p.id, "resolve");
                              }}
                            >
                              <CircleHelp size={14} />
                              <span>Open in Resolve</span>
                            </button>
                            <div className="account-dropdown-divider" />
                            <button
                              type="button"
                              role="menuitem"
                              className="account-dropdown-item"
                              onClick={() => {
                                setOpenMenuId(null);
                                void onHistory(p.id);
                              }}
                            >
                              <History size={14} />
                              <span>Revision history</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="account-dropdown-item"
                              onClick={() => {
                                setOpenMenuId(null);
                                void onExport(p.id);
                              }}
                            >
                              <ArrowDownToLine size={14} />
                              <span>Export brief</span>
                            </button>
                            <div className="account-dropdown-divider" />
                            <button
                              type="button"
                              role="menuitem"
                              className="account-dropdown-item danger"
                              onClick={() => {
                                setOpenMenuId(null);
                                setDeleteTarget(p);
                              }}
                            >
                              <Trash2 size={14} />
                              <span>Delete project</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="projects-empty-state">
              <FolderX size={28} aria-hidden="true" />
              <div>
                <h3>
                  {projects.length === 0
                    ? "No projects yet"
                    : "No matching projects"}
                </h3>
                <p>
                  {projects.length === 0
                    ? "Create a new requirement brief to start compiling."
                    : "Clear your filter or create a new requirement brief."}
                </p>
              </div>
              {projects.length === 0 ? (
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => setModalOpen(true)}
                >
                  <Plus size={15} /> New project
                </button>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setSearch("");
                    setFilter("all");
                  }}
                >
                  Reset filters
                </button>
              )}
            </div>
          )}
        </section>
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-project-modal-title"
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="modal new-project-modal">
            <div className="modal-head">
              <h2 id="new-project-modal-title">New project</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Close dialog"
                onClick={closeModal}
              >
                <X size={16} />
              </button>
            </div>
            <form className="new-project-form" onSubmit={handleSubmit}>
              <label htmlFor="new-project-slug">
                Project slug
                <input
                  id="new-project-slug"
                  type="text"
                  required
                  autoFocus
                  maxLength={120}
                  placeholder="e.g. search-indexing"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                />
              </label>
              <label htmlFor="new-project-desc">
                Initial brief or scope summary
                <textarea
                  id="new-project-desc"
                  rows={4}
                  maxLength={10000}
                  placeholder="e.g. Full-text index pipeline and p95 latency gate. (Leave blank to write in Compile Mode)"
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                />
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={closeModal}
                >
                  Cancel
                </button>
                <button type="submit" className="primary" disabled={busy}>
                  {pendingAction === "create" ? (
                    <>
                      <Loader2 size={14} className="spin" /> Creating…
                    </>
                  ) : scope.trim().length >= 5 ? (
                    "Create & compile"
                  ) : (
                    "Open editor"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {renameTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-project-modal-title"
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRenameTarget(null);
          }}
        >
          <div className="modal new-project-modal">
            <div className="modal-head">
              <h2 id="rename-project-modal-title">Rename project</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Close dialog"
                onClick={() => setRenameTarget(null)}
              >
                <X size={16} />
              </button>
            </div>
            <form className="new-project-form" onSubmit={handleRenameSubmit}>
              <label htmlFor="rename-project-input">
                Project title
                <input
                  id="rename-project-input"
                  type="text"
                  required
                  autoFocus
                  maxLength={120}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                />
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setRenameTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="primary"
                  disabled={busy || !renameValue.trim()}
                >
                  {pendingAction === "rename" ? (
                    <>
                      <Loader2 size={14} className="spin" /> Saving…
                    </>
                  ) : (
                    "Save name"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-project-modal-title"
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteTarget(null);
          }}
        >
          <div className="modal new-project-modal">
            <div className="modal-head">
              <h2 id="delete-project-modal-title">Delete project</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Close dialog"
                onClick={() => setDeleteTarget(null)}
              >
                <X size={16} />
              </button>
            </div>
            <p className="delete-modal-copy">
              Are you sure you want to delete{" "}
              <strong>{deleteTarget.title}</strong>? This permanently removes
              all {deleteTarget.revision}{" "}
              {deleteTarget.revision === 1 ? "revision" : "revisions"} and cannot
              be undone.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="danger-btn"
                disabled={busy}
                onClick={handleConfirmDelete}
              >
                {pendingAction === "delete" ? (
                  <>
                    <Loader2 size={14} className="spin" /> Deleting…
                  </>
                ) : (
                  "Delete project"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
