"""Check the assembled production package in-process without a listener or login bypass."""
import argparse
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import tempfile

from dorka_qualification import CONNECTION_ROUTES, ROUTES, check_room_refresh, snapshot, check_snapshot, check_routes, check_web, require
sys.dont_write_bytecode=True

p=argparse.ArgumentParser();p.add_argument('--package',type=Path,required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--existing-data',type=Path)
p.add_argument('--built-web',type=Path,help='Compare packaged HTML, JS and CSS with this clean build')
a=p.parse_args();package=a.package.resolve()
sys.path.insert(0,str(package));from release_tools import verify
verify(package)
sys.path.insert(0,str(package/'host'))
from fastapi.testclient import TestClient
from web_host import create_web_app
from desktop_host import DesktopHost, ROUTES as allowed
from app import create_app

check_room_refresh(create_app,TestClient,DesktopHost)

with tempfile.TemporaryDirectory(prefix='dorka-package-check-') as directory:
    data=Path(directory)
    preserved={};source_hash=None
    if a.existing_data:
        source=a.existing_data.resolve()/'cowork.sqlite3'
        source_hash=hashlib.sha256(source.read_bytes()).hexdigest()
        with closing(sqlite3.connect(source.as_uri()+'?mode=ro',uri=True)) as original,closing(sqlite3.connect(data/'cowork.sqlite3')) as copied:
            original.backup(copied)
            preserved=snapshot(copied)
    for _ in range(2):
        app=create_web_app(data,package/'web',worker=False)
        with TestClient(app,base_url='http://127.0.0.1:14630',headers={'x-dorka-request':'1'}) as client:
            require(client.get('/healthz').json()['app']=='dorka-mvp','Host not ready')
            assets=check_web(client,a.built_web)
            status=client.get('/api/auth/status')
            require(status.status_code==200 and status.json()['authenticated'] is False,'Unexpected session')
            check_routes(client,app.state.domain,allowed)
            require(client.get('/cowork.sqlite3').status_code==404,'Unexpected database route')
        with app.state.domain.state.store.db() as c:
            require(c.execute('PRAGMA integrity_check').fetchone()[0]=='ok','Integrity check failed')
            require(c.execute('PRAGMA foreign_key_check').fetchone() is None,'Foreign key check failed')
            check_snapshot(c,preserved)
    if a.existing_data:
        require(hashlib.sha256(source.read_bytes()).hexdigest()==source_hash,'Source DB changed during read-only qualification')
meta=json.loads((package/'release.json').read_text(encoding='utf-8'))
require(meta['release']=='mvp-'+meta['content_sha256'][:12],'Release identifier mismatch')
result={'passed':True,'release':meta['release'],'source_commit':meta['source_commit'],'source_dirty':meta['source_dirty'],
        'content_sha256':meta['content_sha256'],'synthetic_refresh_verified':True,
        'signed_out_gate':True,'gated_routes':len(ROUTES),'boots':2,'built_web_equal':bool(a.built_web),
        'desktop_signed_out_connection_routes':len(CONNECTION_ROUTES),
        'compared_tables':sorted(preserved),'viewport':True,'assets':assets,'existing_database_clone_preserved':bool(a.existing_data),
        'source_database_unchanged':bool(a.existing_data),'listener_started':False,'real_browser_login':False,'real_provider_run':False}
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(result,indent=2),encoding='utf-8');print(json.dumps(result))
