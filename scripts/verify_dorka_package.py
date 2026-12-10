"""Check the assembled production package in-process without a listener or login bypass."""
import argparse
from contextlib import closing
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import sys
import tempfile

p=argparse.ArgumentParser();p.add_argument('--package',type=Path,required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--existing-data',type=Path)
a=p.parse_args();package=a.package.resolve()
sys.path.insert(0,str(package));from release_tools import verify
verify(package)
sys.path.insert(0,str(package/'host'))
from fastapi.testclient import TestClient
from web_host import create_web_app

with tempfile.TemporaryDirectory(prefix='dorka-package-check-') as directory:
    data=Path(directory)
    preserved={};source_hash=None
    if a.existing_data:
        source=a.existing_data.resolve()/'cowork.sqlite3'
        source_hash=hashlib.sha256(source.read_bytes()).hexdigest()
        with closing(sqlite3.connect(source.as_uri()+'?mode=ro',uri=True)) as original,closing(sqlite3.connect(data/'cowork.sqlite3')) as copied:
            original.backup(copied)
            for name in ('users','rooms','agents','messages','tasks','composer_drafts','local_api_connections'):
                if copied.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(name,)).fetchone():
                    preserved[name]=copied.execute('SELECT count(*) FROM '+name).fetchone()[0]
    app=create_web_app(data,package/'web',worker=False)
    with TestClient(app,base_url='http://127.0.0.1:14630',headers={'x-dorka-request':'1'}) as client:
        assert client.get('/healthz').json()['app']=='dorka-mvp'
        html=client.get('/');assert html.status_code==200
        assets=re.findall(r'(?:src|href)="(/[^"]+)"',html.text)
        assert '/dorka.js' in assets and '/dorka-web-design.css' in assets
        for asset in assets:assert client.get(asset).status_code==200,asset
        assert not client.get('/api/auth/status').json()['authenticated']
        assert client.get('/api/state').status_code==401
        assert client.get('/cowork.sqlite3').status_code==404
        with app.state.domain.state.store.db() as c:
            assert c.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
            for name,count in preserved.items():assert c.execute('SELECT count(*) FROM '+name).fetchone()[0]==count,name
    if a.existing_data:assert hashlib.sha256(source.read_bytes()).hexdigest()==source_hash,'Source DB changed during read-only qualification'
result={'passed':True,'release':json.loads((package/'release.json').read_text())['release'],
        'signed_out_gate':True,'assets':assets,'existing_database_clone_preserved':bool(a.existing_data),
        'source_database_unchanged':bool(a.existing_data),'listener_started':False,'real_browser_login':False,'real_provider_run':False}
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(result,indent=2),encoding='utf-8');print(json.dumps(result))
