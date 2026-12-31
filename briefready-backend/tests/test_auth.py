"""Authentication integration tests with a test-only in-memory DB adapter.

The same auth service and JWT/bcrypt implementations run in production. Live
Supabase connectivity and migrations require actual Supabase credentials.
"""
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID
from pydantic import SecretStr
import bcrypt
import jwt
from fastapi.testclient import TestClient

from app.auth_repository import DuplicateEmail
from app.auth_service import hash_refresh
from app.config import Settings
from app.main import create_app

AUTH='/api/v1/auth'
PROJECTS='/api/v1/projects'
SECRET='test-only-secret-'.ljust(64,'x')
PASSWORD='A long unique test password!'


class TestAuthRepository:
    def __init__(self):
        self.users={}
        self.sessions={}

    async def create_account(self,user,session):
        if user.email in self.users:
            raise DuplicateEmail
        self.users[user.email]=user
        self.sessions[session.id]=session

    async def find_user(self,email):
        return self.users.get(email)

    async def create_session(self,session):
        self.sessions[session.id]=session

    async def active_user_for_session(self,session_id,user_id):
        session=self.sessions.get(session_id)
        user=next((u for u in self.users.values() if u.id==user_id),None)
        if session and user and user.is_active and session.user_id==user_id and session.revoked_at is None and session.expires_at>datetime.now(timezone.utc):
            return user.public()
        return None

    async def rotate_refresh(self,old_hash,new_hash):
        for session_id,session in self.sessions.items():
            if session.refresh_hash.get_secret_value()==old_hash and session.revoked_at is None and session.expires_at>datetime.now(timezone.utc):
                user=await self.active_user_for_session(session.id,session.user_id)
                if not user:
                    return None
                self.sessions[session_id]=session.model_copy(update={'refresh_hash':SecretStr(new_hash)})
                return user,session_id
        return None

    async def revoke_session(self,session_id,user_id):
        session=self.sessions.get(session_id)
        if session and session.user_id==user_id:
            self.sessions[session_id]=session.model_copy(update={'revoked_at':datetime.now(timezone.utc)})


class AuthFlowTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.repo=TestAuthRepository()
        self.settings=Settings(db_path=str(Path(self.temp.name)/'projects.db'),auth_mode='required',jwt_secret=SECRET,analysis_mode='rules')
        self.app=create_app(self.settings,auth_repository=self.repo)
        self.client=TestClient(self.app,base_url='http://localhost');self.client.__enter__()

    def tearDown(self):
        self.client.__exit__(None,None,None);self.temp.cleanup()

    def signup(self,email='Alice@example.com',password=PASSWORD):
        r=self.client.post(AUTH+'/signup',json={'email':email,'display_name':'Alice','password':password})
        self.assertEqual(r.status_code,201,r.text)
        self.assertEqual(r.headers['cache-control'],'no-store')
        return r.json()

    @staticmethod
    def headers(data):
        return {'Authorization':'Bearer '+data['access_token']}

    def test_signup_hashes_password_and_refresh(self):
        a=self.signup()
        self.assertEqual(a['user']['email'],'alice@example.com')
        self.assertNotIn('password_hash',a['user'])
        self.assertNotIn(PASSWORD,str(a))
        saved=self.repo.users['alice@example.com']
        hashed=saved.password_hash.get_secret_value()
        self.assertTrue(hashed.startswith('$2b$12$'))
        self.assertNotEqual(hashed,PASSWORD)
        self.assertTrue(bcrypt.checkpw(PASSWORD.encode(),hashed.encode()))
        session=next(iter(self.repo.sessions.values()))
        self.assertEqual(session.refresh_hash.get_secret_value(),hash_refresh(a['refresh_token']))
        self.assertNotEqual(session.refresh_hash.get_secret_value(),a['refresh_token'])
        b=self.signup('Bob@example.com')
        self.assertNotEqual(hashed,self.repo.users['bob@example.com'].password_hash.get_secret_value())
        self.assertNotEqual(a['user']['id'],b['user']['id'])
        claims=jwt.decode(a['access_token'],SECRET,algorithms=['HS256'],audience='briefready-api',issuer='briefready')
        self.assertEqual(claims['sub'],a['user']['id'])
        self.assertEqual(claims['token_type'],'access')
        self.assertEqual(claims['exp']-claims['iat'],900)

    def test_login_duplicate_and_invalid(self):
        a=self.signup()
        duplicate=self.client.post(AUTH+'/signup',json={'email':'ALICE@EXAMPLE.COM','display_name':'Second','password':PASSWORD})
        self.assertEqual(duplicate.status_code,409)
        valid=self.client.post(AUTH+'/login',json={'email':'ALICE@EXAMPLE.COM','password':PASSWORD})
        self.assertEqual(valid.status_code,200,valid.text)
        self.assertEqual(valid.json()['user']['id'],a['user']['id'])
        wrong=self.client.post(AUTH+'/login',json={'email':'alice@example.com','password':'bad password'})
        unknown=self.client.post(AUTH+'/login',json={'email':'unknown@example.com','password':'bad password'})
        self.assertEqual(wrong.status_code,401)
        self.assertEqual(wrong.json(),unknown.json())
        self.assertEqual(self.client.get(AUTH+'/me',headers=self.headers(valid.json())).json()['id'],a['user']['id'])

    def test_refresh_rotation_and_logout(self):
        a=self.signup()
        refreshed=self.client.post(AUTH+'/refresh',json={'refresh_token':a['refresh_token']})
        self.assertEqual(refreshed.status_code,200,refreshed.text)
        b=refreshed.json()
        self.assertNotEqual(a['refresh_token'],b['refresh_token'])
        self.assertEqual(self.client.post(AUTH+'/refresh',json={'refresh_token':a['refresh_token']}).status_code,401)
        self.assertEqual(self.client.get(AUTH+'/me',headers=self.headers(b)).status_code,200)
        self.assertEqual(self.client.post(AUTH+'/logout',headers=self.headers(b)).status_code,204)
        self.assertEqual(self.client.get(AUTH+'/me',headers=self.headers(b)).status_code,401)
        self.assertEqual(self.client.get(AUTH+'/me',headers=self.headers(a)).status_code,401)
        self.assertEqual(self.client.post(AUTH+'/refresh',json={'refresh_token':b['refresh_token']}).status_code,401)

    def test_cookie_restores_session_and_logout_clears_it(self):
        a=self.signup()
        cookie=self.client.cookies.get('briefready_refresh')
        self.assertTrue(cookie)
        restored=self.client.post(AUTH+'/refresh')
        self.assertEqual(restored.status_code,200,restored.text)
        self.assertNotEqual(restored.json()['refresh_token'],cookie)
        self.assertEqual(self.client.get(AUTH+'/me',headers=self.headers(restored.json())).status_code,200)
        self.assertEqual(self.client.post(AUTH+'/logout',headers=self.headers(restored.json())).status_code,204)
        self.assertIsNone(self.client.cookies.get('briefready_refresh'))
        self.assertEqual(self.client.post(AUTH+'/refresh').status_code,401)

    def test_reject_tampered_expired_and_wrong_claims(self):
        a=self.signup()
        claims=jwt.decode(a['access_token'],SECRET,algorithms=['HS256'],audience='briefready-api',issuer='briefready')
        now=datetime.now(timezone.utc)
        expired={**claims,'exp':now-timedelta(seconds=1),'iat':now-timedelta(minutes=5),'nbf':now-timedelta(minutes=5)}
        wrong_issuer={**claims,'iss':'other'}
        wrong_aud={**claims,'aud':'other'}
        wrong_type={**claims,'token_type':'refresh'}
        cases=[jwt.encode(expired,SECRET,algorithm='HS256'),jwt.encode(wrong_issuer,SECRET,algorithm='HS256'),
            jwt.encode(wrong_aud,SECRET,algorithm='HS256'),jwt.encode(wrong_type,SECRET,algorithm='HS256'),
            jwt.encode(claims,'incorrect-secret'.ljust(64,'x'),algorithm='HS256'),jwt.encode(claims,'',algorithm='none'),a['refresh_token']]
        for token in cases:
            self.assertEqual(self.client.get(AUTH+'/me',headers={'Authorization':'Bearer '+token}).status_code,401)
        self.assertEqual(self.client.get(AUTH+'/me').status_code,401)
        self.assertEqual(self.client.get(PROJECTS).status_code,401)
        self.assertEqual(self.client.post('/api/v1/compile',json={'raw_brief':'Users must upload files.'}).status_code,401)

    def test_password_validation_does_not_echo_secrets(self):
        invalid='SENSITIVE'*10
        r=self.client.post(AUTH+'/signup',json={'email':'test@example.com','display_name':'Test','password':invalid})
        self.assertEqual(r.status_code,422)
        self.assertNotIn(invalid,r.text)
        self.assertNotIn('password_hash',r.text)
        # Character length can be under 72 while UTF-8 byte length exceeds it.
        r=self.client.post(AUTH+'/signup',json={'email':'test@example.com','display_name':'Test','password':'🙂'*19})
        self.assertEqual(r.status_code,422)
        self.assertEqual(len(self.repo.users),0)

    def test_project_isolation_for_every_mode(self):
        a=self.signup();b=self.signup('bob@example.com')
        h_a,h_b=self.headers(a),self.headers(b)
        created=self.client.post(PROJECTS,headers=h_a,json={'title':'Private project','raw_brief':'Users must upload files. Search must be fast.'})
        self.assertEqual(created.status_code,201,created.text)
        p=created.json(); path=PROJECTS+'/'+p['id']
        self.assertEqual(len(self.client.get(PROJECTS,headers=h_a).json()),1)
        self.assertEqual(self.client.get(PROJECTS,headers=h_b).json(),[])
        self.assertEqual(self.client.get(path,headers=h_a).status_code,200)
        rid=p['analysis']['requirements'][0]['id']
        for suffix in ('','/diagnostics','/graph','/graph/impact/'+rid,'/resolve/queue','/questions','/brief','/brief.md','/history','/history/1'):
            self.assertEqual(self.client.get(path+suffix,headers=h_b).status_code,404,suffix)
        self.assertEqual(self.client.post(path+'/compile',headers=h_b,json={'expected_revision':1}).status_code,404)
        q=p['analysis']['questions'][0]['id']
        self.assertEqual(self.client.post(path+'/resolve',headers=h_b,json={'question_id':q,'answer':'2 seconds','expected_revision':1}).status_code,404)
        body={'question_id':q,'answer':'2 seconds','expected_revision':1,'operation':'replace','span_index':0,'replacement':'Search must return within 2 seconds.'}
        for route in ('/resolve/preview','/resolve/apply'):
            self.assertEqual(self.client.post(path+route,headers=h_b,json=body).status_code,404)
        self.assertEqual(self.client.get(path,headers=h_a).json()['revision'],1)

    def test_failed_login_rate_limit(self):
        for _ in range(8):
            response=self.client.post(AUTH+'/login',json={'email':'attempts@example.com','password':'wrong password'})
            self.assertEqual(response.status_code,401)
        limited=self.client.post(AUTH+'/login',json={'email':'attempts@example.com','password':'wrong password'})
        self.assertEqual(limited.status_code,429)
        self.assertIn('retry-after',limited.headers)

    def test_unconfigured_auth_fails_closed_and_dev_legacy_isolation(self):
        other=create_app(Settings(db_path=str(Path(self.temp.name)/'unconfigured.db'),auth_mode='required',supabase_db_url=None,supabase_ssl_root_cert=None,jwt_secret=None))
        with TestClient(other) as c:
            self.assertEqual(c.get('/health').status_code,200)
            self.assertEqual(c.get(PROJECTS).status_code,503)
            self.assertEqual(c.post(AUTH+'/signup',json={'email':'test@example.com','display_name':'Demo','password':PASSWORD}).status_code,503)
        # A demo-created project must not be silently migrated to a real account.
        db=self.settings.model_copy(update={'auth_mode':'dev'})
        with TestClient(create_app(db,auth_repository=self.repo)) as c:
            legacy=c.post(PROJECTS,json={'title':'Legacy','raw_brief':'Users must upload files.'})
            self.assertEqual(legacy.status_code,201)
        a=self.signup()
        self.assertEqual(self.client.get(PROJECTS+'/'+legacy.json()['id'],headers=self.headers(a)).status_code,404)


if __name__=='__main__':
    unittest.main()
