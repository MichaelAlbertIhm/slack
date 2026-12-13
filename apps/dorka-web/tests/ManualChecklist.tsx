import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Drawer} from '@mantine/core';
import {IconArrowRight,IconCheck,IconChevronDown,IconChevronRight,IconCircle,IconMenu2,IconAlertCircle,IconMinus,IconRotateClockwise} from '@tabler/icons-react';
import type {Workspace} from '../src/workspace';
import {checks,restoreReview,encodeReview,nextOpen,type Review,type Verdict} from './manual-checks';
import './manual-checklist.css';

const labels={all:'전체',pending:'미확인',pass:'통과',issue:'문제',hold:'보류'} as const;
const icons={pending:IconCircle,pass:IconCheck,issue:IconAlertCircle,hold:IconMinus};
type Filter=keyof typeof labels;
const live=location.protocol==='https:'&&location.pathname==='/preview'?new URL('/',location.href).href:'';
const readInitial=()=>restoreReview(location.hash.replace(/^#open1\//,'#qa1/'));
const launchLabels:Record<string,string>={rooms:'대화 목록',create:'새 작업실',history:'기록 찾기',people:'에이전트',team:'작업자 배치',models:'계정·대화 연결',tasks:'작업 기록',alerts:'확인 필요',search:'검색'};

export function ManualChecklist({actions,model}:{actions:Record<string,()=>void>;model:Workspace}){
  const [open,show]=useState(false);
  const [state,change]=useState(readInitial);
  const [filter,apply]=useState<Filter>('all');
  const [collapsed,collapse]=useState(false),[compact,fold]=useState(false);
  const [reset,confirmReset]=useState(false);
  const [link,expose]=useState(false);
  const [last,undo]=useState<Review>();
  const [notice,say]=useState('');
  const focus=useRef<HTMLButtonElement>(null);
  const jump=useRef<(()=>void)|undefined>(undefined);
  const item=checks.find(c=>c.id===state.current)??checks[0];
  const active=checks.filter(c=>c.real===item.real);
  const status=(id:string)=>state.results[id]||'pending';
  const count=(key:Filter,list=active)=>list.filter(c=>key==='all'||status(c.id)===key).length;
  const matches=active.filter(c=>filter==='all'||status(c.id)===filter);
  const groups=Array.from(new Set(matches.map(c=>c.group)));
  const [heldRoom]=model.submissions.keys();
  const pending=heldRoom?(model.state?.rooms.find(r=>r.id===heldRoom)?.name||'해당 작업실')+'에서 접수 결과를 확인하세요.':
    model.creating?'대화 목록에서 생성 결과를 확인하세요.':
    model.approvalAttempts.size?'확인 필요에서 승인 결과를 확인하세요.':
    [...model.placements.values()].some(p=>p.pending)?'작업자 배치에서 접수 상태를 확인하세요.':'';
  const [restart,restartPrompt]=useState(false);
  const requested=useRef(location.hash.startsWith('#open1/'));
  const query=new URLSearchParams(location.search);
  const scene=Array.from(query.keys()).filter(k=>k!=='grid').join('&');
  const current=item.scene===scene;
  const progress=encodeReview(state);
  const checkpoint=new URL(location.href);
  checkpoint.search=checks.some(c=>c.scene===scene&&!c.real)?scene:'picker-demo&many-models';
  checkpoint.hash=progress;
  const save=(next:Review)=>{
    change(next);
    try{history.replaceState(history.state,'',encodeReview(next));}
    catch{try{location.replace(encodeReview(next));}catch{ /* Provide the resumable URL even if navigation is blocked. */ }}
  };
  useEffect(()=>{
    const read=()=>{if(location.hash!==encodeReview(state)){change(restoreReview(location.hash));apply('all');collapse(false);fold(false);}};
    window.addEventListener('hashchange',read);
    return ()=>window.removeEventListener('hashchange',read);
  },[state]);
  // A one-use navigation flag only opens a sample screen. No auth, draft edit or send.
  useEffect(()=>{
    if(!requested.current||!model.room||!actions.compose||!current||item.real)return;
    // The workspace clears panels on initial room selection. Open after that commit.
    const room=model.selected;
    const frame=requestAnimationFrame(()=>{
      if(model.selected!==room||model.room?.room.id!==room)return;
      requested.current=false;
      save(state);
      if(item.target!=='compose')actions[item.target]?.();
    });
    return ()=>cancelAnimationFrame(frame);
  },[model.room,current,item,actions]);
  const reveal=()=>{
    const el=focus.current;
    if(el?.parentElement){
      const card=el.parentElement;
      const list=card.closest('.manual-list');
      card.scrollIntoView({block:list&&card.offsetHeight>list.clientHeight?'start':'nearest'});
    }
  };
  useLayoutEffect(()=>{
    if(!open)return;
    const frame=requestAnimationFrame(reveal);
    return ()=>cancelAnimationFrame(frame);
  },[open,item.id,filter,compact,collapsed]);
  const choose=(id:string)=>{
    save({...state,current:id});collapse(false);fold(false);restartPrompt(false);confirmReset(false);expose(false);
  };
  const pickFilter=(value:Filter)=>{
    apply(value);const first=active.find(c=>value==='all'||status(c.id)===value);
    if(first&&(value!=='all'&&status(item.id)!==value))choose(first.id);
  };
  const mark=(v:Verdict)=>{
    const results={...state.results};
    const removing=status(item.id)===v;
    if(removing)delete results[item.id];else results[item.id]=v;
    const next={...state,results};
    const another=v==='pass'&&!removing&&filter==='all'?nextOpen(next):undefined;
    if(another)next.current=another;
    if(filter!=='all'&&filter!==(next.results[item.id]||'pending')){
      const following=nextOpen(next,filter);
      if(following)next.current=following;else apply('all');
    }
    undo(state);say(item.title+' · '+(removing?'표시 해제':labels[v]));
    save(next);collapse(false);fold(false);
    requestAnimationFrame(()=>focus.current?.focus({preventScroll:true}));
  };
  const close=()=>{show(false);restartPrompt(false);confirmReset(false);expose(false);};
  const replaceScene=()=>{
    if(pending||item.real)return;
    const url=new URL(location.href);url.search=item.scene;
    url.hash=['stay','compose'].includes(item.target)?progress:progress.replace(/^#qa1\//,'#open1/');
    location.replace(url.href);
  };
  const launch=()=>{
    if(!current){
      replaceScene();
      return;
    }
    jump.current=actions[item.target];close();
  };
  const done=count('pass');
  return <>
    <button className="manual-toggle" aria-label="테스트 체크리스트" aria-haspopup="dialog" aria-expanded={open}
      title="테스트 체크리스트" onClick={()=>{show(true);}}><IconMenu2 size={17}/></button>
    <Drawer opened={open} onClose={close} title="테스트 체크리스트" position="left" size="min(94vw, max(328px, 18rem))"
      onEnterTransitionEnd={reveal} onExitTransitionEnd={()=>{const next=jump.current;jump.current=undefined;next?.();}}
      closeButtonProps={{'aria-label':'체크리스트 닫기'}} classNames={{content:'manual-sheet',body:'manual-body'}}>
      <div className="manual-top">
        <div className="manual-tabs">
          {[false,true].map(real=>{
            const list=checks.filter(c=>c.real===real);
            return <button key={String(real)} aria-pressed={item.real===real} onClick={()=>{
              if(real===item.real)return;
              choose((list.find(c=>!state.results[c.id])||list[0]).id);apply('all');undo(undefined);say('');
            }}>{real?'실계정':'체험판'} <b>{count('pass',list)} / {list.length}</b></button>;
          })}
        </div>
        <div className="manual-filters" role="group" aria-label="결과 필터">
          {(['all','pending','issue','hold','pass'] as const).map(key=><button key={key}
            aria-pressed={filter===key} onClick={()=>pickFilter(key)}>{labels[key]}{key!=='all'&&' '+count(key)}</button>)}
        </div>
      </div>
      <div className="manual-list">
        {item.real&&<div className="manual-account">
          실제 작업실에서 직접 확인한 뒤 표시하세요. 이곳에서는 로그인·실행하지 않습니다. 배포 전 기능은 보류하세요.
          {live&&<input aria-label="실제 작업실 주소" readOnly value={live} onFocus={e=>e.target.select()} onClick={e=>e.currentTarget.select()}/>}
          <small>실제 API 사용 시 비용이 발생할 수 있습니다.</small>
        </div>}
        {groups.map(group=>{
          const rows=matches.filter(c=>c.group===group);
          const all=active.filter(c=>c.group===group);
          const expanded=group===item.group&&!collapsed;
          return <section key={group} className="manual-group">
            <button className="manual-section" aria-expanded={expanded} onClick={()=>{
              if(group===item.group)collapse(!collapsed);
              else choose((rows.find(c=>!state.results[c.id])||rows[0]).id);
            }}>
              {expanded?<IconChevronDown size={15}/>:<IconChevronRight size={15}/>}
              {group}<small>{count('pass',all)} / {all.length}</small>
            </button>
            {expanded&&rows.map(row=>{
              const selected=row.id===item.id;
              const value=status(row.id);
              const Mark=icons[value];
              return <div className="manual-row" data-active={selected&&!compact} key={row.id}>
                <button className="manual-title" aria-expanded={selected&&!compact} data-result={value}
                  ref={selected?focus:undefined} onClick={()=>selected?fold(!compact):choose(row.id)}>
                  <Mark size={14} aria-hidden/><span>{row.title}</span><small>{labels[value]}</small>
                </button>
                {selected&&!compact&&<div className="manual-steps">
                  <p>{item.steps}</p><p className="manual-expected"><IconCheck size={14}/>{item.expect}</p>
                  {!item.real&&!current&&<small>{pending||'전환하면 예시만 초기화됩니다.'}</small>}
                  <div className="manual-controls">
                  {!item.real&&<>
                    <button className="manual-start" onClick={launch} disabled={!current&&!!pending}>
                      {current?(actions[item.target]&&launchLabels[item.target]||'직접 해보기'):'예시 전환'}<IconArrowRight size={14}/>
                    </button>
                  </>}
                  <div className="manual-rate" role="group" aria-label={item.title+' 결과'}>
                    {(['pass','issue','hold'] as const).map(v=>{
                      const Symbol=icons[v];
                      return <button key={v} data-result={v} aria-pressed={value===v} onClick={()=>mark(v)}><Symbol size={14}/>{labels[v]}</button>;
                    })}
                  </div></div>
                </div>}
              </div>;
            })}
          </section>;
        })}
        {!groups.length&&<p className="manual-empty">{labels[filter]} 항목이 없습니다.</p>}
        {done===active.length&&<p className="manual-empty">모두 통과했습니다.</p>}
        <div className="manual-tools">
          <button onClick={()=>{expose(!link);confirmReset(false);restartPrompt(false);}}>이어보기 주소</button>
          {!item.real&&current&&<button onClick={()=>{restartPrompt(!restart);expose(false);confirmReset(false);}}>예시 다시 시작</button>}
          <button onClick={()=>{confirmReset(!reset);restartPrompt(false);expose(false);}} disabled={!active.some(c=>state.results[c.id])}>결과 초기화</button>
        </div>
        {link&&<div className="manual-info">
          주소를 복사하거나 북마크하세요. 주소 끝에 항목 번호와 표시한 결과만 저장됩니다.
          <textarea aria-label="이어보기 주소" rows={3} readOnly value={checkpoint.href} onClick={e=>e.currentTarget.select()} onFocus={e=>e.currentTarget.select()}/>
        </div>}
        {restart&&!item.real&&current&&<div className="manual-info">
          {pending||'현재 예시를 처음부터 다시 할까요? 체크 결과만 유지됩니다.'}
          <div className="manual-rate"><button onClick={()=>restartPrompt(false)}>취소</button><button disabled={!!pending}
            onClick={()=>{save(state);location.reload();}}>예시 다시 불러오기</button></div>
        </div>}
        {reset&&<div className="manual-info">
          {item.real?'실계정':'체험판'}의 체크 표시만 지울까요?
          <div className="manual-rate"><button onClick={()=>confirmReset(false)}>취소</button><button onClick={()=>{
            const results={...state.results};active.forEach(c=>delete results[c.id]);
            save({current:active[0].id,results});undo(undefined);say('체크 표시를 지웠습니다.');
            apply('all');confirmReset(false);collapse(false);fold(false);
          }}>표시 지우기</button></div>
        </div>}
      </div>
      <div className="manual-footer" data-notice={!!notice}>
        <span role="status">{notice}</span>
        {last&&<button onClick={()=>{save(last);undo(undefined);apply('all');collapse(false);fold(false);say('표시를 되돌렸습니다.');}}><IconRotateClockwise size={14}/>되돌리기</button>}
      </div>
    </Drawer>
  </>;
}
