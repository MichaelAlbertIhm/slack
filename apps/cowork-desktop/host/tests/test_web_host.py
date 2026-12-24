"""Real domain/SQLite through the HTTP boundary; Google alone is a test double."""
from fastapi.testclient import TestClient
from test_desktop_host import VerifiedGoogle
from web_host import create_web_app, COOKIE

ORIGIN = 'http://127.0.0.1:14630'
HEADERS = {'x-dorka-request': '1', 'origin': ORIGIN}


def login(client):
    assert client.get('/api/auth/status').json()['authenticated'] is False
    assert client.post('/api/auth/google/start').status_code == 200
    me = client.get('/api/auth/status').json()['me']
    client.headers['x-dorka-owner'] = me['id']
    return me


def test_browser_accounts_drafts_and_restart(tmp_path):
    identities = iter(['alice', 'bob', 'alice'])
    factory = lambda _: VerifiedGoogle(next(identities))
    app = create_web_app(tmp_path, tmp_path, worker=False, google_factory=factory)
    with TestClient(app, base_url=ORIGIN, headers=HEADERS) as alice:
        me = login(alice)
        assert alice.cookies.get(COOKIE)
        rid = alice.post('/api/rooms', json={'name': 'Web room'}).json()['id']
        payload = {'owner_id': me['id'], 'revision': 0,
                   'content': {'text': '첫 줄\n둘째 줄  '}}
        assert alice.put(f'/api/rooms/{rid}/draft', json=payload).status_code == 200
        assert alice.get(f'/api/rooms/{rid}/draft').json()['content']['text'] == '첫 줄\n둘째 줄  '
        # A second browser identity must not inherit Alice's host cookie.
        bob = TestClient(app, base_url=ORIGIN, headers=HEADERS)
        other = login(bob)
        assert other['id'] != me['id']
        assert bob.get('/api/state').json()['rooms'] == []
        assert bob.get(f'/api/rooms/{rid}/draft').status_code in (403, 404)
        # Two tabs in one browser share authentication, but use optimistic revisions.
        tab = TestClient(app, base_url=ORIGIN, headers=HEADERS, cookies=alice.cookies)
        tab.headers['x-dorka-owner'] = me['id']
        payload['content']['text'] = 'another tab'
        assert tab.put(f'/api/rooms/{rid}/draft', json=payload).status_code == 409
        assert alice.post('/api/auth/logout').status_code == 200
        assert tab.get('/api/state').status_code == 401
        tab.close(); bob.close()
    again = create_web_app(tmp_path, tmp_path, worker=False, google_factory=factory)
    with TestClient(again, base_url=ORIGIN, headers=HEADERS) as restarted:
        assert login(restarted)['id'] == me['id']
        assert restarted.get(f'/api/rooms/{rid}/draft').json()['content']['text'] == '첫 줄\n둘째 줄  '


def test_boundary_rejects_cross_origin_forged_identity_and_large_body(tmp_path):
    app = create_web_app(tmp_path, tmp_path, worker=False, google_factory=lambda _: VerifiedGoogle())
    with TestClient(app, base_url=ORIGIN, headers=HEADERS) as client:
        assert client.get('/api/auth/status', headers={'origin': 'https://other.test'}).status_code == 403
        assert client.get('/api/auth/status', headers={'host': 'attacker.test'}).status_code == 403
        assert client.get('/api/auth/status', headers={'x-dorka-request': ''}).status_code == 403
        assert client.get('/api/auth/status').status_code == 200
        assert client.post('/api/auth/accept', json={'subject': 'forged'}).status_code == 400
        assert client.post('/api/register', json={}).status_code == 401
        assert client.post('/api/rooms', content='x', headers={'content-length': '5000000'}).status_code == 413
        assert client.post('/api/rooms', content='{').status_code == 400
        assert client.get('/api/state').status_code == 401
        response = client.get('/api/auth/status')
        assert 'frame-ancestors' in response.headers['content-security-policy']
        assert response.headers['cache-control'] == 'no-store'


def test_stale_account_cannot_send_as_new_identity(tmp_path):
    app = create_web_app(tmp_path, tmp_path, worker=False, google_factory=lambda _: VerifiedGoogle())
    with TestClient(app, base_url=ORIGIN, headers=HEADERS) as client:
        me = login(client)
        response = client.post('/api/rooms', json={'name':'wrong identity'},
                               headers={'x-dorka-owner':'previous-user'})
        assert response.status_code == 409
        assert response.json()['code'] == 'account_changed'
        assert client.get('/api/state').json()['rooms'] == []
        assert client.post('/api/rooms', json={'name':'correct identity'}).status_code == 200


def test_external_link_opens_only_the_top_level_shell(tmp_path):
    (tmp_path/'index.html').write_text('<title>Dorka</title>')
    app = create_web_app(tmp_path, tmp_path, worker=False, google_factory=lambda _: VerifiedGoogle('alice'))
    link = {'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document'}
    with TestClient(app, base_url=ORIGIN) as client:
        shell = client.get('/', headers=link)
        assert shell.status_code == 200 and shell.text == '<title>Dorka</title>'
        assert 'set-cookie' not in shell.headers
        assert "frame-ancestors 'none'" in shell.headers['content-security-policy']
        for overrides in ({'sec-fetch-dest': 'iframe'}, {'sec-fetch-mode': 'cors'},
                          {'host': 'wrong.invalid'}, {'origin': 'https://other.invalid'}):
            assert client.get('/', headers=link | overrides).status_code == 403
        assert client.get('/', headers={'sec-fetch-site': 'cross-site'}).status_code == 403
        assert client.post('/', headers=link).status_code == 403
        client.headers.update(HEADERS)
        for path in ('/api/auth/status', '/api/state', '/dorka.js', '/healthz'):
            assert client.get(path, headers=link).status_code == 403
        assert client.post('/api/auth/google/start', headers=link).status_code == 403
        assert COOKIE not in client.cookies
        client.headers['sec-fetch-site'] = 'same-origin'
        login(client)
        assert client.post('/api/auth/logout', headers=link).status_code == 403
        assert client.get('/api/auth/status').json()['authenticated'] is True


def test_managed_health_and_production_assets(tmp_path):
    (tmp_path/'index.html').write_text('<title>Dorka</title><script src="/dorka.js"></script>')
    (tmp_path/'dorka.js').write_text('/* production fixture */')
    (tmp_path/'dorka-web-design.css').write_text('body{color:white}')
    app=create_web_app(tmp_path/'data',tmp_path,origin='https://dorka.example:9449',worker=False,google_factory=lambda _:VerifiedGoogle())
    with TestClient(app,base_url='http://127.0.0.1:14630') as probe:
        response=probe.get('/healthz')
        assert response.status_code==200 and response.json()['app']=='dorka-mvp'
        assert not response.cookies
        assert probe.get('/').status_code==403
        assert probe.get('/healthz',headers={'host':'attacker.example'}).status_code==403
        for path in ('/','/dorka.js','/dorka-web-design.css'):
            assert probe.get(path,headers={'host':'dorka.example:9449'}).status_code==200
        assert probe.get('/release.json',headers={'host':'dorka.example:9449'}).status_code==404

def test_quit_after_acceptance_without_client_cleanup(tmp_path):
    def app():
        return create_web_app(tmp_path,tmp_path,worker=False,google_factory=lambda _:VerifiedGoogle('atomic'))
    with TestClient(app(),base_url=ORIGIN,headers=HEADERS) as tab:
        owner=login(tab)['id']
        rid=tab.post('/api/rooms',json={'name':'재접속'}).json()['id']
        room='/api/rooms/'+rid
        stored=tab.put(room+'/draft',json={'owner_id':owner,'revision':0,'content':{'text':'다시 열기','mode':False}}).json()
        send={'client_id':'restart-after-receipt','body':'다시 열기','draft_revision':stored['revision']}
        assert tab.post(room+'/messages',json=send).status_code==200
    with TestClient(app(),base_url=ORIGIN,headers=HEADERS) as again:
        assert login(again)['id']==owner
        draft=again.get(room+'/draft').json()
        assert draft['revision']==2 and draft['content']['text']==''
        assert again.post(room+'/messages',json=send).status_code==200
        assert again.get(room+'/draft').json()==draft
        assert len(again.get(room).json()['messages'])==1

def test_static_resources_are_hash_checked_and_login_does_not_cache(tmp_path):
    from hashlib import sha256
    import pytest
    web=tmp_path/'web'
    folder=web/'assets'
    folder.mkdir(parents=True)
    font=b'font fixture'
    name=sha256(font).hexdigest()+'.woff2'
    (folder/name).write_bytes(font)
    model=b'glTF fixture'
    model_name=sha256(model).hexdigest()+'.glb'
    (folder/model_name).write_bytes(model)
    (web/'dorka-3d.js').write_text('fetch("/assets/'+model_name+'")')
    hidden=sha256(b'not linked').hexdigest()+'.png'
    (folder/hidden).write_bytes(b'not linked')
    script=b'console.log(1);'*150
    (web/'dorka.js').write_bytes(script)
    (web/'dorka-web-design.css').write_text('src:url(/assets/'+name+')')
    (web/'index.html').write_text('login')
    app=create_web_app(tmp_path/'data',web,worker=False)
    with TestClient(app,base_url=ORIGIN,headers=HEADERS) as c:
        for coding,gz in [('gzip, br',True),('gzip;q=0, br',False),('identity',False)]:
            r=c.get('/dorka.js',headers={'Accept-Encoding':coding})
            assert r.content==script and r.headers['vary']=='Accept-Encoding'
            assert (r.headers.get('content-encoding')=='gzip')==gz
        r=c.get('/assets/'+name)
        assert r.content==font and r.headers['content-type']=='font/woff2'
        shape=c.get('/assets/'+model_name)
        assert shape.content==model and shape.headers['content-type']=='model/gltf-binary'
        assert c.get('/dorka-3d.js').headers['content-type'].startswith('text/javascript')
        assert 'immutable' in r.headers['cache-control'] and 'private' in r.headers['cache-control']
        for path in ('/assets/'+hidden,'/assets/dorka.js','/assets/other.woff2'):
            assert c.get(path).status_code==404
        for path in ('/','/api/auth/status','/api/state','/dorka.js'):
            assert c.get(path).headers['cache-control']=='no-store'
    (folder/name).write_bytes(b'changed')
    with pytest.raises(ValueError,match='does not match'):
        create_web_app(tmp_path/'other',web,worker=False)
