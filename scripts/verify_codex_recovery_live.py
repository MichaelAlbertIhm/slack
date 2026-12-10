"""Real Codex inference with a deliberately lost terminal notification.

Uses the existing CLI login in a fresh thread. Each phase is a different host
process; the recovery phase may only read the saved thread/turn. No keys copied.
"""
import argparse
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
from codex_direct import CodexRPC, ProviderError
from fastapi.testclient import TestClient


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')


def phase(args):
    output = args.output.resolve()
    manifest = json.loads((output / 'request.json').read_text(encoding='utf-8'))
    def log(value):
        with (output / 'transport.jsonl').open('a', encoding='utf-8') as file:
            file.write(json.dumps({'pid': os.getpid(), **value}) + '\n')
    class ObservedRPC(CodexRPC):
        def request(self, method, params, timeout=12):
            log({'method': method})
            return super().request(method, params, timeout)
        def subscribe(self, thread):
            stream = super().subscribe(thread)
            if args.phase != 'send':
                return stream
            class LostCompletion:
                def get(self, *a, **kw):
                    packet = stream.get(*a, **kw)
                    if packet.get('method') == 'turn/completed':
                        log({'fault': 'terminal_notification_lost', 'provider_status': packet['params']['turn']['status']})
                        raise ProviderError('검증용 완료 알림 유실 주입')
                    return packet
                def get_nowait(self):
                    return self.get(block=False)
            return LostCompletion()
    app = create_app(output / 'data', worker=False, invite='codex-recovery-test')
    app.state.store.connections.factory = ObservedRPC
    with TestClient(app, headers={'x-cowork-request': '1'}) as client:
        def call(method, path, body=None):
            response = client.request(method, path, json=body)
            assert response.status_code == 200, (path, response.text)
            return response.json()
        if args.phase == 'send':
            call('POST', '/api/register', {'username': 'codexrecovery', 'name': 'Codex 복구 검증',
                 'password': 'isolated-test-only-password', 'invite': 'codex-recovery-test'})
            cid = call('POST', '/api/connections', {'name': '기존 CLI 로그인 검증', 'mode': 'existing',
                'cwd': str(output / 'workspace')})['id']
            target = call('POST', f'/api/connections/{cid}/targets')['id']
            aid = call('POST', '/api/agents', {'name': '실제 Codex 검증', 'role': '한 줄 응답'})['id']
            call('PUT', f'/api/agents/{aid}/binding', {'provider': 'codex', 'connection_id': cid,
                'target_id': target, 'revision': 1})
            rid = call('POST', '/api/rooms', {'name': 'Codex 실제 결과 복구', 'agents': [aid]})['id']
            room = call('GET', f'/api/rooms/{rid}')
            tid = call('POST', f'/api/rooms/{rid}/tasks', {'agent_id': aid, 'object_id': room['objects'][0]['id'],
                'title': '완료 알림 유실 복구', 'text': '도구 실행, 파일 변경, 검색, 외부 메시지 없이 다음 한 줄만 정확히 답하세요.\n' + manifest['expected'],
                'client_id': manifest['client_id']})['id']
            save(output / 'task.json', {'id': tid, 'room_id': rid})
        else:
            call('POST', '/api/login', {'username': 'codexrecovery', 'password': 'isolated-test-only-password'})
            tid = json.loads((output / 'task.json').read_text())['id']
            assert call('GET', f'/api/tasks/{tid}')['can_recover']
            call('POST', f'/api/tasks/{tid}/recover')
        app.state.store.tick()
        deadline = time.monotonic() + 150
        while time.monotonic() < deadline:
            row = call('GET', f'/api/tasks/{tid}')
            save(output / f'{args.phase}-observed.json', row)
            if row['state'] not in ('running', 'queued'):
                break
            time.sleep(.25)
        for job in list(app.state.store.orca_jobs.values()):
            job.join(15)
            assert not job.is_alive()
        if args.phase == 'send':
            assert row['state'] == 'failed' and row['can_recover'], row
            assert row['result']['reason'] == '검증용 완료 알림 유실 주입'
        else:
            assert row['state'] == 'completed' and row['result']['text'].strip() == manifest['expected'], row
            assert row['result']['recovery_mode'] == 'saved_turn_read_only'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--phase', choices=['send', 'recover'])
    args = parser.parse_args()
    if args.phase:
        return phase(args)
    (args.output / 'workspace').mkdir(parents=True, exist_ok=True)
    assert not (args.output / 'request.json').exists(), 'Never blindly repeat an existing live probe'
    manifest = {'expected': 'DORKA_CODEX_RECOVER_' + uuid4().hex[:12].upper(), 'client_id': 'live-' + uuid4().hex}
    save(args.output / 'request.json', manifest)
    for part in ('send', 'recover'):
        run = subprocess.run([sys.executable, '-u', __file__, '--output', str(args.output), '--phase', part],
            capture_output=True, text=True, encoding='utf-8', timeout=180,
            creationflags=0x08000000 if os.name == 'nt' else 0)
        (args.output / f'{part}-stderr.log').write_text(run.stderr, encoding='utf-8')
        assert run.returncode == 0, run.stderr[-2000:]
    records = [json.loads(line) for line in (args.output / 'transport.jsonl').read_text().splitlines()]
    assert sum(r.get('method') == 'turn/start' for r in records) == 1
    assert sum(r.get('method') == 'thread/resume' for r in records) == 0
    assert any(r.get('fault') and r['provider_status'] == 'completed' for r in records)
    assert len({r['pid'] for r in records}) == 2
    result = {'passed': True, 'turn_start_count': 1, 'thread_resume_count': 0,
        'real_provider': True, 'fault_injected': 'terminal_notification_lost', 'process_restart': True,
        'expected': manifest['expected']}
    save(args.output / 'verified.json', result)
    print(json.dumps(result))


if __name__ == '__main__':
    main()
