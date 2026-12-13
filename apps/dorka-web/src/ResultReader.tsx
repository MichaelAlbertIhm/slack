import {isBackKey} from './enter';
import {memo,useCallback,useEffect,useRef,useState} from 'react';
import {Highlight} from './TaskHighlight';
import type {Task,TaskHit} from './api';
import type {Workspace} from './workspace';
import {attachResult,copyResult,resultBlocks,resultPlan} from './results';
import './result-reader.css';

type Selection={label:string;text:string;message:string};
type Copy=(text:string,code?:boolean)=>void;
export const ReadableText=memo(function ReadableText({text,copy,hit}:{text:string;copy?:Copy;hit?:TaskHit}){
  // Only mark the exact raw occurrence. A match inside markup or across blocks
  // falls back to the original text rather than marking a later identical word.
  let cursor=0,marked=false;
  const render=(value:string)=>{
    if(!hit||marked||cursor>hit.offset||!value)return value;
    const start=text.indexOf(value,cursor);
    if(start<0){cursor=text.length;return value;}
    cursor=start+value.length;
    if(start>hit.offset||cursor<hit.offset+hit.match.length)return value;
    marked=true;
    return <Highlight text={value} hit={{match:hit.match,offset:hit.offset-start}}/>;
  };
  const blocks=resultBlocks(text).map((block,n)=>{
    if(block.kind==='heading')return <h4 key={n}>{render(block.value)}</h4>;
    if(block.kind==='code')return <div key={n} className="result-code">
      <div><span>{block.language||'코드'}</span>{copy&&<button onClick={()=>copy(block.value,true)}>코드 복사</button>}</div>
      <pre tabIndex={0} aria-label="코드" dir="ltr"><code>{render(block.value)}</code></pre>
    </div>;
    if(block.kind==='table')return <div key={n} className="result-table" tabIndex={0} role="region" aria-label="결과 표">
      <table><thead><tr>{block.headers.map((v,i)=><th scope="col" key={i} style={{textAlign:block.align[i]}}>{render(v)}</th>)}</tr></thead>
        <tbody>{block.rows.map((row,y)=><tr key={y}>{row.map((v,x)=><td key={x} style={{textAlign:block.align[x]}}>{render(v)}</td>)}</tr>)}</tbody>
      </table></div>;
    return <p dir="auto" key={n}>{render(block.value)}</p>;
  });
  return <div className="result-content">{hit&&!marked?<p dir="auto"><Highlight text={text} hit={hit}/></p>:blocks}</div>;
});

function ManualCopy({value,close}:{value:Selection;close:()=>void}){
  const area=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    const el=area.current;
    if(!el)return;
    el.focus();
    if(value.label!=='부분 선택')el.select();
    el.scrollIntoView({block:'nearest'});
  },[value]);
  return <section className="result-manual" onKeyDown={e=>{if(isBackKey(e.nativeEvent)){e.preventDefault();close();}}}>
    <div><span role="status">{value.message}</span><button onClick={close}>닫기</button></div>
    <textarea ref={area} aria-label={value.label} readOnly spellCheck={false} value={value.text}/>
  </section>;
}

export function ResultReader({model,task,onRequest,hit}:{hit?:TaskHit;model:Workspace;task:Task;onRequest:()=>void}){
  const text=String(task.result?.text??'');
  const [status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  const [manual,setManual]=useState<Selection|null>(null);
  const [confirm,setConfirm]=useState('');
  const anchor=useRef<HTMLButtonElement|null>(null);
  const plan=resultPlan(model,task);
  const copy:Copy=useCallback(async(value:string,code?:boolean)=>{
    anchor.current=document.activeElement as HTMLButtonElement;
    setStatus('');setManual(null);
    if(await copyResult(value,()=>navigator.clipboard)){
      setStatus(code?'코드를 복사했습니다.':'원문을 복사했습니다.');
    }else{
      setManual({label:code?'코드 원문':'결과 원문',text:value,message:'자동 복사가 차단됐습니다. 선택한 내용을 직접 복사하세요.'});
    }
  },[]);
  const attach=async()=>{
    if(plan.long){
      anchor.current=document.activeElement as HTMLButtonElement;
      setManual({label:'부분 선택',text,message:'12,000자를 넘습니다. 필요한 부분만 선택해 복사하세요.'});
      return;
    }
    if((plan.previous||plan.switchMode)&&confirm!==plan.key){setConfirm(plan.key);return;}
    setBusy(true);setStatus('');
    try{if(await attachResult(model,task,confirm))onRequest();}
    catch(e){setStatus(e instanceof Error?e.message:'초안을 확인하세요.');}
    finally{setBusy(false);}
  };
  return <section className="result-reader">
    <div className="result-actions">
      <button onClick={()=>copy(text)}>원문 복사</button>
      {task.state==='completed'&&<button disabled={busy||!!plan.reason&&!plan.long} onClick={()=>void attach()}>
        {plan.long?'부분 선택':confirm===plan.key?'변경 확인':plan.already?'초안 열기':'다음 요청에 참조'}
      </button>}
    </div>
    {plan.reason&&task.state==='completed'&&<small>{plan.reason}</small>}
    {confirm===plan.key&&<div className="result-confirm" role="status">
      <span>{[plan.previous&&plan.previous+' 참조 교체',plan.switchMode&&'일반 대화를 작업 요청으로 전환'].filter(Boolean).join(' · ')}</span>
      <button onClick={()=>setConfirm('')}>취소</button></div>}
    {status&&<small role="status">{status}</small>}
    {manual&&<ManualCopy value={manual} close={()=>{setManual(null);anchor.current?.focus();}}/>}
    {manual?.label!=='부분 선택'&&<ReadableText text={text} copy={copy} hit={hit}/>}
  </section>;
}
