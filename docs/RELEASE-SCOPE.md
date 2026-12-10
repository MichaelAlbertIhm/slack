# MVP publication scope

The repository was already public. This checkpoint integrates existing feature and UI work;
it does not change repository visibility or rewrite history.

| Category | Treatment | Reason / verification |
| --- | --- | --- |
| Runtime code, tests, lockfiles, original art and required notices | Keep | Needed to build and verify the application |
| Korean product UI and encoding tests | Keep | Existing product language; UI changes are frozen for MVP integration |
| Local T3 research report/cache | Exclude from Git, retain locally | Working research output; not required at runtime. Runtime fonts have independent copies and licenses |
| Databases, OAuth files, secrets, evidence, build/test logs | Exclude | User state and local validation artifacts do not belong in the public source/release |
| Font copyright/license text | Keep verbatim | Includes upstream trailing spaces; exempt from style-only whitespace cleanup |
| Build/release packages | Local output only | Versioned sources include reproducible packaging scripts, not user data or binaries |

The prepared text changes and three existing local commits were inspected with targeted key/token/
private-key patterns. No matches were found. No specialized secret scanner was installed; this is
not a comprehensive secret-scan claim. Remote releases, issues, CI artifacts and historical binary
image content were not exhaustively scanned. No credential revocation or history rewriting was done.

The package manifest records SHA-256 file hashes. `release.json` also records source commit and
whether tracked changes remained when packaged. Package qualification checks production assets,
the signed-out boundary and an existing-data clone without starting a listener or bypassing login.
Real hosted Google sign-in and provider execution remain a separate, deferred qualification gate.
