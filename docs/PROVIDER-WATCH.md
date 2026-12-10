# Provider capability watch

The integration scope follows what Codex Desktop/CLI, dots, Claude Code/SDK and Orca actually expose. Keep three kinds of evidence separate: official documentation, installed-surface discovery and a successful Cowork integration test. Version/help output alone cannot promote a connector to live-verified.

The machine-readable baseline is [provider-capabilities.json](provider-capabilities.json). It records current observations, source links and the test gate for each feature. Review changed official sources before starting an adapter and before releasing a provider update. Track authentication, existing-session routing, push events, approvals, cancellation, reconnect cursors, artifact/result access and deprecations. UI features and third-party integration interfaces are separate columns conceptually; a feature in a provider's app is not automatically callable by Cowork.

```powershell
python scripts/probe_provider_capabilities.py --output evidence/provider-baseline.json --fetch-docs
python scripts/probe_provider_capabilities.py --output evidence/provider-current.json --compare evidence/provider-baseline.json --fetch-docs
```

The script runs version/help and Orca status reads only. It does not authenticate, launch agents, send messages, modify settings or enable experimental features. Optional document fetching stores hashes, not copies of credentials, user chats or full third-party documents. Output stays under ignored evidence paths in these examples. An unchanged snapshot is not a substitute for functional tests. A missing help flag means unadvertised/unknown, not necessarily unsupported.

Review each changed entry as one of: relevant and ready to test, relevant but gated, documentation-only, breaking change, or outside scope. Update the baseline only after explaining the change and its effect on the workroom. Do not automatically upgrade providers or switch an existing target to a fresh session. Document fetch failures remain visible and do not count as an unchanged source.

Initial installed versions were Codex CLI 0.174.0, Codex Desktop 26.1201.5006.0, Claude Code 2.1.322 and Orca 1.4.288. The official Codex changelog already lists CLI 0.175.0, illustrating why documentation and installed capability must be checked separately. [Official changelog](https://learn.chatgpt.com/docs/changelog).

No recurring background job or notification subscription is created by this script. It provides repeatable evidence collection and diffing; scheduling and ownership can be configured separately when a monitoring cadence is selected.

Initial collection retrieved 11 of 12 watched sources. Automated fetching of the ChatGPT/Codex changelog failed even at its canonical page; it remains an explicit unavailable/review-required source. Its current contents were checked through the official web page separately. Do not suppress this failure or treat it as an unchanged changelog.
