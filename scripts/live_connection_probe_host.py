"""Explicit live Codex probe with isolated Dorka test identity/data.

Use --connection-smoke --live-codex-smoke and workroom-fixture-live-* data.
Creates a new provider conversation and sends one bounded request using CLI login.
Never packaged as the production host. Does not qualify Google login.
"""
import asyncio
from connection_fixture_host import main

if __name__ == '__main__':
    asyncio.run(main(live=True))
