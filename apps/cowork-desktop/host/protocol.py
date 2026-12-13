"""Versioned Dorka contract and provider-native adapter boundaries."""
PROVIDERS = {
    'local_api': {
        'surface':'User-configured OpenAI-compatible API',
        'transport':'HTTP(S), GET /models, POST /chat/completions with SSE',
        'status':'implemented_text_only_loopback_qualified_user_server_not_tested',
        'session':['explicit task profile and selected context only'],
        'submit':'chat/completions; no automatic retries',
        'public_output':['choices[].delta.content; exclude reasoning fields'],
        'cancel':'detach receiver; upstream inference cancellation is not guaranteed',
        'usage':'provider-reported per-request usage when present; otherwise unknown',
        'permissions':'owned encrypted connection; shared worker authorization; no local tools executed',
    },
    'codex': {
        'surface':'Codex app-server','transport':'bidirectional JSON-RPC over JSONL stdio',
        'status':'implemented_readonly_direct_adapter_not_live_qualified_in_this_change',
        'session':['thread/read','thread/resume'],'submit':'turn/start',
        'public_output':['item/agentMessage/delta','agentMessage'],
        'intervene':'turn/steer with expectedTurnId (documented, not enabled in Dorka)',
        'cancel':'turn/interrupt; await interrupted completion',
        'usage':'matching turn usage totals minus observed pre-send thread baseline; otherwise unknown',
        'permissions':'server approval requests + Dorka owner + read-only sandbox',
        'reference':'https://learn.chatgpt.com/docs/app-server',
    },
    'claude_code': {
        'surface':'Installed Claude Code CLI in a dedicated Dorka account directory',
        'transport':'local subprocess with prompt on stdin and JSON result',
        'status':'implemented_isolated_fixture_only',
        'session':['auth login --claudeai','auth status --json','--session-id','--resume'],
        'submit':'one text turn, bound session and model, no automatic resend',
        'public_output':['result text for matching session only'],
        'cancel':'stop local receiver; remote completion unknown',
        'usage':'result usage when reported',
        'permissions':'owner only; safe mode, tools disabled, no file attachments',
        'reference':'https://code.claude.com/docs/en/cli-reference',
    },
    'claude': {
        'surface':'Claude Code Agent SDK streaming session',
        'transport':'SDK-managed process/session; do not treat it as Codex JSON-RPC',
        'status':'documented_contract_only_adapter_not_implemented',
        'session':['resume supported SDK session','streaming input'],
        'submit':'session query / SDKUserMessage',
        'public_output':['assistant text','text stream deltas; exclude thinking/tool arguments'],
        'intervene':'interrupt then follow-up input; not a claim of equivalent active-turn steering',
        'cancel':'SDK interrupt; await result/session outcome',
        'usage':'per-turn result usage scope + main/subagent distinction; deduplicate step IDs; do not sum resumed lifetime totals',
        'permissions':'SDK permission callbacks and configured tool rules',
        'reference':'https://code.claude.com/docs/en/agent-sdk/streaming-vs-single-mode',
    },
    'gemini': {
        'surface':'Gemini CLI ACP mode','transport':'negotiated ACP session protocol',
        'status':'documented_contract_only_adapter_not_implemented',
        'session':['initialize','authenticate','newSession','loadSession'],
        'submit':'ACP prompt','public_output':['ACP public agent message updates; exclude thought/tool content'],
        'intervene':'cancel and subsequent prompt; active steering unverified',
        'cancel':'ACP cancel; await terminal outcome',
        'usage':'unknown until installed ACP version exposes attributable usage events',
        'permissions':'session/request_permission + negotiated client capabilities',
        'reference':'https://geminicli.com/docs/cli/acp-mode/',
    },
}


def contract():
    from collaboration import CollaborationInput
    from assessment import AssessmentInput
    from feedback import PeerInput
    from agent_skills import SkillsInput
    return {'version':'dorka.collaboration.v1','providers':PROVIDERS,
        'identity':['Dorka user','owned connection','external session','external turn','local task','collaboration'],
        'commands':{'start':CollaborationInput.model_json_schema(),
                    'assess':AssessmentInput.model_json_schema(),'peer_feedback':PeerInput.model_json_schema(),
                    'skills':SkillsInput.model_json_schema()},
        'public_kinds':['request','public_progress','result','handoff','approval','intervention','credit_proposal','audit','peer_feedback'],
        'invariants':['no hidden reasoning in moderation input','no implicit broadcast execution',
                      'persist request identity before send','no replay on uncertain delivery',
                      'runtime cancellation is distinct from detaching results',
                      'independent auditor or human publishes credit','unobserved usage remains unknown']}
