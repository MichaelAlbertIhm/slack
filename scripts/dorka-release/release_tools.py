"""Offline release verification and consistent SQLite backup for user activation."""
import argparse
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3

def verify(root):
    root=Path(root).resolve();manifest=json.loads((root/'manifest.json').read_text(encoding='utf-8'))
    for name,digest in manifest.items():
        path=(root/name).resolve()
        if not path.is_relative_to(root) or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest()!=digest:
            raise ValueError('Release file mismatch: '+name)
    release=json.loads((root/'release.json').read_text(encoding='utf-8'))
    if hashlib.sha256(json.dumps(manifest,sort_keys=True).encode()).hexdigest()!=release['content_sha256']:
        raise ValueError('Release manifest mismatch')
    print('Release verified:',release['release'])

def backup(data,destination):
    data=Path(data).resolve();data.mkdir(parents=True,exist_ok=True)
    import msvcrt
    with (data/'instance.lock').open('a+b') as lock:
        lock.seek(0)
        try:msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:raise RuntimeError('Dorka native/web host is already using this data. Close it before activation.') from None
        db=data/'cowork.sqlite3'
        if not db.exists():return
        destination=Path(destination);destination.parent.mkdir(parents=True,exist_ok=True)
        if destination.exists():raise ValueError('Backup already exists; choose a new name')
        with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as source,closing(sqlite3.connect(destination)) as target:
            source.backup(target)
            if target.execute('PRAGMA integrity_check').fetchone()[0]!='ok':raise ValueError('Backup integrity failed')
        print('Database backup verified')

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('action',choices=['verify','backup']);p.add_argument('source');p.add_argument('destination',nargs='?');a=p.parse_args()
    if a.action=='verify':verify(a.source)
    else:backup(a.source,a.destination)
