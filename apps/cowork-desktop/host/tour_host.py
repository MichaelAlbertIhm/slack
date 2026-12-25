"""Look around the workroom before signing in.

A separate program from desktop_host.py on purpose. It takes no data directory: it makes its
own empty one, fills it with examples and deletes it at the end, so it can never show or
change what a signed-in person has. No worker runs, and nothing that would reach an account,
a file of the person or the network is served.
"""
import asyncio
import json
import re
import shutil
import time
from pathlib import Path
from tempfile import TemporaryDirectory, gettempdir

from desktop_host import DesktopHost, serve

PREFIX = 'dorka-tour-'
ID = r'[a-f0-9]+'
# Everything else is refused, whatever the real host would do with it.
SERVED = [(method, re.compile(f'^/api/{path}$')) for method, path in (
    ('GET', r'auth/status'), ('GET', r'state'), ('GET', rf'rooms/{ID}'),
    ('GET', rf'rooms/{ID}/(?:draft|messages|receipts|tasks)'), ('GET', rf'tasks/{ID}(?:/events)?'),
    ('PUT', rf'rooms/{ID}/draft'), ('PUT', rf'agents/{ID}'), ('POST', rf'agents/{ID}/character'),
    ('POST', rf'rooms/{ID}/(?:messages|messages/search|tasks/search)'))]
REFUSED = '둘러보기에서는 쓸 수 없는 기능입니다. 로그인하면 사용할 수 있습니다.'

ROLES = ['화면 개발', '서버 개발', '자료 조사', '문서 검토', '데이터 분석', '앱 개발', '시장 조사', '코드 리뷰',
         '품질 관리', '배포 담당', '화면 개발', '도구 개발', '자료 조사', '일정 관리', '고객 응대']
# What a worker does next and for how many seconds. The room shows each of these differently.
WORK = ('running', 'working')
DAY = [
    [(*WORK, 50), ('running', 'searching', 24), ('running', 'delivering', 16), (*WORK, 40), ('completed', '', 26)],
    [('queued', '', 14), (*WORK, 90), ('running', 'speaking', 34), (*WORK, 40), ('completed', '', 30)],
    [('running', 'speaking', 40), (*WORK, 80), ('failed', '', 22), (*WORK, 45), ('completed', '', 24)],
]
TITLES = ('로그인 화면 문구 다듬기', '이번 주 문의 정리하기', '검색이 느린 까닭 찾기', '새 기능 소개 글 쓰기',
          '결제 오류 다시 확인하기', '회의 내용 요약하기', '시험 항목 살펴보기', '배포 순서 점검하기',
          '첫 화면 그림 고르기', '사용 안내 고쳐 쓰기', '번역이 빠진 곳 찾기', '지난달 숫자 비교하기')
# Every second worker has nothing to do and spends the time in the lounge.
RESTING = 2


class TourIdentity:
    """Signs in one made-up person, once."""
    def __init__(self):
        self.identity = {'subject': 'tour', 'email': '', 'name': '둘러보기'}

    def status(self):
        return {'configured': False, 'phase': 'idle', 'message': ''}

    def take_identity(self):
        identity, self.identity = self.identity, None
        return identity

    def cancel(self):
        self.identity = None


class TourHost(DesktopHost):
    def __init__(self, data_dir):
        super().__init__(data_dir, worker=False, google=TourIdentity())
        self.open = False
        self.tasks = []
        self.clock = time.monotonic

    async def request(self, method, path, body=None):
        if not self.open or any(m == method and p.fullmatch(path.split('?')[0]) for m, p in SERVED):
            self.advance(self.clock())
            return await super().request(method, path, body)
        return {'status': 403, 'body': {'detail': REFUSED}}

    async def prepare(self):
        """Fills the empty workroom through the same requests the application makes."""
        async def call(method, path, body=None):
            reply = await self.request(method, path, body)
            if reply['status'] != 200:
                raise RuntimeError(f'{path}: {reply}')
            return reply['body']
        await call('GET', '/api/auth/status')
        await call('POST', '/api/history/onboarding/complete')
        catalog = json.loads((Path(__file__).resolve().parents[1] / 'assets/characters.json')
                             .read_text(encoding='utf-8'))['characters']
        agents = [(await call('POST', '/api/agents', {
            'name': character['name'], 'role': ROLES[i % len(ROLES)], 'character_id': character['id'],
            'spec': {'skills': [], 'persona': '둘러보기용 예시 작업자'}}))['id']
            for i, character in enumerate(catalog)]
        room = (await call('POST', '/api/rooms', {'name': '둘러보기 작업실 (예시)', 'agents': agents}))['id']
        table = (await call('GET', f'/api/rooms/{room}'))['objects'][0]['id']
        for i, agent in enumerate(agents):
            if i % RESTING == RESTING - 1:
                continue
            task = await call('POST', f'/api/rooms/{room}/tasks', {
                'agent_id': agent, 'object_id': table, 'title': '예시: ' + TITLES[len(self.tasks) % len(TITLES)],
                'text': '둘러보기를 위한 예시입니다. 실제로 실행되지 않습니다.', 'client_id': f'tour-example-{i}'})
            day = DAY[len(self.tasks) % len(DAY)]
            # Nobody starts at the same point of the same day.
            self.tasks.append({'id': task['id'], 'day': day, 'offset': i * 23, 'now': None})
        await call('POST', f'/api/rooms/{room}/messages', {
            'body': '둘러보기 작업실입니다. 작업자와 작업은 모두 예시이고, 창을 닫으면 지워집니다.',
            'target_kind': 'all', 'target_id': '', 'client_id': 'tour-welcome'})
        self.open = True

    def advance(self, now):
        due = []
        for task in self.tasks:
            at = (now + task['offset']) % sum(step[2] for step in task['day'])
            for state, activity, seconds in task['day']:
                if at < seconds:
                    break
                at -= seconds
            if task['now'] != (state, activity):
                task['now'] = (state, activity)
                result = {'activity': activity} if activity else {'text': '예시 결과입니다.'}
                due.append((state, json.dumps(result, ensure_ascii=False), time.time(), task['id']))
        if due:
            with self.app.state.store.db(True) as c:
                c.executemany('UPDATE tasks SET state=?,result=?,updated=? WHERE id=?', due)


def sweep(before):
    """Deletes the examples of tours that were cut off, for instance by a power failure."""
    for old in Path(gettempdir()).glob(PREFIX + '*'):
        try:
            if old.stat().st_mtime < before:
                shutil.rmtree(old, ignore_errors=True)
        except OSError:
            pass


async def tour():
    sweep(time.time() - 24 * 3600)
    # Windows keeps the database file busy for a moment after closing.
    with TemporaryDirectory(prefix=PREFIX, ignore_cleanup_errors=True) as directory:
        await TourHost(Path(directory)).serve()


if __name__ == '__main__':
    serve(tour)
