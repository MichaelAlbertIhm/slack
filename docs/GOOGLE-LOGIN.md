# Dorka Google sign-in

Dorka identity and LLM identity are separate. The user signs in to Dorka with Google first, then manages their Codex/Claude connections. Google sign-in requests only `openid email profile`; it grants no Gmail, Drive or LLM access. Direct LLM account connectors are a separate implementation step, not supplied by this login change.

## Application setup

1. Create a Google Cloud project for Dorka and configure Google Auth Platform branding as Dorka.
2. Choose External with Testing status for development; add approved test users if required by Google's consent configuration.
3. Create an OAuth client of type **Desktop app**, named **Dorka Desktop**.
4. Download its client JSON outside the repository, for example `%LOCALAPPDATA%/Dorka/config/google-client.local.json`.
5. On the Dorka login screen, enter that JSON file's path and save. Alternatively set `DORKA_GOOGLE_CLIENT_FILE` in the app process environment. An environment setting takes precedence over the saved path.
6. Click **Google로 계속하기**, complete sign-in in the system browser, and return to Dorka. The workroom opens only after validation succeeds.

This is one application-owned OAuth client, not one client per user. Desktop client metadata is not a confidential-server credential. Distribution should provision the approved Dorka application configuration so ordinary users only see the sign-in step. Client configuration and user session data are excluded from Git and packaged artifacts.

## Authentication and ownership

- Authorization code flow with a fresh PKCE S256 verifier, state and OIDC nonce for each attempt.
- The system browser handles Google credentials. A temporary listener binds only `127.0.0.1` on an ephemeral port with an exact callback path and Host/state checks. It closes on completion, cancellation or timeout (five minutes).
- Google's maintained `google-auth` verifier checks the ID token signature, issuer, audience and time claims. Dorka additionally checks nonce, authorized party and verified email.
- `external_identities(provider, subject)` is unique and maps to `users.id`. Email is display metadata and never the account key. Email matches do not merge users or adopt legacy local accounts.
- Google tokens are neither returned over desktop IPC nor persisted. The host creates an independent Dorka session, storing only its hash in SQLite and keeping its bearer value in process memory. Logout revokes it and clears visible workroom state. Restart requires explicit sign-in again.
- Room membership, agent ownership, binding changes and task permissions still go through existing domain authorization. A Google account does not automatically gain access to this computer's Orca conversations. Existing `COWORK_ORCA_OWNER` configuration remains explicit.
- The previous `desktop_owner` data stays intact. Automatic reassignment would expose one person's work to whichever Google account signs in first, so migration requires an explicit, separate ownership decision.

## Deployment boundary

This implementation authenticates users of the current local desktop host. SQLite remains local and is not a tamper-resistant boundary against the operating-system owner. It is not yet a hosted, cross-device Dorka account service. A shared backend must independently validate Google assertions and issue its own sessions; it must never trust a client-supplied Dorka user ID. Password/invitation routes remain available only in the older standalone web backend, not in native desktop IPC.

## Validation

Automated tests exercise real RSA-signed ID tokens with test certificates, invalid signatures/audience/issuer/expiry/nonce, verified-email rejection, loopback callbacks, PKCE/state, cancelled/stale attempts, one-shot consumption, logout revocation, stable account mapping and account isolation. Google network calls are substituted in automated tests; those tests do not establish a real Google sign-in. A real browser round trip must be recorded separately after the application client is registered.

The native `--smoke` mode does not bypass login. With a fresh data directory it captures stage 0 (signed out); the original workroom smoke sequence requires an authenticated session. Historical workroom captures remain historical evidence.

References: [Google desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app), [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).
