"""Supabase PostgreSQL auth storage. No password hashes exposed to the client."""
from __future__ import annotations
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator, Protocol
from uuid import UUID
import psycopg
from psycopg.rows import dict_row
from psycopg.errors import UniqueViolation

from .auth_models import AuthUser, Session, UserPublic
from .config import Settings


class DuplicateEmail(Exception):
    pass


class AuthStoreUnavailable(Exception):
    pass


def connection_failure_reason(exc: Exception) -> str:
    message=str(exc).lower()
    if 'certificate' in message or 'sslrootcert' in message or 'ssl' in message or 'tls' in message:
        return 'TLS certificate verification failed'
    if 'password authentication failed' in message or 'authentication failed' in message:
        return 'database login failed'
    if 'could not translate host name' in message or 'name or service not known' in message:
        return 'database hostname could not be resolved'
    if 'timeout' in message or 'timed out' in message:
        return 'database connection timed out'
    if 'relation' in message and 'does not exist' in message:
        return 'database tables are missing'
    if 'permission denied' in message or 'insufficient privilege' in message:
        return 'database permissions are missing'
    return 'database connection failed'


class AuthRepository(Protocol):
    async def create_account(self,user:AuthUser,session:Session)->None: ...
    async def find_user(self,email:str)->AuthUser|None: ...
    async def create_session(self,session:Session)->None: ...
    async def active_user_for_session(self,session_id:UUID,user_id:UUID)->UserPublic|None: ...
    async def rotate_refresh(self,old_hash:str,new_hash:str)->tuple[UserPublic,UUID]|None: ...
    async def revoke_session(self,session_id:UUID,user_id:UUID)->None: ...


class SupabaseAuthRepository:
    def __init__(self,settings:Settings):
        if not settings.auth_db_configured:
            raise AuthStoreUnavailable('Supabase authentication database is not configured.')
        self._url=settings.supabase_db_url.get_secret_value()
        configured_cert=Path(settings.supabase_ssl_root_cert)
        bundled_cert=Path(__file__).resolve().parent.parent/'supabase/certs/prod-ca-2021.crt'
        # Local certificate paths are not available in a Vercel deployment.
        # Fall back to the same public Supabase CA, bundled with the backend.
        self._root_cert=str(configured_cert if configured_cert.is_file() else bundled_cert)

    @asynccontextmanager
    async def connection(self):
        # Force encrypted, hostname-verified TLS, and disable prepared statement
        # caching so the same SQL also works with a transaction pooler.
        try:
            connection=await psycopg.AsyncConnection.connect(self._url,sslmode='verify-full',sslrootcert=self._root_cert,
                connect_timeout=5,prepare_threshold=None,row_factory=dict_row)
            async with connection:
                yield connection
        except UniqueViolation:
            raise
        except (psycopg.Error,OSError) as exc:
            raise AuthStoreUnavailable(f'Authentication database is unavailable: {connection_failure_reason(exc)}.') from None

    @staticmethod
    async def _insert_session(conn, session:Session):
        await conn.execute('''INSERT INTO briefready_private.sessions
            (id,user_id,refresh_hash,created_at,expires_at) VALUES (%s,%s,%s,%s,%s)''',
            (session.id,session.user_id,session.refresh_hash.get_secret_value(),session.created_at,session.expires_at))

    async def create_account(self,user:AuthUser,session:Session)->None:
        try:
            async with self.connection() as conn:
                # Both inserts commit or roll back together.
                await conn.execute('''INSERT INTO briefready_private.users
                    (id,email,display_name,password_hash,is_active,created_at) VALUES (%s,%s,%s,%s,%s,%s)''',
                    (user.id,user.email,user.display_name,user.password_hash.get_secret_value(),user.is_active,user.created_at))
                await self._insert_session(conn,session)
        except UniqueViolation as exc:
            if exc.diag.constraint_name=='briefready_users_email_unique':
                raise DuplicateEmail from None
            raise AuthStoreUnavailable('Authentication database is unavailable.') from None

    async def find_user(self,email:str)->AuthUser|None:
        async with self.connection() as conn:
            cursor=await conn.execute('''SELECT id,email,display_name,password_hash,is_active,created_at
                FROM briefready_private.users WHERE email=%s''',(email,))
            row=await cursor.fetchone()
        return AuthUser.model_validate(row) if row else None

    async def create_session(self,session:Session)->None:
        try:
            async with self.connection() as conn:
                await self._insert_session(conn,session)
        except UniqueViolation:
            raise AuthStoreUnavailable('Authentication database is unavailable.') from None

    async def active_user_for_session(self,session_id:UUID,user_id:UUID)->UserPublic|None:
        async with self.connection() as conn:
            cursor=await conn.execute('''SELECT u.id,u.email,u.display_name,u.created_at
                FROM briefready_private.sessions s JOIN briefready_private.users u ON u.id=s.user_id
                WHERE s.id=%s AND u.id=%s AND u.is_active AND s.revoked_at IS NULL AND s.expires_at>now()''',(session_id,user_id))
            row=await cursor.fetchone()
        return UserPublic.model_validate(row) if row else None

    async def rotate_refresh(self,old_hash:str,new_hash:str)->tuple[UserPublic,UUID]|None:
        try:
            async with self.connection() as conn:
                # Atomic conditional update: concurrent refreshes can only rotate
                # the same token once. The session's absolute expiry is retained.
                cursor=await conn.execute('''UPDATE briefready_private.sessions s
                    SET refresh_hash=%s,last_rotated_at=now()
                    FROM briefready_private.users u
                    WHERE s.refresh_hash=%s AND s.revoked_at IS NULL AND s.expires_at>now()
                    AND s.user_id=u.id AND u.is_active
                    RETURNING s.id AS session_id,u.id,u.email,u.display_name,u.created_at''',(new_hash,old_hash))
                row=await cursor.fetchone()
        except UniqueViolation:
            raise AuthStoreUnavailable('Authentication database is unavailable.') from None
        if not row:
            return None
        session_id=row.pop('session_id')
        return UserPublic.model_validate(row),session_id

    async def revoke_session(self,session_id:UUID,user_id:UUID)->None:
        async with self.connection() as conn:
            await conn.execute('''UPDATE briefready_private.sessions SET revoked_at=now()
                WHERE id=%s AND user_id=%s AND revoked_at IS NULL''',(session_id,user_id))
