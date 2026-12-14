import type {Scoreboard} from './scores.ts';
import type {SkillConfig,Skill} from './skills.ts';
export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = '') {
    super(message); this.status = status; this.code = code;
  }
}

export interface Transport {
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
}

export class Api implements Transport {
  owner = '';
  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string,string> = {'x-dorka-request':'1'};
    if (body !== undefined) headers['content-type']='application/json';
    if (this.owner) headers['x-dorka-owner']=this.owner;
    let response: Response;
    try {
      response = await fetch(path, {method, headers, credentials:'same-origin',
        body:body===undefined?undefined:JSON.stringify(body), signal:AbortSignal.timeout(45000)});
    } catch {
      throw new ApiError(0, '서버 응답을 확인하지 못했습니다. 입력은 보존됩니다. 같은 요청으로 다시 시도하세요.');
    }
    const data = await response.json().catch(()=>null);
    if (!response.ok) {
      const message = typeof data?.detail==='string'?data.detail:
        response.status===422?'입력 값을 확인해 주세요.':`요청 처리에 실패했습니다 (${response.status}).`;
      throw new ApiError(response.status,message,data?.code??'');
    }
    return data as T;
  }
}

export type Identity = {id:string;name:string;email?:string};
export type Auth = {authenticated:boolean;me:Identity|null;google:{configured:boolean;phase:string;message:string}};
export type Agent = {id:string;thread_title?:string;private_chat?:boolean;chat_paused?:boolean;chat_rooms?:number;skill_config?:SkillConfig;name:string;role:string;owner_id:string;owner_name?:string;spec?:{persona?:string;skills?:string[]};shared?:boolean|number;revision:number;character_id:string;owner_only?:boolean;capability_status:string;binding:{orca_session_id?:string;claude_target_id?:string;chat_agent?:string;api_kind?:ApiKind;provider?:string;model?:string;connection_id?:string;target_id?:string}};
export type Participant = Pick<Agent,'id'|'name'|'role'|'character_id'>;
export type RoomActivity = {running:number;queued:number;attention:number;latest_title:string};
export type RoomSummary = {id:string;owner_id?:string;name:string;participants?:Participant[];activity?:RoomActivity};
export type Project = {id:string;name:string;path?:string;room_id:string;chat_count:number};
export type Connection = {id:string;name:string;status:string;mode:string;cwd:string;account:{email?:string;planType?:string;type?:string}};
export type ModelCheck={id:string;connection_id:string;revision:number;kind:'models'|'test';model:string;
  status:'running'|'completed'|'failed'|'obsolete'|'interrupted';current:boolean;
  result:{message?:string;models?:string[];ok?:boolean}};
export type ApiKind="openai_compatible"|"anthropic"|"gemini";
export type LocalConnection={api_kind?:ApiKind;id:string;name:string;base_url:string;models:string[];has_key:boolean|number;
  revision:number;check:ModelCheck|null};
export type State = {can_connect_orca?:boolean;claude_code?:boolean;me:Identity;common_skills?:Skill[];local_connections?:LocalConnection[];rooms:RoomSummary[];agents:Agent[];connections:Connection[];history:{projects:Project[];job:Job|null;onboarding_complete:boolean}};
export type Message = {id:string;room_id:string;sender_id:string;created:number;target_kind?:string;target_id?:string;sender_name:string;body:string;seq:number;target_name:string};
export type OriginalRequest={room_id:string;message_id:string;seq:number;text:string;role:'worker'|'reviewer'};
export type TaskHit={source:'title'|'request'|'review'|'result';offset:number;prefix:string;match:string;suffix:string};
export type SentHistory = {archived:false}|{archived:true;provider:string;title:string;tag:string;reference:string};
export type Task = {input_route?:{service:string;account:string;thread?:string};file_kinds?:string[];requested_model?:string;requested_effort?:string;input_file_count?:number;id:string;history_attachment?:SentHistory;search_hit?:TaskHit;original_request?:OriginalRequest;peer_count?:number;stopped_flow_id?:string;corrects_flow_id?:string;room_id?:string;title:string;state:string;agent_id:string;agent_name?:string;requester_name?:string;created?:number;ended?:number|null;updated?:number;elapsed_seconds?:number;active_seconds?:number;error?:string;can_stop:boolean;can_recover?:boolean;can_inspect_changes?:boolean;queue_position?:number|null;result:Record<string,unknown>|null};
export type Approval = {id:string;expires?:number;task_id:string;kind:string;details:Record<string,unknown>};
export type Check = {source_task_id:string;action:string;reason?:string;observed?:string;quote?:string;correction?:string};
export type Step = Pick<Task,'id'|'state'|'agent_id'|'title'>;
export type Collaboration = {id:string;agent_id?:string;reviewer_id?:string;settled?:boolean;correction_task_id?:string;correction_client_id?:string;room_id?:string;steps?:Step[];checks?:Check[];request_text?:string;can_stop?:boolean;moderator_id?:string;message_id?:string;state:string;reason?:string;note?:string;worker_task_id:string;review_task_id?:string;moderation?:Record<string,unknown>};
export type Room = {room:RoomSummary;result_digest?:string;scoreboard?:Scoreboard;latest_message_seq?:number;server_time?:number;members:{kind:string;participant_id:string;draining?:boolean|number;profile:Agent}[];messages:Message[];tasks:Task[];approvals:Approval[];collaborations:Collaboration[];objects:{id:string;kind:string;name:string}[]};
export type HistoryChat = {id:string;history_version?:string;tag?:string;title:string;provider:string;room_id:string;context:string;imported?:number;reference?:string;body:{limited?:boolean;omitted_messages?:number;messages:{role:string;text:string}[]};total:number;offset:number};
export type Candidate = {id:string;title:string;provider:string;project_path:string;modified?:number;latest_text?:string};
export type Job = {id:string;kind:string;status:string;progress:number;result?:{candidates?:Candidate[];total?:number;offset?:number;message?:string}};
