import type {Health,Session,Project,ProjectSummary,CompileReport,GraphReport,ResolveQueue,Impact,ResolveEdit,FixPreview,ResolveResult,Revision,Brief} from './types';
const origin=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
let session:Session|null=null;
let refreshInFlight:Promise<boolean>|null=null;
let sessionListener:(next:Session|null)=>void=()=>{};
export function bindSession(listener:(next:Session|null)=>void){sessionListener=listener;return ()=>{sessionListener=()=>{}}}
export function updateSession(next:Session|null){session=next;sessionListener(next)}
export class ApiError extends Error {status:number;detail:unknown;constructor(status:number,detail:unknown){super(typeof detail==='string'?detail:detail&&typeof detail==='object'&&'message' in detail?String(detail.message):Array.isArray(detail)?detail.map(x=>x.msg).join('; '):`Request failed (${status})`);this.status=status;this.detail=detail;}}
async function responseError(response:Response){let detail:unknown;try{detail=(await response.json()).detail}catch{detail=response.statusText}return new ApiError(response.status,detail||'The backend returned an error.')}
async function renew(){if(refreshInFlight)return refreshInFlight;refreshInFlight=(async()=>{try{const r=await fetch(origin+'/api/v1/auth/refresh',{method:'POST',credentials:'include'});if(!r.ok)throw await responseError(r);updateSession(await r.json() as Session);return true}catch{updateSession(null);return false}finally{refreshInFlight=null}})();return refreshInFlight}
async function request<T>(path:string,options:RequestInit={},authenticated=true,retry=true):Promise<T>{
  const headers=new Headers(options.headers);if(options.body)headers.set('Content-Type','application/json');if(authenticated&&session)headers.set('Authorization',`Bearer ${session.access_token}`);
  let res:Response;try{res=await fetch(origin+path,{...options,headers,credentials:'include'})}catch{throw new ApiError(0,'Cannot reach the backend. Start FastAPI on port 8000 and retry.')}
  if(res.status===401&&authenticated&&session&&retry){if(await renew())return request<T>(path,options,authenticated,false)}
  if(!res.ok)throw await responseError(res);if(res.status===204)return undefined as T;return res.json() as Promise<T>;
}
const post=<T>(path:string,body:unknown,auth=true)=>request<T>(path,{method:'POST',body:JSON.stringify(body)},auth);
const base='/api/v1/projects';const url=(id:string,suffix='')=>`${base}/${encodeURIComponent(id)}${suffix}`;
export const api={
  health:()=>request<Health>('/health',{},false),
  restore:()=>renew(),
  login:(email:string,password:string)=>post<Session>('/api/v1/auth/login',{email,password},false),
  signup:(email:string,password:string,display_name:string)=>post<Session>('/api/v1/auth/signup',{email,password,display_name},false),
  logout:()=>request<void>('/api/v1/auth/logout',{method:'POST'}),
  projects:()=>request<ProjectSummary[]>(base),
  create:(title:string,raw_brief:string)=>post<Project>(base,{title,raw_brief}),
  project:(id:string)=>request<Project>(url(id)),
  rename:(id:string,title:string)=>request<Project>(url(id),{method:'PATCH',body:JSON.stringify({title})}),
  remove:(id:string)=>request<void>(url(id),{method:'DELETE'}),
  compile:(id:string,raw_brief:string,expected_revision:number)=>post<Project>(url(id,'/compile'),{raw_brief,expected_revision}),
  chat:(id:string,message:string,expected_revision:number)=>post<Project>(url(id,'/chat'),{message,expected_revision}),
  report:(id:string)=>request<CompileReport>(url(id,'/diagnostics')),
  graph:(id:string)=>request<GraphReport>(url(id,'/graph')),
  impact:(id:string,rid:string)=>request<Impact>(url(id,`/graph/impact/${encodeURIComponent(rid)}`)),
  queue:(id:string)=>request<ResolveQueue>(url(id,'/resolve/queue')),
  preview:(id:string,body:ResolveEdit)=>post<FixPreview>(url(id,'/resolve/preview'),body),
  apply:(id:string,body:ResolveEdit)=>post<ResolveResult>(url(id,'/resolve/apply'),body),
  record:(id:string,question_id:string,answer:string,expected_revision:number)=>post<Project>(url(id,'/resolve'),{question_id,answer,expected_revision}),
  history:(id:string)=>request<Revision[]>(url(id,'/history')),
  revision:(id:string,revision:number)=>request<Project>(url(id,`/history/${revision}`)),
  brief:(id:string)=>request<Brief>(url(id,'/brief')),
};
