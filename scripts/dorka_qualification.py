"""Read-only checks for Dorka releases. No row values or fingerprints in reports."""
from hashlib import sha256
from pathlib import Path
import re

PRESERVE = (
    'users', 'rooms', 'members', 'agents', 'messages', 'tasks', 'private_drafts', 'task_files',
    'agent_skill_configs', 'local_api_connections', 'local_api_checks', 'connections',
    'chat_pauses', 'claude_accounts', 'claude_targets', 'claude_file_rooms', 'external_targets', 'provider_approvals', 'collaborations', 'collaboration_history', 'collaboration_corrections',
    'kpi_metrics', 'kpi_creations', 'kpi_evaluations', 'credit_assessments', 'credit_publications',
    'peer_feedback', 'feedback_disputes', 'dispute_receipts',
    'history_jobs', 'history_projects', 'history_chats', 'history_candidates', 'history_hidden',
)
# On boot a worker cannot silently resume in-flight operations.
RECOVERY = {
    'tasks': ('state', {'queued','running','stop_requested'}, 'interrupted', ('ended','result')),
    'history_jobs': ('status', {'running'}, 'interrupted', ('result',)),
    'provider_approvals': ('status', {'pending'}, 'expired', ()),
    'local_api_checks': ('status', {'running'}, 'interrupted', ('result','finished')),
}
# Keep both verbs when listing and creating share a path.
CONNECTION_ROUTES = [
    ('GET','/api/connections'), ('POST','/api/connections'), ('DELETE','/api/connections/{cid}'),
    ('POST','/api/connections/{cid}/login'), ('POST','/api/connections/{cid}/refresh'),
    ('POST','/api/connections/{cid}/device'), ('POST','/api/connections/{cid}/device-cancel'),
    ('GET','/api/connections/{cid}/models'), ('GET','/api/connections/{cid}/targets'),
    ('POST','/api/connections/{cid}/targets'), ('POST','/api/rooms/{rid}/connections/{cid}/deploy'),
    ('POST','/api/claude/login'), ('POST','/api/claude/refresh'), ('POST','/api/claude/reauth'),
    ('POST','/api/rooms/{rid}/claude/deploy'),
    ('GET','/api/orca/sessions'), ('POST','/api/rooms/{rid}/orca/deploy'),
    ('PUT','/api/agents/{aid}/binding'), ('POST','/api/agents/{aid}/chat-control'),
    ('POST','/api/agents/{aid}/character'),
]
ROUTES = [
    *CONNECTION_ROUTES,
    ('GET','/api/history/jobs/{jid}'), ('POST','/api/history/candidates/visibility'),
    ('DELETE','/api/history/chats/{cid}'),
    ('GET','/api/history/projects/{pid}'), ('GET','/api/rooms/{rid}/messages'),
    ('GET','/api/rooms/{rid}'), ('GET','/api/tasks/{tid}'), ('GET','/api/rooms/{rid}/tasks'),
    ('POST','/api/rooms/{rid}/assessments'), ('POST','/api/assessments/{aid}/confirm'),
    ('POST','/api/assessments/{aid}/dismiss'), ('GET','/api/state'), ('POST','/api/rooms/{rid}/metrics'), ('POST','/api/metrics/{mid}/evaluate'), ('GET','/api/history/projects'), ('GET','/api/history/chats/{cid}'),
    ('POST','/api/rooms/{rid}/messages/search'), ('POST','/api/rooms/{rid}/tasks/search'),
    ('POST','/api/rooms/{rid}/files'), ('GET','/api/rooms/{rid}/files/{fid}'), ('DELETE','/api/rooms/{rid}/files/{fid}'),
    ('GET','/api/rooms/{rid}/receipts'), ('GET','/api/rooms/{rid}/draft'), ('PUT','/api/rooms/{rid}/draft'),
    ('POST','/api/rooms/{rid}/placements'), ('PUT','/api/agents/{aid}/skills'),
    ('GET','/api/local-api'), ('POST','/api/local-api'), ('PUT','/api/local-api/{cid}'),
    ('POST','/api/local-api/{cid}/models'), ('POST','/api/local-api/{cid}/test'),
    ('GET','/api/collaborations/{cid}'), ('POST','/api/collaborations/{cid}/stop'),
    ('POST','/api/rooms/{rid}/collaborations/{cid}/correction'),
    ('GET','/api/tasks/{tid}/feedback'), ('POST','/api/tasks/{tid}/feedback'), ('POST','/api/feedback/{fid}/disputes'),
    ('GET','/api/tasks/{tid}/changes'), ('GET','/api/tasks/{tid}/changes/diff'),
]

def require(ok, message):
    if not ok:
        raise ValueError(message)

def quote(value):
    return '"' + value.replace('"','""') + '"'

def columns(c, table):
    return [r[1] for r in c.execute('PRAGMA table_info('+quote(table)+')')]

def records(c, table, fields):
    cursor=c.execute('SELECT '+','.join(map(quote,fields))+' FROM '+quote(table)+' ORDER BY rowid')
    for row in cursor:
        yield dict(zip(fields,row))

def digest(row):
    return sha256(repr(tuple(row.items())).encode('utf-8')).digest()

def snapshot(c):
    saved={}
    for name in PRESERVE:
        fields=columns(c,name)
        if not fields:
            continue
        expected=[]
        for row in records(c,name,fields):
            # Crash recovery interrupts in-flight tasks and drops their transient inputs.
            if name=='task_files' and row['task_id'] and c.execute(
                "SELECT 1 FROM tasks WHERE id=? AND state IN ('queued','running','stop_requested')",
                (row['task_id'],)).fetchone():
                continue
            if name=='claude_targets' and row['state']=='busy' and c.execute(
                "SELECT 1 FROM tasks WHERE id=? AND state IN ('queued','running','stop_requested')",
                (row['current_task_id'],)).fetchone():
                row.update(state='blocked',current_task_id=None)
            ignored=()
            if name in RECOVERY:
                state,active,final,changes=RECOVERY[name]
                if row.get(state) in active:
                    row[state]=final
                    ignored=tuple(key for key in changes if key in fields)
                    for key in ignored:
                        del row[key]
            expected.append((digest(row), ignored))
        saved[name]=(fields,expected)
    return saved

def check_snapshot(c, saved):
    for name in PRESERVE:
        current=columns(c,name)
        require(current, 'Missing required table: '+name)
        if name not in saved:
            continue
        fields,expected=saved[name]
        require(set(fields)<=set(current), 'Lost columns: '+name)
        rows=records(c,name,fields)
        for fingerprint,ignored in expected:
            row=next(rows,None)
            require(row is not None, 'Lost records: '+name)
            for key in ignored:
                del row[key]
            require(digest(row)==fingerprint, 'Unexpected change or recovery state: '+name)
        require(next(rows,None) is None, 'Unexpected new records: '+name)

def probe_path(pattern):
    return re.sub(r'\{[a-z_]+\}', 'a'*32, pattern)

def check_routes(client, domain, allowed):
    registered={(m,r.path) for r in domain.routes for m in (getattr(r,'methods',None) or ())}
    for method,pattern in ROUTES:
        path=probe_path(pattern)
        label=method+' '+pattern
        require((method,pattern) in registered, 'Missing domain route: '+label)
        require(allowed.fullmatch(path), 'Missing desktop route: '+label)
        require(client.request(method,path,follow_redirects=False).status_code==401, 'Missing web sign-in gate: '+label)

async def check_desktop_connections(host):
    # The web middleware rejects signed-out writes before the desktop handler.
    # Check that the desktop adapter itself also rejects those same calls.
    for method,pattern in CONNECTION_ROUTES:
        result=await host.request(method,probe_path(pattern))
        require(result['status']==401, 'Missing desktop sign-in gate: '+method+' '+pattern)

def check_web(client, built):
    html=client.get('/')
    require(html.status_code==200, 'Missing production page')
    require('width=device-width,initial-scale=1,interactive-widget=resizes-content' in html.text,
            'Missing foldable viewport')
    assets=re.findall(r'(?:src|href)="(/[^"]+)"',html.text)
    require(sorted(assets)==['/dorka-web-design.css','/dorka.js'], 'Unexpected web assets')
    linked=set()
    # Loaded on demand by dorka.js, so the page does not name it.
    assets.append('/dorka-3d.js')
    for asset in ['/',*assets]:
        response=html if asset=='/' else client.get(asset)
        require(response.status_code==200 and response.content, 'Unavailable asset: '+asset)
        if built:
            source=Path(built)/(asset.lstrip('/') or 'index.html')
            require(sha256(response.content).digest()==sha256(source.read_bytes()).digest(),
                    'Build differs from packaged file: '+asset)
        linked.update(re.findall(r'/assets/[0-9a-f]{64}\.(?:woff2|png|glb)',response.text))
    for path in sorted(linked):
        response=client.get(path)
        digest,ext=path.split('/')[-1].split('.')
        mime={'woff2':'font/woff2','png':'image/png','glb':'model/gltf-binary'}[ext]
        require(response.status_code==200 and response.headers.get('content-type')==mime,'Unexpected resource type')
        require(sha256(response.content).hexdigest()==digest,'Resource digest mismatch')
        if built:
            require(sha256((Path(built)/path.lstrip('/')).read_bytes()).hexdigest()==digest,'Built resource differs')
    if built and (Path(built)/'assets').exists():
        expected={'/assets/'+p.name for p in (Path(built)/'assets').iterdir()}
        require(expected==linked,'Unexpected or missing static resources')
    return assets+sorted(linked)

def check_room_refresh(create_app, client_type, desktop_type=None):
    """Contract probe on a fresh throw-away domain, separate from all cloned data."""
    import json
    import asyncio
    from secrets import token_hex
    from tempfile import TemporaryDirectory
    with TemporaryDirectory(prefix='dorka-refresh-check-') as folder:
        invite=token_hex(12)
        domain=create_app(Path(folder),invite=invite,worker=False)
        with client_type(domain,headers={'x-cowork-request':'1'}) as client:
            if desktop_type is not None:
                host=desktop_type(Path(folder),app=domain,google=object())
                asyncio.run(check_desktop_connections(host))
            def post(path,payload):
                result=client.post('/api/'+path,json=payload)
                require(result.is_success,'Synthetic setup failed: '+path.split('/')[0])
                return result.json()
            post('register',{'invite':invite,'name':'Test','username':'qualification','password':token_hex(24)})
            aid=post('agents',{'name':'Test','role':'Reviewer'})['id']
            rid=post('rooms',{'name':'Contract','agents':[aid]})['id']
            def read(**params):
                response=client.get('/api/rooms/'+rid,params=params)
                require(response.is_success,'Room read failed')
                return response.json()
            table=next(o['id'] for o in read()['objects'] if o['kind']=='table')
            tid=post('rooms/'+rid+'/tasks',{'agent_id':aid,'object_id':table,'title':'Test',
                                         'text':'Sample','client_id':token_hex(12)})['id']
            def finish(value):
                with domain.state.store.db(True) as c:
                    c.execute("UPDATE tasks SET state='completed',result=? WHERE id=?",(json.dumps({'text':value}),tid))
            finish('가')
            original=read()
            token=original.get('result_digest','')
            require(re.fullmatch('[a-f0-9]{64}',token) and original['tasks'][0]['result']['text']=='가','Missing full result')
            params={'include_messages':'false','known_results':token}
            same=read(**params)
            require(same.get('results_unchanged') is True and same.get('result_digest')==token and
                    len(same['tasks'])==1 and same['tasks'][0]['id']==tid and 'result' not in same['tasks'][0],
                    'Compact result was not validated')
            finish('나')
            changed=read(**params)
            require(changed.get('results_unchanged') is False and changed['result_digest']!=token and
                    changed['tasks'][0]['result']['text']=='나','Stale result after equal-length update')
            require(read(include_messages='false')['tasks'][0]['result']['text']=='나','Incompatible legacy result')
