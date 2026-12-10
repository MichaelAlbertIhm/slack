"""Verify attention routing and in-memory connection drafts with isolated native fixtures."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3

from PIL import Image

parser=argparse.ArgumentParser()
parser.add_argument('evidence',type=Path)
parser.add_argument('--package',type=Path,required=True)
parser.add_argument('--case', action='append', choices=['wide-final','small-final','packaged-small'])
args=parser.parse_args()
root=args.evidence.resolve()
cases=[(name,size) for name,size in [('wide-final',(1360,900)),('small-final',(1024,768)),('packaged-small',(1024,768))] if not args.case or name in args.case]
for name,size in cases:
    folder=root/name
    raw=(folder/'result.json').read_text(encoding='utf-8')
    assert 'fixture-unsaved-secret' not in raw
    data=json.loads(raw)
    assert data['smoke_stage']==117,(name,data['smoke_stage'])
    assert data['authenticated'] and data['online']
    assert not (folder/'stderr.log').read_text(encoding='utf-8').strip()
    events={r['event']:r for r in data['trace']}
    assert events['attention_approval_denied']['synthetic'] is True
    assert all(events['connection_drafts_restored']['result'].values())
    for stage in [110,111,112,114,115,116,117]:
        with Image.open(folder/f'native-stage-{stage}.png') as image:
            assert image.size==size,(name,stage,image.size)
    db=folder/'workroom-fixture-data/cowork.sqlite3'
    with sqlite3.connect(f'{db.as_uri()}?mode=ro',uri=True) as c:
        assert c.execute("SELECT status FROM provider_approvals WHERE id='aabbccddeeff00112233445566778899'").fetchone()[0]=='deny'
        assert c.execute("SELECT count(*) FROM provider_events WHERE kind='approval.deny'").fetchone()[0]==1
        saved=c.execute('SELECT name,base_url FROM local_api_connections').fetchone()
        assert saved[0]!='보존할 연결 이름' and saved[1]!='http://127.0.0.1:23456/v1'
manifest=json.loads((args.package/'manifest.json').read_text(encoding='utf-8'))
for name,digest in manifest.items():
    assert hashlib.sha256((args.package/name).read_bytes()).hexdigest()==digest,name
result={'passed':True,'cases':len(cases),'native_max_stage':117,'approval_boundary':'synthetic provider',
    'api_drafts':'memory only; not persisted without save','physical_input_tested':False,
    'goal_complete':False,'package_files':len(manifest),'binary_sha256':manifest['cowork-desktop.exe']}
(root/'verified.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps(result))
