import type {DraftContent} from './draft.ts';
import type {CrewCardData} from './crew.ts';
import {fullName} from './identity.ts';

type StartInput={
  draft?:DraftContent;
  crew:Pick<CrewCardData,'name'|'id'|'unavailable'|'tag'>[];
  canPlace:boolean;
  hasCandidates:boolean;
  interrupted:boolean;
  demo:boolean;
};

export function roomStart({draft,crew,canPlace,hasCandidates,interrupted,demo}:StartInput){
  // The composer owns errors and retries. Don't suggest an action on a stale draft.
  if(!draft||interrupted)return null;
  const task=draft.mode;
  const history=task&&draft.history_chat_id;
  const writing=!!draft.text.trim();
  if(!crew.length){
    if(!canPlace)return task?{title:'관리자가 작업자를 배치하면 요청할 수 있습니다.'}:
      writing?null:{title:'첫 메시지를 작성하세요'};
    return {
      title:demo?'체험판에서는 모델을 호출하지 않습니다':history?'이전 대화를 참조할 작업자를 추가하세요':
        hasCandidates?'이 작업실에 작업자를 배치하세요':'함께 일할 모델을 연결하세요',
      setup:hasCandidates?'place':'connect'
    };
  }
  if(task&&!draft.recipient){
    const single=crew.length===1&&!crew[0].unavailable?crew[0]:undefined;
    return {title:history?'이전 대화를 참조합니다':'',action:single?fullName(single)+'에게 요청 작성':'담당자 선택',agent:single?.id};
  }
  if(history)return {title:'이전 대화를 참조합니다'};
  if(writing)return null;
  if(!task)return {title:'첫 메시지를 작성하세요'};
  const person=crew.find(a=>a.id===draft.recipient);
  return person&&!person.unavailable?{title:fullName(person)+'에게 맡길 일을 적어 주세요'}:null;
}
