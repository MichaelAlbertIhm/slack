"""Test-only stdio bridge: actual HTTP middleware/domain/SQLite, no listening server."""
import json
import sys
from pathlib import Path
sys.stdin.reconfigure(encoding='utf-8', errors='strict')
sys.stdout.reconfigure(encoding='utf-8', errors='strict')
host = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(__file__).resolve().parents[1]
sys.path.insert(0, str(host))
from fastapi.testclient import TestClient
import web_host
assert Path(web_host.__file__).resolve().parent == host
create_web_app = web_host.create_web_app
from test_desktop_host import VerifiedGoogle
from test_connections import FreshRPC


class ApprovalRPC(FreshRPC):
    """Deterministic provider only; real dispatcher and approval persistence run."""
    def __init__(self, home, cwd):
        super().__init__(home, cwd)
        self.inputs = []
        self.decisions = []

    def request(self, method, params):
        if method != 'turn/start':
            return super().request(method, params)
        self.methods.append(method)
        self.turns += 1
        self.inputs.append(params['input'])
        turn = f'turn-{self.turns}'
        self.stream.put({'id': self.turns, 'method': 'item/commandExecution/requestApproval',
                         'params': {'turnId': turn, 'command': ['echo', 'fixture-only']}})
        return {'turn': {'id': turn}}

    def send(self, packet):
        self.decisions.append(packet)
        assert packet['result']['decision'] == 'accept'
        turn = f'turn-{packet["id"]}'
        self.stream.put({'method': 'item/completed', 'params': {'turnId': turn,
            'item': {'type': 'agentMessage', 'id': turn, 'text': 'Approved fixture response'}}})
        self.stream.put({'method': 'turn/completed', 'params': {'turn': {'id': turn, 'status': 'completed'}}})

origin = 'http://127.0.0.1:14630'
app = create_web_app(sys.argv[1], sys.argv[1], worker=False,
                     google_factory=lambda _: VerifiedGoogle('web-controller-test'))
store = app.state.domain.state.store
store.connections.factory = ApprovalRPC

# Exercise the same JSON and SSE parsers without accessing a user's model.
def local_reply(row, method, path, body=None, consume=None):
    assert row['base_url']=='http://127.0.0.1:1/v1'
    if path=='/models':
        return {'data':[{'id':'bridge-small'},{'id':'bridge-large'}]}
    assert path=='/chat/completions' and body['model']=='bridge-small'
    if not consume:
        return {'choices':[{'message':{'content':'OK'}}]}
    class Stream:
        def iter_content(self, chunk_size):
            data={'choices':[{'delta':{'content':'로컬 응답'},'finish_reason':'stop'}],
                  'usage':{'prompt_tokens':11,'completion_tokens':7,'total_tokens':18}}
            raw=('data: '+json.dumps(data,ensure_ascii=False)+'\r\n\r\ndata: [DONE]\n\n').encode()
            split=raw.index('로'.encode())+1
            yield raw[:split]
            yield raw[split:]
    return consume(Stream())
store.local_api.call=local_reply
from test_history_import import write,codex
history_root=Path(sys.argv[1])/'history-fixture'
write(history_root/'sample.jsonl',codex())
app.state.domain.state.store.history.roots={'codex':[history_root],'claude':[]}
with TestClient(app, base_url=origin, headers={'x-dorka-request':'1', 'origin':origin}) as client:
    for line in sys.stdin:
        request = json.loads(line)
        # Test runner control through stdio only; never an application API route.
        if request['method'] == '$TICK':
            store.tick()
            print(json.dumps({'id': request['id'], 'status': 200, 'body': {
                'providers': [{'turns': rpc.turns, 'decisions': rpc.decisions, 'inputs': rpc.inputs}
                              for rpc in store.connections.runtimes.values()]}}), flush=True)
            continue
        headers = {'x-dorka-owner':request['owner']} if request.get('owner') else {}
        response = client.request(request['method'], request['path'], headers=headers,
                                  **({'json':request['body']} if 'body' in request else {}))
        print(json.dumps({'id':request['id'],'status':response.status_code,'body':response.json()}), flush=True)
