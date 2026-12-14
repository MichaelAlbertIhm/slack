"""Task history and receipt-only recovery, shared by native and web transports."""
import json
import time
import re

from fastapi import Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field


class ArchiveSearch(BaseModel):
    model_config = ConfigDict(extra='forbid')
    q: str = Field(min_length=1, max_length=200)
    state: str = Field(default='', max_length=30)
    before: str = Field(default='', max_length=64)
    limit: int = Field(default=40, ge=1, le=100)


# Do not use the execution body as a substitute for a public request. Resolve
# ambiguity before the text filter, even if just one of two flows would match.
PUBLIC_REQUEST_JOIN = """
    LEFT JOIN collaborations linked ON linked.id=(
        SELECT CASE WHEN COUNT(*)=1 THEN MAX(id) END FROM (
            SELECT id FROM collaborations WHERE room_id=t.room_id AND worker_task_id=t.id
            UNION ALL
            SELECT id FROM collaborations WHERE room_id=t.room_id AND review_task_id=t.id
        )
    )
    LEFT JOIN messages original ON original.id=linked.message_id
        AND original.room_id=t.room_id AND original.sender_id=linked.requester_id
"""


def public_match(task, request, reviewer, pattern):
    for source,text in (('title',task['title']),('review' if reviewer else 'request',request),
                        ('result',task['result'].get('text'))):
        if not isinstance(text,str):
            continue
        hit=pattern.search(text)
        if hit:
            start,end=hit.span()
            return {'source':source,'offset':len(text[:start].encode('utf-16-le'))//2,
                    'prefix':('…' if start>32 else '')+text[max(0,start-32):start],
                    'match':hit.group(),'suffix':text[end:end+52]+('…' if len(text)>end+52 else '')}



def execution_key(task):
    """Snapshots, not mutable profiles, define a task's execution lane."""
    snapshot = json.loads(task['snapshot'])
    binding = snapshot.get('binding') or '{}'
    binding = json.loads(binding) if isinstance(binding, str) else binding
    if binding.get('provider') == 'orca' and binding.get('orca_session_id'):
        return ('orca', binding['orca_session_id'])
    if binding.get('provider') == 'claude_code' and binding.get('claude_target_id'):
        return ('claude_code', binding['claude_target_id'])
    if binding.get('provider') == 'codex' and binding.get('target_id'):
        # Targets are unique per connection/external thread in external_targets.
        return ('codex', binding['target_id'])
    return ('agent', task['agent_id'])


def recoverable(task,result=None):
    if task['state'] not in ('interrupted','detached','failed'):
        return False
    if result is None:
        result = json.loads(task['result'])
    receipt = (result.get('engine') == 'orca' and isinstance(result.get('request_id'), str)
               and bool(result['request_id']))
    codex = (result.get('engine') == 'codex' and all(isinstance(result.get(k), str)
             and bool(result[k]) for k in ('thread_id', 'turn_id')))
    return bool(receipt or codex) and result.get('phase') != 'completed'


def queue_positions(c):
    lanes, positions = {}, {}
    rows = c.execute("""SELECT * FROM tasks WHERE state IN ('queued','running','stop_requested')
        ORDER BY CASE WHEN state='queued' THEN 1 ELSE 0 END,created,id""")
    for row in rows:
        lane = execution_key(row)
        lanes[lane] = lanes.get(lane, 0) + 1
        if row['state'] == 'queued':
            positions[row['id']] = lanes[lane]
    return positions


def task_view(task, user_id, room_owner, positions=None):
    d = dict(task)
    d.pop('body')
    snapshot = json.loads(d.pop('snapshot'))
    d['agent_name'] = snapshot['name']
    d['owner_name'] = snapshot['owner_name']
    binding = snapshot.get('binding') or {}
    if isinstance(binding, str):
        binding = json.loads(binding)
    if user_id == d['requester_id'] == d['owner_id']:
        if binding.get('provider') in ('local_api','claude_code'):
            d['requested_model'] = binding.get('model','')
        if selected := snapshot.get('codex_override'):
            d['requested_model'] = selected['model']
            d['requested_effort'] = selected['effort']
        if snapshot.get('file_ids'):
            d['input_file_count'] = len(snapshot['file_ids'])
    d['result'] = json.loads(d['result'])
    d['can_stop'] = user_id in (d['requester_id'], d['owner_id'], room_owner)
    d['can_recover'] = bool(d['can_stop'] and recoverable(task,d['result']))
    if d['result'].get('engine') == 'codex' or binding.get('owner_only'):
        d['can_recover'] = d['can_recover'] and user_id == d['owner_id']
    if user_id != d['owner_id'] and d['result'].get('engine'):
        # Keep connection receipts, raw diagnostics, tool IDs and account-specific
        # fields off the shared feed, archive and task detail. Recovery uses DB data.
        raw = d['result']
        d['result'] = {k: raw[k] for k in ('engine','phase','activity','text','usage','recovery_count') if k in raw}
        if raw.get('reason'):
            d['result']['reason'] = '작업의 상세 원인은 연결 소유자가 확인할 수 있습니다.'
        if 'execution_checks' in raw:
            d['result']['execution_checks'] = [
                {k: item[k] for k in ('status','exitCode','durationMs') if k in item}
                for item in raw['execution_checks'] if isinstance(item,dict)]
    d['can_inspect_changes'] = bool(snapshot.get('execution', {}).get('cwd') and user_id == d['owner_id'])
    d['queue_position'] = (positions or {}).get(d['id'])
    d['elapsed_seconds'] = round(max(0, (d['ended'] or time.time()) - d['created']), 1)
    d['active_seconds'] = round(max(0, (d['ended'] or time.time()) - d['started']), 1) if d['started'] else 0
    return d


def sent_history(c, flow_id, owner, payload):
    # Resolve only the submitted source. Never reconstruct a historical excerpt
    # from the current transcript, execution prompt, or public messages.
    try:
        data = json.loads(payload)
    except (TypeError, ValueError):
        return None
    chat_id = data.get('history_chat_id') if isinstance(data, dict) else None
    if not isinstance(chat_id, str) or not chat_id:
        return None
    # Deleting the imported copy leaves an already sent, requester-only
    # excerpt intact. An existing source owned by another user still fails closed.
    row = c.execute("""SELECT a.title,a.provider,a.tag,a.reference
        FROM (SELECT ? AS id, ? AS owner) source
        LEFT JOIN history_chats h ON h.id=source.id
        LEFT JOIN collaboration_history a ON a.collaboration_id=? AND a.owner=source.owner AND a.chat_id=source.id
        WHERE h.owner=source.owner OR (h.id IS NULL AND a.reference IS NOT NULL)""",
        (chat_id, owner, flow_id)).fetchone()
    if not row:
        return None
    return {'archived': True, **dict(row)} if row['reference'] is not None else {'archived': False}


def install(app, store, actor, orca_owner):
    @app.get('/api/tasks/{tid}')
    def detail(tid: str, user=Depends(actor)):
        with store.db() as c:
            task = c.execute('SELECT t.*,u.name requester_name FROM tasks t JOIN users u ON u.id=t.requester_id WHERE t.id=?', (tid,)).fetchone()
            if not task:
                raise HTTPException(404, '작업을 찾을 수 없습니다.')
            room = store.room(c, task['room_id'], user['id'])
            result = task_view(task, user['id'], room['owner_id'], queue_positions(c))
            if user['id']==task['requester_id']==task['owner_id']:
                saved=json.loads(task['snapshot'])
                route=saved.get('input_route',{})
                if route:
                    result['input_route']={k:route[k] for k in ('service','account','thread') if k in route}
                if saved.get('file_kinds'):
                    result['file_kinds']=saved['file_kinds']
            original = c.execute("""SELECT linked.id AS flow_id,linked.requester_id,linked.payload,
                original.id AS message_id,original.room_id,original.seq,
                original.body AS text,CASE WHEN linked.review_task_id=t.id THEN 'reviewer' ELSE 'worker' END AS role
                FROM tasks t """+PUBLIC_REQUEST_JOIN+""" WHERE t.id=? AND t.room_id=? AND original.id IS NOT NULL""",
                (tid,task['room_id'])).fetchone()
            if original:
                result['original_request'] = {key: original[key] for key in ('message_id','room_id','seq','text','role')}
                if original['requester_id'] == task['requester_id'] == user['id']:
                    attachment = sent_history(c, original['flow_id'], user['id'], original['payload'])
                    if attachment:
                        result['history_attachment'] = attachment
            result['peer_count'] = c.execute('SELECT COUNT(*) FROM peer_feedback WHERE task_id=?',(tid,)).fetchone()[0]
            flow = c.execute("""SELECT id FROM collaborations WHERE room_id=? AND state='stopped'
                AND ? IN (worker_task_id,review_task_id)""", (task['room_id'],tid)).fetchone()
            if flow:
                result['stopped_flow_id'] = flow['id']
            link = c.execute("""SELECT l.original_id FROM collaboration_corrections l
                JOIN collaborations f ON f.id=l.replacement_id WHERE f.room_id=? AND f.worker_task_id=?""",
                (task['room_id'],tid)).fetchone()
            if link:
                result['corrects_flow_id'] = link['original_id']
            return result

    @app.get('/api/rooms/{rid}/tasks')
    def history(rid: str, q: str = Query(default='', max_length=200),
                state: str = Query(default='', max_length=30),
                before: str = Query(default='', max_length=64),
                limit: int = Query(default=40, ge=1, le=100), user=Depends(actor)):
        if state not in ('', 'queued', 'running', 'active', 'approval', 'held', 'attention', 'stop_requested', 'completed',
                         'stopped', 'failed', 'interrupted', 'detached'):
            raise HTTPException(422, '작업 상태를 확인하세요.')
        with store.db() as c:
            room = store.room(c, rid, user['id'])
            clauses, args = ['t.room_id=?'], [rid]
            extra=join=''
            if q:
                join=PUBLIC_REQUEST_JOIN
                extra=',original.body AS request_body,linked.review_task_id=t.id AS is_review'
                clauses.append("""(instr(lower(t.title),lower(?))>0
                    OR instr(lower(original.body),lower(?))>0
                    OR (json_type(t.result,'$.text')='text'
                        AND instr(lower(json_extract(t.result,'$.text')),lower(?))>0))""")
                args.extend((q,q,q))
                pattern=re.compile(re.escape(q),re.IGNORECASE|re.ASCII)
            # The archive filters match the same owner and lifetime as room.approvals.
            # Keep 'running' as the raw provider state for existing clients.
            if state in ('active','approval','held','attention'):
                waiting = """(t.state='running' AND EXISTS(
                    SELECT 1 FROM provider_approvals p WHERE p.task_id=t.id AND p.owner_id=?
                    AND p.status='pending' AND p.expires>?))"""
                held = """EXISTS(SELECT 1 FROM collaborations f WHERE f.room_id=t.room_id
                    AND f.state IN ('held','blocked') AND t.id=COALESCE(f.review_task_id,f.worker_task_id))"""
                if state=='attention':
                    clauses.append(f"({waiting} OR {held} OR t.state IN ('failed','interrupted','detached'))")
                else:
                    clauses.append(waiting if state=='approval' else 'NOT '+waiting)
                args.extend((user['id'],time.time()))
                if state=='held':
                    clauses.append(held)
                elif state=='active':
                    clauses.extend(("t.state='running'", 'NOT '+held))
            elif state:
                clauses.append('t.state=?')
                args.append(state)
            if before:
                cursor = c.execute('SELECT created,id FROM tasks WHERE room_id=? AND id=?', (rid, before)).fetchone()
                if not cursor:
                    raise HTTPException(409, '기록 커서가 유효하지 않습니다. 처음부터 다시 조회하세요.')
                clauses.append('(t.created<? OR (t.created=? AND t.id<?))')
                args.extend((cursor['created'], cursor['created'], cursor['id']))
            rows = c.execute('SELECT t.*,u.name requester_name'+extra+' FROM tasks t JOIN users u ON u.id=t.requester_id '+join+' WHERE '
                             + ' AND '.join(clauses) + ' ORDER BY t.created DESC,t.id DESC LIMIT ?', args + [limit + 1]).fetchall()
            positions = queue_positions(c)
            tasks=[]
            for row in rows[:limit]:
                task=task_view(row, user['id'], room['owner_id'], positions)
                if q:
                    task['search_hit']=public_match(task,task.pop('request_body'),task.pop('is_review'),pattern)
                tasks.append(task)
        return {'room_id': rid, 'owner_id': user['id'], 'tasks': tasks, 'query': q, 'state': state,
                'before': before, 'has_more': len(rows) > limit,
                'next_cursor': tasks[-1]['id'] if len(rows) > limit else ''}

    @app.post('/api/rooms/{rid}/tasks/search')
    def search(rid: str, body: ArchiveSearch, user=Depends(actor)):
        return history(rid,body.q,body.state,body.before,body.limit,user)

    @app.post('/api/tasks/{tid}/recover')
    def recover(tid: str, user=Depends(actor)):
        # Same lock order as tick: a stopped collector must finish before reattachment.
        with store.orca_guard, store.db(True) as c:
            task = c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
            if not task:
                raise HTTPException(404, '작업을 찾을 수 없습니다.')
            room = store.room(c, task['room_id'], user['id'])
            if user['id'] not in (task['requester_id'], task['owner_id'], room['owner_id']):
                raise HTTPException(403, '요청자·소유자·방 관리자만 결과 수신을 재개할 수 있습니다.')
            result = json.loads(task['result'])
            codex = result.get('engine') == 'codex'
            if json.loads(json.loads(task['snapshot'])['binding']).get('owner_only') and user['id'] != task['owner_id']:
                raise HTTPException(403, '대화 소유자만 결과를 복구할 수 있습니다.')
            if codex:
                if user['id'] != task['owner_id']:
                    raise HTTPException(403, 'Codex 연결 소유자만 결과를 복구할 수 있습니다.')
                binding = json.loads(json.loads(task['snapshot'])['binding'])
                target = store.connections.target(c, binding.get('target_id'), user['id'])
                if target['external_id'] != result.get('thread_id') or target['connection_id'] != binding.get('connection_id'):
                    raise HTTPException(409, '저장된 실행 대화와 현재 연결이 일치하지 않습니다.')
            else:
                owner = c.execute('SELECT username FROM users WHERE id=?', (task['owner_id'],)).fetchone()
                if not orca_owner or not owner or owner['username'] != orca_owner:
                    raise HTTPException(409, '현재 서버의 Orca 연결 소유자를 확인하세요.')
            if task['state'] == 'completed' and result.get('recovery_count'):
                return {'id': tid, 'state': 'completed', 'resent': False}
            if task['state'] == 'running' and result.get('recovery_count') and result.get('phase') in ('waiting', 'recovering'):
                return {'id': tid, 'state': 'running', 'resent': False}
            if not recoverable(task):
                raise HTTPException(409, '복구할 실행 접수증이 없습니다. 자동 재전송하지 않습니다.')
            lane = execution_key(task)
            for row in c.execute("SELECT * FROM tasks WHERE state IN ('running','stop_requested') OR id=?", (tid,)):
                if row['id'] != tid and (execution_key(row) == lane or row['agent_id'] == task['agent_id']):
                    raise HTTPException(409, '같은 실행 대화의 작업이 끝난 뒤 결과 수신을 재개하세요.')
            for job_id, thread in store.orca_jobs.items():
                if thread.is_alive():
                    row = c.execute('SELECT * FROM tasks WHERE id=?', (job_id,)).fetchone()
                    if row and (execution_key(row) == lane or row['agent_id'] == task['agent_id']):
                        raise HTTPException(409, '이전 결과 수신이 종료되는 중입니다. 잠시 후 다시 시도하세요.')
            result.update(phase='recovering' if codex else 'waiting', observation_started=time.time(),
                          recovery_count=result.get('recovery_count', 0) + 1)
            result.pop('reason', None)
            c.execute("UPDATE tasks SET state='running',ended=NULL,updated=?,result=? WHERE id=?",
                      (time.time(), json.dumps(result, ensure_ascii=False), tid))
            store.audit(c, task['room_id'], user['id'], 'task.recovery_requested', tid)
        return {'id': tid, 'state': 'running', 'resent': False}
