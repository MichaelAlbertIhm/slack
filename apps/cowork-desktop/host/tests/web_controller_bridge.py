"""Test-only stdio bridge: actual HTTP middleware/domain/SQLite, no listening server."""
import json
import sys
from pathlib import Path
sys.stdin.reconfigure(encoding='utf-8', errors='strict')
sys.stdout.reconfigure(encoding='utf-8', errors='strict')
sys.path.insert(0, str(Path(__file__).parents[1]))
from fastapi.testclient import TestClient
from web_host import create_web_app
from test_desktop_host import VerifiedGoogle
from test_connections import FreshRPC

origin = 'http://127.0.0.1:14630'
app = create_web_app(sys.argv[1], sys.argv[1], worker=False,
                     google_factory=lambda _: VerifiedGoogle('web-controller-test'))
app.state.domain.state.store.connections.factory = FreshRPC
from test_history_import import write,codex
history_root=Path(sys.argv[1])/'history-fixture'
write(history_root/'sample.jsonl',codex())
app.state.domain.state.store.history.roots={'codex':[history_root],'claude':[]}
with TestClient(app, base_url=origin, headers={'x-dorka-request':'1', 'origin':origin}) as client:
    for line in sys.stdin:
        request = json.loads(line)
        headers = {'x-dorka-owner':request['owner']} if request.get('owner') else {}
        response = client.request(request['method'], request['path'], headers=headers,
                                  **({'json':request['body']} if 'body' in request else {}))
        print(json.dumps({'id':request['id'],'status':response.status_code,'body':response.json()}), flush=True)
