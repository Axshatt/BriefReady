"""Custom authentication: bcrypt passwords, signed JWTs, rotating opaque refresh tokens."""
from __future__ import annotations
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import secrets
from uuid import UUID, uuid4

import bcrypt
import jwt
from starlette.concurrency import run_in_threadpool

from .auth_models import AuthUser, AuthTokens, AuthenticatedSession, Session, SignupInput, LoginInput, UserPublic
from .auth_repository import AuthRepository, AuthStoreUnavailable
from .config import Settings


class InvalidCredentials(Exception):
    pass


class InvalidToken(Exception):
    pass


def hash_refresh(token:str)->str:
    # Refresh tokens come from a 384-bit CSPRNG, unlike human passwords.
    return sha256(token.encode('utf-8')).hexdigest()


class AuthService:
    def __init__(self, settings: Settings, repository:AuthRepository):
        if not settings.jwt_configured:
            raise AuthStoreUnavailable('Authentication is not configured.')
        self.settings=settings
        self.repository=repository
        self._secret=settings.jwt_secret.get_secret_value()
        self._dummy_hash=bcrypt.hashpw(secrets.token_bytes(32),bcrypt.gensalt(rounds=settings.bcrypt_rounds))

    async def _hash_password(self,password:str)->str:
        # Bcrypt generates a new random salt per password. No password is stored.
        hashed=await run_in_threadpool(bcrypt.hashpw,password.encode('utf-8'),bcrypt.gensalt(rounds=self.settings.bcrypt_rounds))
        return hashed.decode('ascii')

    def _new_session(self,user_id:UUID)->tuple[Session,str]:
        token=secrets.token_urlsafe(48)
        now=datetime.now(timezone.utc)
        return Session(id=uuid4(),user_id=user_id,refresh_hash=hash_refresh(token),created_at=now,
            expires_at=now+timedelta(days=self.settings.refresh_token_days)),token

    def _tokens(self,user:UserPublic,session_id:UUID,refresh:str)->AuthTokens:
        now=datetime.now(timezone.utc)
        seconds=self.settings.access_token_minutes*60
        access=jwt.encode({'sub':str(user.id),'sid':str(session_id),'jti':str(uuid4()),'iat':now,'nbf':now,
            'exp':now+timedelta(seconds=seconds),'iss':self.settings.jwt_issuer,'aud':self.settings.jwt_audience,
            'token_type':'access'},self._secret,algorithm='HS256')
        return AuthTokens(user=user,access_token=access,refresh_token=refresh,expires_in=seconds)

    async def signup(self,body:SignupInput)->AuthTokens:
        now=datetime.now(timezone.utc)
        user=AuthUser(id=uuid4(),email=body.email,display_name=body.display_name,
            password_hash=await self._hash_password(body.password.get_secret_value()),is_active=True,created_at=now)
        session,refresh=self._new_session(user.id)
        await self.repository.create_account(user,session)
        return self._tokens(user.public(),session.id,refresh)

    async def login(self,body:LoginInput)->AuthTokens:
        user=await self.repository.find_user(body.email)
        # Unknown/missing accounts still perform a password check. Login errors are
        # generic. This reduces obvious user-existence timing differences.
        try:
            hashed=user.password_hash.get_secret_value().encode('ascii') if user else self._dummy_hash
            password_valid=await run_in_threadpool(bcrypt.checkpw,body.password.get_secret_value().encode('utf-8'),hashed)
        except (ValueError,UnicodeError):
            password_valid=False
        if not user or not user.is_active or not password_valid:
            raise InvalidCredentials
        session,refresh=self._new_session(user.id)
        await self.repository.create_session(session)
        return self._tokens(user.public(),session.id,refresh)

    async def authenticate(self,token:str)->AuthenticatedSession:
        if not token or len(token)>4096:
            raise InvalidToken
        try:
            payload=jwt.decode(token,self._secret,algorithms=['HS256'],issuer=self.settings.jwt_issuer,audience=self.settings.jwt_audience,
                options={'require':['sub','sid','jti','exp','iat','nbf','iss','aud','token_type']})
            if payload.get('token_type')!='access':
                raise InvalidToken
            user_id=UUID(payload['sub']); session_id=UUID(payload['sid']); UUID(payload['jti'])
        except (jwt.InvalidTokenError,ValueError,TypeError,KeyError,AttributeError):
            raise InvalidToken from None
        # Validate the session as well as the signature: logout and account
        # deactivation immediately invalidate protected API requests.
        user=await self.repository.active_user_for_session(session_id,user_id)
        if not user:
            raise InvalidToken
        return AuthenticatedSession(user=user,session_id=session_id)

    async def refresh(self,token:str)->AuthTokens:
        rotated=secrets.token_urlsafe(48)
        result=await self.repository.rotate_refresh(hash_refresh(token),hash_refresh(rotated))
        if not result:
            raise InvalidToken
        user,session_id=result
        return self._tokens(user,session_id,rotated)

    async def logout(self,session:AuthenticatedSession)->None:
        await self.repository.revoke_session(session.session_id,session.user.id)
