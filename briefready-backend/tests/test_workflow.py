import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from app.main import create_app
from app.config import Settings
from app.graph_algorithms import adjacency,cycles,topological_layers

BASE='/api/v1/projects'

class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.app=create_app(Settings(auth_mode="dev", db_path=str(Path(self.temp.name)/'workflow.db'),analysis_mode='rules',llm_api_key=None,llm_model=None))
        self.client=TestClient(self.app); self.client.__enter__()
    def tearDown(self):
        self.client.__exit__(None,None,None); self.temp.cleanup()
    def create(self,raw):
        response=self.client.post(BASE,json={'title':'Workflow','raw_brief':raw})
        self.assertEqual(response.status_code,201,response.text)
        p=response.json(); return BASE+'/'+p['id'],p
    def by_label(self,p,label):
        return next(r['id'] for r in p['analysis']['requirements'] if r['source_text'].startswith(label+':'))
    def queue(self,path):
        return self.client.get(path+'/resolve/queue').json()
    def edit(self,path,revision,item,replacement,operation='replace',span_index=0,answer='Approved requirement correction',route='apply'):
        return self.client.post(path+'/resolve/'+route,json={'expected_revision':revision,'question_id':item['question_id'],
            'answer':answer,'operation':operation,'span_index':span_index,'replacement':replacement})

    def test_rule_first_even_when_credentials_exist(self):
        app=create_app(Settings(auth_mode="dev", db_path=str(Path(self.temp.name)/'rules.db'),analysis_mode='rules',llm_api_key='not-a-real-key',llm_model='test'))
        with patch('app.engine.llm_draft') as model:
            with TestClient(app) as c:
                data=c.post('/api/v1/compile',json={'raw_brief':'Users must upload files.'}).json()
            model.assert_not_called()
        self.assertEqual(data['engine'],'rules')

    def test_explicit_graph_layers_and_impact(self):
        path,p=self.create('R1: Users must create an account.\nR2: Users must sign in after R1.\nR3: Users must view orders after R2.')
        a,b,c=[self.by_label(p,x) for x in ['R1','R2','R3']]
        g=self.client.get(path+'/graph').json()
        self.assertEqual(g['dependency_layers'],[[a],[b],[c]])
        self.assertEqual(g['metrics']['explicit_dependency_count'],2)
        impact=self.client.get(path+'/graph/impact/'+a).json()
        self.assertEqual(impact['direct_dependent_ids'],[b])
        self.assertEqual(impact['impacted_requirement_ids'],[b,c])
        self.assertEqual(self.client.get(path+'/graph/impact/missing').status_code,404)

    def test_cycle_exact_members_and_downstream(self):
        path,p=self.create('R1: Generate report after R2.\nR2: Process data after R1.\nR3: Send result after R2.\nR4: Users view profile.')
        a,b,c,d=[self.by_label(p,x) for x in ['R1','R2','R3','R4']]
        g=self.client.get(path+'/graph').json()
        self.assertEqual(g['metrics']['cycle_count'],1)
        self.assertEqual(set(g['cycles'][0]['requirement_ids']),{a,b})
        self.assertEqual(set(g['unscheduled_requirement_ids']),{a,b,c})
        self.assertIn([d],g['dependency_layers'])
        status={n['id']:n['dependency_status'] for n in g['nodes']}
        self.assertEqual(status[c],'upstream_blocked')
        self.assertEqual(status[a],'cycle')
        self.assertFalse(p['analysis']['ready'])
        item=next(i for i in self.queue(path)['items'] if i['code']=='BR501')
        index=next(i for i,s in enumerate(item['evidence']) if s['text'].startswith('R1:'))
        r=self.edit(path,1,item,'R1: Generate report.',span_index=index)
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(self.client.get(path+'/graph').json()['metrics']['cycle_count'],0)

    def test_self_reference_cycles(self):
        path,p=self.create('R1: Users must upload files after R1.')
        self.assertEqual(self.client.get(path+'/graph').json()['metrics']['cycle_count'],1)
        self.assertFalse(p['analysis']['ready'])

    def test_missing_reference_can_be_added(self):
        path,p=self.create('R2: Users must view reports after R1.')
        q=next(i for i in self.queue(path)['items'] if i['code']=='BR502')
        self.assertEqual(q['priority'],'blocker')
        r=self.edit(path,1,q,'R1: Users must import data.',operation='append',span_index=None)
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(r.json()['queue']['blocker_count'],0)
        self.assertEqual(self.client.get(path+'/graph').json()['metrics']['explicit_dependency_count'],1)

    def test_duplicate_reference_detected(self):
        path,p=self.create('R1: Import data.\nR1: Upload files.\nR2: Generate report after R1.')
        codes={d['code'] for d in self.client.get(path+'/diagnostics').json()['diagnostics']}
        self.assertTrue({'BR503','BR504'}<=codes)

    def test_inferred_graph_not_hard_prerequisite(self):
        path,p=self.create('Users must browse products.\nUsers must add products to cart.')
        # Generic domain heuristic is shown as inferred, not a hard constraint.
        g=self.client.get(path+'/graph').json()
        self.assertGreaterEqual(g['metrics']['inferred_dependency_count'],1)
        self.assertEqual(g['metrics']['explicit_dependency_count'],0)
        self.assertEqual(len(g['dependency_layers']),1)

    def test_queue_and_resolve_preview_apply_history(self):
        path,p=self.create('R1: Users must upload files.\nR2: Users must not upload files.\nR3: Search must be fast.\nR4: Users must view results after R3.')
        q=self.queue(path); self.assertEqual(q['blocker_count'],1)
        first=q['items'][0]; self.assertEqual(first['code'],'BR301')
        index=next(i for i,s in enumerate(first['evidence']) if s['text'].startswith('R2:'))
        prev=self.edit(path,1,first,'R2: Users may upload files.',span_index=index,route='preview')
        self.assertEqual(prev.status_code,200,prev.text)
        self.assertEqual(self.client.get(path).json()['revision'],1)
        applied=self.edit(path,1,first,'R2: Users may upload files.',span_index=index)
        self.assertEqual(applied.status_code,200,applied.text)
        result=applied.json(); self.assertEqual(result['project']['revision'],2)
        self.assertEqual(result['decision']['action'],'source_fix')
        self.assertEqual(result['queue']['blocker_count'],0)
        second=next(x for x in result['queue']['items'] if x['code']=='BR101')
        self.assertEqual(len(second['downstream_requirement_ids']),1)
        bad=self.edit(path,2,second,'R3: Search must be quick.')
        self.assertEqual(bad.status_code,422,bad.text)
        self.assertEqual(self.client.get(path).json()['revision'],2)
        good=self.edit(path,2,second,'R3: Search must return results within 2 seconds.')
        self.assertEqual(good.status_code,200,good.text)
        data=good.json(); self.assertTrue(data['project']['analysis']['ready'])
        self.assertEqual(data['queue']['validated_fix_count'],2)
        self.assertEqual(len(data['project']['analysis']['decisions']),2)
        self.assertEqual([h['revision'] for h in self.client.get(path+'/history').json()],[3,2,1])
        self.assertEqual(self.edit(path,2,second,'Other').status_code,409)
        again=self.client.post(path+'/compile',json={'expected_revision':3}).json()
        self.assertEqual(len(again['analysis']['decisions']),2)

    def test_record_only_does_not_resolve_warning(self):
        path,p=self.create('Users must browse products.\nSearch must be fast.')
        item=self.queue(path)['items'][0]
        recorded=self.client.post(path+'/resolve',json={'question_id':item['question_id'],'answer':'2 seconds','expected_revision':1})
        self.assertEqual(recorded.status_code,200,recorded.text)
        self.assertFalse(recorded.json()['analysis']['ready'])
        queue=self.queue(path)
        self.assertEqual(queue['items'][0]['recorded_answer'],'2 seconds')
        self.assertEqual(queue['open_count'],1)
        fixed=self.edit(path,2,queue['items'][0],'Search must return results within 2 seconds.')
        self.assertEqual(fixed.status_code,200,fixed.text)
        self.assertTrue(fixed.json()['project']['analysis']['ready'])

    def test_policy_and_quantity_conflicts(self):
        path,p=self.create('Users can purchase products without logging in.\nLogin must be mandatory for purchases.\nResponse time must be at least 3000 ms.\nResponse time must be at most 2 seconds.')
        codes={d['code'] for d in self.client.get(path+'/diagnostics').json()['diagnostics']}
        self.assertTrue({'BR302','BR303'}<=codes,codes)
