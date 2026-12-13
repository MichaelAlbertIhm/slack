"""Keep user-facing chat connections reachable through the desktop/web boundary."""
import asyncio
from test_desktop_host import DesktopHost, VerifiedGoogle, sign_in
from test_claude_accounts import ACCOUNT, BODY, FakeCLI


def test_desktop_link_profile_and_restore_access(tmp_path):
    async def run():
        host = DesktopHost(tmp_path, worker=False, google=VerifiedGoogle())
        async with host.app.router.lifespan_context(host.app):
            cli = FakeCLI()
            host.app.state.store.claude.cli = cli
            assert (await host.request('POST', '/api/claude/refresh'))['status'] == 401
            await sign_in(host)

            async def post(path, body=None):
                response = await host.request('POST', '/api/' + path, body)
                assert response['status'] == 200, response
                return response['body']

            room = await post('rooms', {'name':'Private QA', 'client_id':'fixture-room-001'})
            assert (await post('claude/login'))['status'] == 'login_required'
            assert len(cli.logins) == 1
            cli.pending_logins.clear()
            cli.account = ACCOUNT
            assert (await post('claude/refresh'))['status'] == 'connected'
            worker = await post('rooms/'+room['id']+'/claude/deploy', BODY)
            target = (await post('claude/refresh'))['targets'][0]
            assert target['agent_id'] == worker['id']
            path = 'agents/'+worker['id']+'/chat-control'
            paused = await post(path, {'paused':True, 'revision':target['revision']})
            assert paused['paused']
            assert not (await post(path, {'paused':False, 'revision':paused['revision']}))['paused']
            assert (await host.request('POST','/api/rooms/'+room['id']+'/orca/deploy', {
                'client_id':'fixture-orca-001','name':'Tester','orca_session_id':'not-real'}))['status'] == 403
            assert not cli.turns

    asyncio.run(run())
