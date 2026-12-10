"""Explicit live probe: one prompt, detach, host process restart, receipt-only recovery.

Requires a separately created Orca chat. Evidence directories cannot be reused for sends.
Only the Dorka identity is a test identity; Orca transport and inference are real.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'apps/cowork-desktop/host'))
from app import create_app
from orca_bridge import OrcaBridge
from fastapi.testclient import TestClient


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')


def phase(args):
    output = args.output.resolve()
    manifest = json.loads((output / 'request.json').read_text(encoding='utf-8'))
    class ObservedOrca(OrcaBridge):
        def call(self, *command):
            record = {'pid': os.getpid(), 'command': list(command[:2]), 'time': time.time()}
            try:
                value = super().call(*command)
                record.update({k: value.get(k) for k in ('status', 'outcome', 'turn', 'receipt')})
                return value
            finally:
                with (output / 'transport.jsonl').open('a', encoding='utf-8') as log:
                    log.write(json.dumps(record) + '\n')
    app = create_app(output / 'data', worker=False, invite='isolated-recovery-probe',
                     orca=ObservedOrca(), orca_owner='recoveryprobe')
    with TestClient(app, headers={'x-cowork-request': '1'}) as client:
        def call(method, path, body=None):
            response = client.request(method, path, json=body)
            assert response.status_code == 200, (path, response.status_code, response.text)
            return response.json()
        def step():
            app.state.store.tick()
            for thread in list(app.state.store.orca_jobs.values()):
                thread.join(15)
                assert not thread.is_alive(), 'Provider observation did not finish in time'
        if args.phase == 'send':
            call('POST', '/api/register', {'username': 'recoveryprobe', 'name': '격리 복구 검증',
                'password': 'isolated-test-only-password', 'invite': 'isolated-recovery-probe'})
            sessions = call('GET', '/api/orca/sessions')['sessions']
            assert any(s['orcaSessionId'] == manifest['session'] and s['state'] != 'working' for s in sessions)
            aid = call('POST', '/api/agents', {'name': '실제 복구 검증', 'role': '한 줄 응답',
                'spec': {'persona': '도구와 파일 변경 없이 요청한 한 줄만 답한다.'}})['id']
            call('PUT', f'/api/agents/{aid}/binding', {'provider': 'orca',
                'orca_session_id': manifest['session'], 'revision': 1})
            rid = call('POST', '/api/rooms', {'name': '실제 Orca 복구 검증', 'agents': [aid]})['id']
            room = call('GET', f'/api/rooms/{rid}')
            tid = call('POST', f'/api/rooms/{rid}/tasks', {'agent_id': aid,
                'object_id': room['objects'][0]['id'], 'title': '접수증 복구 검증',
                'text': '파일 변경, 도구 실행, 검색, 외부 메시지 전송 없이 이 대화에 다음 한 줄만 정확히 답하세요.\n' + manifest['expected'],
                'client_id': manifest['client_id']})['id']
            save(output / 'task.json', {'id': tid, 'room_id': rid})
            step()  # Exactly one real send; do not collect the final answer yet.
            row = next(t for t in call('GET', f'/api/rooms/{rid}')['tasks'] if t['id'] == tid)
            assert row['state'] == 'running' and row['result']['request_id']
            save(output / 'accepted.json', row)
            call('POST', f'/api/tasks/{tid}/stop')
            step()
            row = next(t for t in call('GET', f'/api/rooms/{rid}')['tasks'] if t['id'] == tid)
            assert row['state'] == 'detached' and row['can_recover']
            save(output / 'detached.json', row)
            call('POST', f'/api/tasks/{tid}/recover')
            # Lifespan shutdown interrupts collection before any wait/read. The
            # second phase runs in another OS process against the same database.
            save(output / 'sender-process.json', {'pid': os.getpid(), 'task_id': tid})
        else:
            call('POST', '/api/login', {'username': 'recoveryprobe', 'password': 'isolated-test-only-password'})
            task = json.loads((output / 'task.json').read_text(encoding='utf-8'))
            tid, rid = task['id'], task['room_id']
            row = next(t for t in call('GET', f'/api/rooms/{rid}')['tasks'] if t['id'] == tid)
            assert row['state'] == 'interrupted' and row['can_recover']
            save(output / 'restarted.json', row)
            call('POST', f'/api/tasks/{tid}/recover')
            deadline = time.monotonic() + 120
            while time.monotonic() < deadline:
                step()
                row = next(t for t in call('GET', f'/api/rooms/{rid}')['tasks'] if t['id'] == tid)
                save(output / 'observed.json', row)
                if row['state'] != 'running':
                    break
                time.sleep(.5)
            assert row['state'] == 'completed', row
            assert row['result']['text'].strip() == manifest['expected'], row['result']
            assert row['result']['receipt'] == {'status': 'done', 'outcome': 'success', 'turn': 'own'}
            save(output / 'receiver-process.json', {'pid': os.getpid(), 'task_id': tid})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--session')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--phase', choices=['send', 'recover'])
    args = parser.parse_args()
    if args.phase:
        phase(args)
        return
    assert args.session, 'An isolated Orca session is required'
    args.output.mkdir(parents=True, exist_ok=True)
    assert not (args.output / 'request.json').exists(), 'Existing live probe; never send again blindly'
    manifest = {'session': args.session, 'expected': 'DORKA_RECOVER_' + uuid4().hex[:12].upper(),
                'client_id': 'live-recovery-' + uuid4().hex}
    save(args.output / 'request.json', manifest)
    for part in ('send', 'recover'):
        run = subprocess.run([sys.executable, '-u', __file__, '--output', str(args.output), '--phase', part],
            capture_output=True, text=True, encoding='utf-8', timeout=180,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        (args.output / f'{part}-stderr.log').write_text(run.stderr, encoding='utf-8')
        assert run.returncode == 0, f'{part} failed; inspect saved evidence: {run.stderr[-1800:]}'
    records = [json.loads(line) for line in (args.output / 'transport.jsonl').read_text().splitlines()]
    assert sum(r['command'] == ['agent', 'send'] for r in records) == 1
    sender = json.loads((args.output / 'sender-process.json').read_text())
    receiver = json.loads((args.output / 'receiver-process.json').read_text())
    assert sender['pid'] != receiver['pid']
    result = {'passed': True, 'send_count': 1, 'process_restart': True, 'detach_verified': True,
        'expected': manifest['expected'], 'task_id': sender['task_id'], 'session_id': args.session,
        'transport_sha256': hashlib.sha256((args.output / 'transport.jsonl').read_bytes()).hexdigest()}
    save(args.output / 'verified.json', result)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()
