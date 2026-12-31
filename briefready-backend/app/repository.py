"""SQLite project storage with append-only revisions and optimistic locking."""
from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import psycopg
from psycopg.rows import dict_row

from .config import Settings
from .models import Project, ProjectSummary, RevisionSummary


class ProjectNotFound(Exception):
    pass


class RevisionConflict(Exception):
    pass


class ProjectStoreUnavailable(Exception):
    pass


class Repository:
    def __init__(self, db_path: str):
        self.db_path = db_path
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as conn:
            conn.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS projects (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    revision INTEGER NOT NULL,
                    updated_at TEXT NOT NULL,
                    document TEXT NOT NULL,
                    owner_id TEXT NOT NULL DEFAULT 'legacy-dev'
                );
                CREATE TABLE IF NOT EXISTS revisions (
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    revision INTEGER NOT NULL,
                    reason TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    document TEXT NOT NULL,
                    PRIMARY KEY(project_id, revision)
                );
                CREATE INDEX IF NOT EXISTS projects_updated ON projects(updated_at DESC);
            """)
            # Existing demo databases enter a dedicated legacy namespace. They
            # are never silently attributed to the first real account.
            columns={row["name"] for row in conn.execute("PRAGMA table_info(projects)")}
            if "owner_id" not in columns:
                conn.execute("ALTER TABLE projects ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'legacy-dev'")
            conn.execute("CREATE INDEX IF NOT EXISTS projects_owner_updated ON projects(owner_id,updated_at DESC)")

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def create(self, project: Project, owner_id: str = "legacy-dev") -> Project:
        doc = project.model_dump_json()
        with self.connection() as conn:
            conn.execute("INSERT INTO projects (id,title,revision,updated_at,document,owner_id) VALUES (?, ?, ?, ?, ?, ?)",
                         (project.id, project.title, project.revision, project.updated_at.isoformat(), doc, owner_id))
            conn.execute("INSERT INTO revisions VALUES (?, ?, ?, ?, ?)",
                         (project.id, project.revision, "created", project.updated_at.isoformat(), doc))
        return project

    def get(self, project_id: str, owner_id: str = "legacy-dev") -> Project:
        with self.connection() as conn:
            row = conn.execute("SELECT document FROM projects WHERE id=? AND owner_id=?", (project_id,owner_id)).fetchone()
        if row is None:
            raise ProjectNotFound(project_id)
        return Project.model_validate_json(row["document"])

    def list(self, limit: int, offset: int, owner_id: str = "legacy-dev") -> list[ProjectSummary]:
        with self.connection() as conn:
            rows = conn.execute("SELECT document FROM projects WHERE owner_id=? ORDER BY updated_at DESC, id LIMIT ? OFFSET ?", (owner_id,limit, offset)).fetchall()
        return [ProjectSummary(id=p.id, title=p.title, revision=p.revision, updated_at=p.updated_at,
                readiness_score=p.analysis.readiness_score, ready=p.analysis.ready)
                for p in (Project.model_validate_json(r["document"]) for r in rows)]

    def save(self, project: Project, expected_revision: int, reason: str, owner_id: str = "legacy-dev") -> Project:
        if project.revision != expected_revision + 1:
            raise ValueError("Revision must increment exactly once")
        doc = project.model_dump_json()
        with self.connection() as conn:
            cursor = conn.execute("UPDATE projects SET title=?, revision=?, updated_at=?, document=? WHERE id=? AND revision=? AND owner_id=?",
                                  (project.title, project.revision, project.updated_at.isoformat(), doc, project.id, expected_revision,owner_id))
            if cursor.rowcount != 1:
                raise RevisionConflict("The project changed; refresh before submitting another edit.")
            conn.execute("INSERT INTO revisions VALUES (?, ?, ?, ?, ?)",
                         (project.id, project.revision, reason, project.updated_at.isoformat(), doc))
        return project

    def history(self, project_id: str, owner_id: str = "legacy-dev") -> list[RevisionSummary]:
        self.get(project_id,owner_id)
        with self.connection() as conn:
            rows = conn.execute("SELECT revision, reason, created_at, document FROM revisions WHERE project_id=? ORDER BY revision DESC", (project_id,)).fetchall()
        result = []
        for row in rows:
            p = Project.model_validate_json(row["document"])
            result.append(RevisionSummary(revision=p.revision, reason=row["reason"], created_at=p.updated_at,
                                          readiness_score=p.analysis.readiness_score, ready=p.analysis.ready))
        return result

    def get_revision(self, project_id: str, revision: int, owner_id: str = "legacy-dev") -> Project:
        with self.connection() as conn:
            row = conn.execute("SELECT r.document FROM revisions r JOIN projects p ON p.id=r.project_id WHERE r.project_id=? AND r.revision=? AND p.owner_id=?", (project_id, revision,owner_id)).fetchone()
        if row is None:
            raise ProjectNotFound(f"{project_id} revision {revision}")
        return Project.model_validate_json(row["document"])

    def delete(self, project_id: str, owner_id: str = "legacy-dev") -> None:
        with self.connection() as conn:
            cursor = conn.execute("DELETE FROM projects WHERE id=? AND owner_id=?", (project_id, owner_id))
            if cursor.rowcount != 1:
                raise ProjectNotFound(project_id)

    def ping(self) -> None:
        with self.connection() as conn:
            conn.execute("SELECT 1").fetchone()


class SupabaseProjectRepository:
    """Supabase PostgreSQL project storage with append-only revisions and optimistic locking."""

    def __init__(self, settings: Settings):
        if not settings.auth_db_configured or settings.supabase_db_url is None:
            raise ProjectStoreUnavailable("Supabase project database is not configured.")
        self._url = settings.supabase_db_url.get_secret_value()
        self._root_cert = settings.supabase_root_cert_path

    @contextmanager
    def connection(self) -> Iterator[psycopg.Connection]:
        try:
            conn = psycopg.connect(
                self._url,
                sslmode="verify-full",
                sslrootcert=self._root_cert,
                connect_timeout=5,
                prepare_threshold=None,
                row_factory=dict_row,
            )
            with conn:
                yield conn
        except (psycopg.Error, OSError) as exc:
            raise ProjectStoreUnavailable("Project database is unavailable.") from exc

    def create(self, project: Project, owner_id: str = "legacy-dev") -> Project:
        doc = project.model_dump_json()
        with self.connection() as conn:
            conn.execute(
                """INSERT INTO briefready_private.projects
                   (id, title, revision, updated_at, document, owner_id)
                   VALUES (%s, %s, %s, %s, %s, %s)""",
                (project.id, project.title, project.revision, project.updated_at, doc, owner_id),
            )
            conn.execute(
                """INSERT INTO briefready_private.revisions
                   (project_id, revision, reason, created_at, document)
                   VALUES (%s, %s, %s, %s, %s)""",
                (project.id, project.revision, "created", project.updated_at, doc),
            )
        return project

    def get(self, project_id: str, owner_id: str = "legacy-dev") -> Project:
        with self.connection() as conn:
            row = conn.execute(
                "SELECT document FROM briefready_private.projects WHERE id = %s AND owner_id = %s",
                (project_id, owner_id),
            ).fetchone()
        if row is None:
            raise ProjectNotFound(project_id)
        return Project.model_validate_json(row["document"])

    def list(self, limit: int, offset: int, owner_id: str = "legacy-dev") -> list[ProjectSummary]:
        with self.connection() as conn:
            rows = conn.execute(
                """SELECT document FROM briefready_private.projects
                   WHERE owner_id = %s
                   ORDER BY updated_at DESC, id
                   LIMIT %s OFFSET %s""",
                (owner_id, limit, offset),
            ).fetchall()
        return [
            ProjectSummary(
                id=p.id,
                title=p.title,
                revision=p.revision,
                updated_at=p.updated_at,
                readiness_score=p.analysis.readiness_score,
                ready=p.analysis.ready,
            )
            for p in (Project.model_validate_json(r["document"]) for r in rows)
        ]

    def save(self, project: Project, expected_revision: int, reason: str, owner_id: str = "legacy-dev") -> Project:
        if project.revision != expected_revision + 1:
            raise ValueError("Revision must increment exactly once")
        doc = project.model_dump_json()
        with self.connection() as conn:
            cursor = conn.execute(
                """UPDATE briefready_private.projects
                   SET title = %s, revision = %s, updated_at = %s, document = %s
                   WHERE id = %s AND revision = %s AND owner_id = %s""",
                (project.title, project.revision, project.updated_at, doc, project.id, expected_revision, owner_id),
            )
            if cursor.rowcount != 1:
                raise RevisionConflict("The project changed; refresh before submitting another edit.")
            conn.execute(
                """INSERT INTO briefready_private.revisions
                   (project_id, revision, reason, created_at, document)
                   VALUES (%s, %s, %s, %s, %s)""",
                (project.id, project.revision, reason, project.updated_at, doc),
            )
        return project

    def history(self, project_id: str, owner_id: str = "legacy-dev") -> list[RevisionSummary]:
        self.get(project_id, owner_id)
        with self.connection() as conn:
            rows = conn.execute(
                """SELECT revision, reason, created_at, document
                   FROM briefready_private.revisions
                   WHERE project_id = %s
                   ORDER BY revision DESC""",
                (project_id,),
            ).fetchall()
        result = []
        for row in rows:
            p = Project.model_validate_json(row["document"])
            result.append(
                RevisionSummary(
                    revision=p.revision,
                    reason=row["reason"],
                    created_at=p.updated_at,
                    readiness_score=p.analysis.readiness_score,
                    ready=p.analysis.ready,
                )
            )
        return result

    def get_revision(self, project_id: str, revision: int, owner_id: str = "legacy-dev") -> Project:
        with self.connection() as conn:
            row = conn.execute(
                """SELECT r.document
                   FROM briefready_private.revisions r
                   JOIN briefready_private.projects p ON p.id = r.project_id
                   WHERE r.project_id = %s AND r.revision = %s AND p.owner_id = %s""",
                (project_id, revision, owner_id),
            ).fetchone()
        if row is None:
            raise ProjectNotFound(f"{project_id} revision {revision}")
        return Project.model_validate_json(row["document"])

    def delete(self, project_id: str, owner_id: str = "legacy-dev") -> None:
        with self.connection() as conn:
            cursor = conn.execute(
                "DELETE FROM briefready_private.projects WHERE id = %s AND owner_id = %s",
                (project_id, owner_id),
            )
            if cursor.rowcount != 1:
                raise ProjectNotFound(project_id)

    def ping(self) -> None:
        with self.connection() as conn:
            conn.execute("SELECT 1 FROM briefready_private.projects LIMIT 1").fetchone()
