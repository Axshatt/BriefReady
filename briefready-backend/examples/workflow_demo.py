"""Run the complete workflow against a running local FastAPI server."""
import os
import httpx

BASE=os.environ.get('BRIEFREADY_DEMO_URL','http://127.0.0.1:8000')
raw='R1: Users must import data.\nR2: Users must generate reports after R1.\nR3: Reports must be fast.\nR4: Users must export reports after R2.'
with httpx.Client(base_url=BASE,timeout=60,trust_env=False,headers={"Authorization":"Bearer "+os.environ["BRIEFREADY_DEMO_ACCESS_TOKEN"]} if os.environ.get("BRIEFREADY_DEMO_ACCESS_TOKEN") else {}) as api:
    def get(path):
        r=api.get(path); r.raise_for_status(); return r.json()
    def post(path,body):
        r=api.post(path,json=body); r.raise_for_status(); return r.json()
    project=post('/api/v1/projects',{'title':'Data workflow demo','raw_brief':raw})
    path='/api/v1/projects/'+project['id']
    report=get(path+'/diagnostics')
    print('COMPILE:',report['engine'],report['summary'])
    graph=get(path+'/graph')
    print('GRAPH:',graph['metrics'],'layers:',len(graph['dependency_layers']))
    item=next(q for q in get(path+'/resolve/queue')['items'] if q['code']=='BR101')
    body={'expected_revision':project['revision'],'question_id':item['question_id'],'answer':'Each report must load within two seconds.',
          'operation':'replace','span_index':0,'replacement':'R3: Reports must load within 2 seconds.'}
    preview=post(path+'/resolve/preview',body)
    print('PREVIEW:',preview['target_status'])
    resolved=post(path+'/resolve/apply',body)
    print('RESOLVE:',resolved['queue']['open_count'],'open issues, revision',resolved['project']['revision'])
    print('READINESS:',resolved['project']['analysis']['ready'])
