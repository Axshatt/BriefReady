from __future__ import annotations
from collections import deque
from dataclasses import dataclass
import asyncio
import time
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .auth_models import SignupInput,LoginInput,RefreshInput,AuthTokens,UserPublic,AuthenticatedSession
from .auth_repository import DuplicateEmail,AuthStoreUnavailable
from .auth_service import AuthService,InvalidCredentials,InvalidToken

router=APIRouter(prefix='/api/v1/auth',tags=['Authentication'])
bearer=HTTPBearer(auto_error=False,scheme_name='AccessJWT')
DEV_OWNER='legacy-dev'
REFRESH_COOKIE='briefready_refresh'


def set_refresh_cookie(request:Request,response:Response,token:str)->None:
    response.set_cookie(REFRESH_COOKIE,token,max_age=request.app.state.settings.refresh_token_days*86400,
        httponly=True,secure=request.url.hostname not in ('localhost','127.0.0.1'),
        samesite='strict',path='/api/v1/auth')


@dataclass(frozen=True)
class Principal:
    owner_id: str
    session: AuthenticatedSession | None = None


class SlidingWindowLimiter:
    """Bounded local rate limiter; production multi-worker deployment needs shared storage."""
    def __init__(self):
        self._entries:dict[str,deque[float]]={}
        self._lock=asyncio.Lock()

    async def check(self,key:str,limit:int,window:int=60)->None:
        async with self._lock:
            now=time.monotonic()
            if len(self._entries)>=4096 and key not in self._entries:
                self._entries={k:v for k,v in self._entries.items() if v and now-v[-1]<300}
                if len(self._entries)>=4096:
                    raise HTTPException(status_code=429,detail='Too many requests. Try again later.',headers={'Retry-After':'60'})
            entries=self._entries.setdefault(key,deque())
            while entries and now-entries[0]>=window:
                entries.popleft()
            if len(entries)>=limit:
                raise HTTPException(status_code=429,detail='Too many requests. Try again later.',headers={'Retry-After':str(max(1,int(window-(now-entries[0]))+1))})
            entries.append(now)


def service_for(request:Request)->AuthService:
    service=getattr(request.app.state,'auth_service',None)
    if service is None:
        raise AuthStoreUnavailable('Authentication is not configured. Configure Supabase and a private JWT secret.')
    return service


def unauthorized()->HTTPException:
    return HTTPException(status_code=401,detail='Invalid or expired authentication credentials.',headers={'WWW-Authenticate':'Bearer'})


async def require_principal(request:Request,credentials:HTTPAuthorizationCredentials|None=Depends(bearer))->Principal:
    if credentials is None:
        # The explicitly enabled dev mode is a separate, single-owner namespace.
        if request.app.state.settings.auth_mode=='dev' and request.headers.get('Authorization') is None:
            return Principal(DEV_OWNER)
        if getattr(request.app.state,'auth_service',None) is None:
            raise AuthStoreUnavailable('Authentication is not configured.')
        raise unauthorized()
    service=service_for(request)
    try:
        session=await service.authenticate(credentials.credentials)
    except InvalidToken:
        raise unauthorized()
    return Principal(str(session.user.id),session)


def no_cache(response:Response):
    response.headers['Cache-Control']='no-store'
    response.headers['Pragma']='no-cache'


def ip_key(request:Request)->str:
    # Do not directly trust arbitrary forwarded headers. Configure the deployment's
    # trusted proxy settings separately if using a reverse proxy.
    return request.client.host if request.client else 'unknown'


@router.post('/signup',response_model=AuthTokens,status_code=201)
async def signup(body:SignupInput,request:Request,response:Response):
    service=service_for(request)
    await request.app.state.auth_limiter.check('signup:'+ip_key(request),5)
    try:
        result=await service.signup(body)
    except DuplicateEmail:
        raise HTTPException(status_code=409,detail='An account with this email already exists.')
    set_refresh_cookie(request,response,result.refresh_token)
    no_cache(response)
    return result


@router.post('/login',response_model=AuthTokens)
async def login(body:LoginInput,request:Request,response:Response):
    service=service_for(request)
    limiter=request.app.state.auth_limiter
    ip=ip_key(request)
    await limiter.check('login-ip:'+ip,30)
    await limiter.check('login-account:'+ip+':'+body.email,8)
    try:
        result=await service.login(body)
    except InvalidCredentials:
        raise HTTPException(status_code=401,detail='Invalid email or password.',headers={'WWW-Authenticate':'Bearer'})
    set_refresh_cookie(request,response,result.refresh_token)
    no_cache(response)
    return result


@router.post('/refresh',response_model=AuthTokens)
async def refresh(request:Request,response:Response,body:RefreshInput|None=None):
    service=service_for(request)
    await request.app.state.auth_limiter.check('refresh:'+ip_key(request),30)
    try:
        token=(body.refresh_token.get_secret_value() if body else None) or request.cookies.get(REFRESH_COOKIE)
        if not token:
            raise InvalidToken
        result=await service.refresh(token)
    except InvalidToken:
        raise unauthorized()
    set_refresh_cookie(request,response,result.refresh_token)
    no_cache(response)
    return result


@router.get('/me',response_model=UserPublic)
async def me(response:Response,principal:Principal=Depends(require_principal)):
    if principal.session is None:
        raise unauthorized()
    no_cache(response)
    return principal.session.user


@router.post('/logout',status_code=204,response_class=Response)
async def logout(request:Request,principal:Principal=Depends(require_principal)):
    if principal.session is None:
        raise unauthorized()
    await service_for(request).logout(principal.session)
    response=Response(status_code=204,headers={'Cache-Control':'no-store'})
    response.delete_cookie(REFRESH_COOKIE,path='/api/v1/auth')
    return response
