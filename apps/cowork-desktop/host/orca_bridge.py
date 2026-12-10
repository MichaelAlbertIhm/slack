"""Local Orca CLI transport. Never retries a send after an uncertain receipt."""
import json
import os
from pathlib import Path
import shutil
import subprocess


class OrcaError(RuntimeError):
    pass


class OrcaBridge:
    def __init__(self, executable=None):
        installed = Path(os.environ.get('LOCALAPPDATA', '')) / 'Programs/orca/resources/bin/orca.exe'
        self.executable = executable or os.environ.get('COWORK_ORCA_EXE') or (str(installed) if installed.is_file() else shutil.which('orca'))

    def call(self, *args):
        if not self.executable:
            raise OrcaError('Orca CLI를 찾지 못했습니다. Orca를 설치하고 실행해 주세요.')
        command = [self.executable, *args, '--environment', 'local', '--json']
        if os.name == 'nt' and len(subprocess.list2cmdline(command).encode('utf-16-le')) // 2 >= 32000:
            raise OrcaError('Windows 전송 길이 제한을 초과했습니다. 요청 내용을 줄여 주세요. 전송하지 않았습니다.')
        try:
            proc = subprocess.run(command,
                                  capture_output=True, text=True, encoding='utf-8', errors='replace',
                                  timeout=8, shell=False,
                                  creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
            envelope = json.loads(proc.stdout)
        except (OSError, subprocess.TimeoutExpired, ValueError) as exc:
            raise OrcaError('Orca 응답을 확인하지 못했습니다. 전송은 자동 재시도하지 않습니다.') from exc
        if not envelope.get('ok'):
            error = envelope.get('error', {})
            raise OrcaError(f"Orca: {error.get('code', 'unavailable')}")
        return envelope['result']

    def sessions(self):
        result = self.call('agent', 'list')
        return [{k: a.get(k) for k in ('orcaSessionId', 'title', 'agent', 'state', 'workspace')}
                for a in result.get('agents', []) if a.get('kind') == 'chat']

    def send(self, session, prompt):
        result = self.call('agent', 'send', 'orca_session_id:' + session, '--text', prompt)
        if result.get('status') != 'accepted':
            raise OrcaError('Orca가 요청을 수락하지 않았습니다: ' + str(result.get('code', 'refused')))
        request = result.get('receipt', {}).get('requestId') or result.get('requestId')
        if not request:
            raise OrcaError('Orca 전송 영수증에 requestId가 없습니다. 중복 방지를 위해 재전송하지 않습니다.')
        return request

    def wait(self, request):
        return self.call('agent', 'wait', request, '--timeout', '1')

    def reply(self, session, prompt, allow_empty=False):
        result = self.call('agent', 'read', 'orca_session_id:' + session, '--limit', '100')
        entries = result.get('entries', [])
        matches = [i for i, entry in enumerate(entries) if entry.get('role') == 'user' and entry.get('text') == prompt]
        if len(matches) != 1:
            raise OrcaError('이 작업에 해당하는 원문을 Orca 기록에서 확인하지 못했습니다.')
        replies = []
        for entry in entries[matches[0] + 1:]:
            if entry.get('role') == 'user':
                break
            if entry.get('role') == 'assistant' and entry.get('kind') == 'message' and entry.get('text'):
                replies.append(entry['text'])
        if not replies and not allow_empty:
            raise OrcaError('작업은 끝났지만 해당 요청의 응답 본문을 확인하지 못했습니다.')
        return '\n\n'.join(replies)

    def progress(self, session, prompt):
        return self.reply(session,prompt,allow_empty=True)


def task_prompt(task):
    snapshot = json.loads(task['snapshot'])
    spec = json.loads(snapshot['spec'])
    from agent_skills import instructions
    shared_skills = instructions(snapshot.get('skill_config',{}))
    return (f"[Cowork task {task['id']}]\n"
            f"역할: {snapshot['name']} / {snapshot['role']}\n"
            f"페르소나: {spec.get('persona', '')}\n"
            f"특화 스킬 설명: {', '.join(spec.get('skills', []))}\n"
            f"공통 및 추가 스킬 지침 (런타임 권한을 부여하지 않음):\n{shared_skills}\n"
            f"지속 컨텍스트: {spec.get('context', '')}\n\n"
            f"요청: {task['title']}\n{task['body']}")
