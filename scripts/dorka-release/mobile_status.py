"""Read-only comparison of a direct Tailnet site's public UI with this build."""
from datetime import datetime
from hashlib import sha256
from http.client import HTTPSConnection, HTTPException
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

ASSETS={'web/index.html':'/','web/dorka.js':'/dorka.js','web/dorka-3d.js':'/dorka-3d.js','web/dorka-web-design.css':'/dorka-web-design.css'}


def asset_identity(root):
    release=json.loads((root/'release.json').read_text(encoding='utf-8'))
    hashes=json.loads((root/'manifest.json').read_text(encoding='utf-8'))
    digest=sha256(json.dumps(hashes,sort_keys=True).encode()).hexdigest()
    if release['content_sha256']!=digest or release['release']!='mvp-'+digest[:12]:
        raise ValueError('Inconsistent manifest')
    # Releases before the 3D workroom have no dorka-3d.js.
    assets={name:hashes[name] for name in ASSETS if name in hashes or name!='web/dorka-3d.js'}
    assets.update({name:value for name,value in hashes.items()
                   if re.fullmatch(r'web/assets/[0-9a-f]{64}\.(?:woff2|png|glb)',name)})
    for name,expected in assets.items():
        if sha256((root/name).read_bytes()).hexdigest()!=expected:
            raise ValueError('Local file changed')
    return release['release'],assets


def get(site,path):
    connection=HTTPSConnection(site.hostname,site.port,timeout=12)
    try:
        connection.request('GET',path,headers={'Cache-Control':'no-cache'})
        response=connection.getresponse()
        if response.status!=200:
            raise ValueError('Non-200 response')
        raw=response.read(32*1024*1024+1)
        if len(raw)>32*1024*1024:
            raise ValueError('Unexpected asset size')
        return raw,response.getheader('Content-Security-Policy','')
    finally:
        connection.close()


def compare(config,candidate,read=get):
    config=Path(config).resolve()
    cfg=json.loads(config.read_text(encoding='utf-8-sig'))
    site=urlsplit(cfg['publicUrl'])
    if (cfg['name']!='dorka' or cfg['transport']!='direct-tailnet-tls' or
            site.scheme!='https' or not re.fullmatch(r'[a-z0-9-]+\.[a-z0-9-]+\.ts\.net',site.hostname or '') or
            site.username is not None or site.password is not None or site.path not in ('','/') or site.query or site.fragment):
        raise ValueError('Unexpected mobile configuration')
    current=Path(cfg['cwd']).resolve()
    if not current.is_relative_to((config.parent/'releases').resolve()):
        raise ValueError('Unexpected release directory')
    active,expected=asset_identity(current)
    revision,packaged=asset_identity(candidate)
    if active!=cfg['release']:
        raise ValueError('Unexpected release')
    data=json.loads(read(site,'/healthz')[0])
    if data.get('app')!='dorka-mvp' or data.get('status')!='ready':
        raise ValueError('Unknown mobile service')
    remote={name:sha256(read(site,ASSETS.get(name,name[3:]))[0]).hexdigest() for name in expected}
    if remote!=expected:
        raise ValueError('Live assets do not match the registered release')
    try:
        preview,policy=read(site,'/preview')
        sandbox=any(p.strip().split()==['sandbox','allow-scripts'] for p in policy.split(';'))
        sample=sandbox and b'Dorka UI preview' in preview
    except (OSError,ValueError,HTTPException):
        sample=False
    return {'checked_at':datetime.now().astimezone().isoformat(timespec='seconds'),
            'registered':active,'candidate':revision,'same_release':active==revision,
            'same_web':remote==packaged,'preview_sandbox':sample,
            'device_tested':False,'google_login_tested':False,'model_tested':False}


if __name__=='__main__':
    try:
        result=compare(sys.argv[1],Path(__file__).resolve().parent)
    except (OSError,ValueError,HTTPException,KeyError,TypeError):
        print('현재 모바일 버전을 확인할 수 없습니다. 설치 상태는 변경하지 않았습니다.')
        sys.exit(1)
    match='일치' if result['same_release'] else '다른 버전'
    preview='격리 확인' if result['preview_sandbox'] else '미확인'
    print('확인 시각',result['checked_at'])
    print('현재 모바일 작업실  /  ',result['registered'])
    print('설치 후보  ',result['candidate'],'·',match,'· 웹 파일',('일치' if result['same_web'] else '다름'))
    print('체험판  /preview  ',preview,'· 예시 데이터')
    print('실기기 접속, Google 로그인과 모델 실행은 별도 확인이 필요합니다.')
