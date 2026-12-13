import {Badge, Text} from '@mantine/core';
import {CrewCards} from './CrewCards';
import type {CrewCardData} from './crew';
import './agent-rail.css';

export type AgentName='소라'|'아리';
export type AgentSummary={name:AgentName;provider:string;role:string;state:string;color:string;task:string;note:string;attention:number};
export function agentSummaries(active:string,held:boolean,claudeConnected:boolean):AgentSummary[] {
  const current=active==='dorka-main';
  return [
    {name:'소라',provider:'Codex',role:'구현',state:current&&held?'확인 대기':'대기',color:current&&held?'orange':'gray',
      task:current?'프로젝트 가져오기 검토':'배정된 작업 없음',note:current?(held?'후속 작업 범위 확인 필요':'범위 수정 요청됨'):'요청을 맡기면 여기에 표시됩니다',attention:current&&held?1:0},
    {name:'아리',provider:'Claude',role:'검토',state:!claudeConnected?'연결 필요':current?'검토 완료':'대기',color:!claudeConnected?'orange':current?'teal':'gray',
      task:current?'기록 조회와 실행 구분':'배정된 작업 없음',note:!claudeConnected?'계정을 연결해 주세요':current?'읽기 전용 표시·초안 보존 제안':'요청을 맡기면 여기에 표시됩니다',attention:0},
  ];
}
export function AgentRail({agents,onSelect,onAttention,onConnect}:{agents:AgentSummary[];onSelect:(name:AgentName)=>void;onAttention:()=>void;onConnect:()=>void}) {
  const cards:CrewCardData[]=agents.map(a=>({id:a.name,name:a.name,role:a.role,provider:a.provider,character:a.name==='아리'?'ari':'sora',state:a.attention?'waiting':a.state==='연결 필요'?'attention':'idle',task:a.state==='연결 필요'?'Claude 연결 필요':a.attention?'후속 작업 범위 확인 대기':`${a.role} · ${a.provider}`,attention:a.attention+(a.state==='연결 필요'?1:0),attentionAction:a.state==='연결 필요'?'연결':'검토',attentionLabel:a.state==='연결 필요'?'연결 필요':'개입 1',tokens:null,detail:a.note}));
  return <div className="agent-rail-content">
    <header className="agent-rail-heading"><Text size="sm" fw={600}>에이전트</Text><Badge variant="light" color="gray" size="sm">{agents.length}명</Badge></header>
    <CrewCards agents={cards} onSelect={id=>onSelect(id as AgentName)} onAttention={id=>agents.find(a=>a.name===id)?.state==='연결 필요'?onConnect():onAttention()}/>
    <Text size="xs" c="dimmed" className="agent-rail-footnote">샘플 상태 · 실시간 실행 미연결</Text>
  </div>;
}
