import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {DragEvent,ClipboardEvent} from 'react';
import {IconChevronRight,IconPaperclip,IconX,IconFileText,IconPhoto} from '@tabler/icons-react';
import type {Workspace} from './workspace';
import type {DraftSession,FileRef,DraftContent} from './draft';
import {ApiError} from './api';
import './composer-files.css';

const limit=2*1024*1024;
const accept='.txt,.md,.markdown,.csv,.tsv,.log,.json,.jsonl,.yaml,.yml,.toml,.xml,.html,.css,.scss,.sql,.py,.js,.jsx,.ts,.tsx,.rs,.go,.java,.kt,.c,.h,.cpp,.cs,.rb,.sh,.ps1,.diff,.patch,.ini,.vue,.swift,.dart,.r,.pdf,.png,.jpg,.jpeg,.webp';
const size=(n:number)=>n<1024?n+' B':n<1024*1024?Math.ceil(n/1024)+' KB':(n/1024/1024).toFixed(1)+' MB';
const format=(f:FileRef)=>f.kind==='pdf'?'PDF 본문':f.kind==='text'?'텍스트':'이미지';
// Preserve the revision and extension when neighboring files have a shared prefix.
export function FileLabel({value}:{value:string}){
  const chars=Array.from(value);
  return chars.length<=12?<bdi>{value}</bdi>:<bdi className="file-label" title={value}>
    <span>{chars.slice(0,-8).join('')}</span><span>{chars.slice(-8).join('')}</span>
  </bdi>;
}
export function fileSummary(files:FileRef[]){
  return files[0].name+(files.length>1?' 외 '+(files.length-1)+'개':'')+' · '+size(files.reduce((n,f)=>n+f.size,0));
}
async function encode(file:File){
  const data=new Uint8Array(await file.arrayBuffer());
  let value='';
  for(let i=0;i<data.length;i+=8192)value+=String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(value);
}
type Setup={model:Workspace;draft:DraftSession;edit:(patch:Partial<DraftContent>)=>void;
  close:()=>void;open:()=>void;expired:()=>void;blocked:boolean;demo:boolean};

export function useTaskFiles({model,draft,edit,open,close,expired,blocked,demo}:Setup){
  const original=draft.content.files;
  const files=original??[];
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [active,select]=useState<FileRef>();
  const backButton=useRef<HTMLButtonElement>(null);
  const prior=useRef<string|undefined>(undefined);
  const entries=useRef(new Map<string,HTMLButtonElement>());
  const register=(id:string)=>(node:HTMLButtonElement|null)=>{
    if(node)entries.current.set(id,node);
    else entries.current.delete(id);
  };
  useLayoutEffect(()=>{
    const id=prior.current;
    prior.current=active?.id;
    if(!id&&!active)return;
    const el=active?backButton.current:entries.current.get(id!);
    el?.focus({preventScroll:true});
    el?.scrollIntoView({block:'nearest'});
  },[active]);
  const [preview,setPreview]=useState('');
  const [drag,setDrag]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const uploading=useRef(false);
  const path='/api/rooms/'+draft.room+'/files';
  const available=draft.taskFiles&&draft.content.mode;
  const gated=blocked||!!status;
  const fail=(err:unknown)=>{
    if(err instanceof ApiError&&(err.status===401||err.code==='account_changed'))expired();
    else setError(err instanceof Error?err.message:'파일을 처리하지 못했습니다.');
  };
  useEffect(()=>{
    setPreview('');
    if(!active)return;
    let current=true;
    void model.api.request<{content:string}>('GET',path+'/'+active.id)
      .then(v=>{if(current)setPreview(v.content);}).catch(err=>{if(current)fail(err);});
    return ()=>{current=false;};
  },[active,model,path]);
  const upload=async(list:File[])=>{
    if(!list.length||uploading.current)return;
    open();setError('');select(undefined);
    if(!available||blocked){setError('이전 요청을 확인한 뒤 작업 모드에서 첨부하세요.');return;}
    if(files.length+list.length>4){setError('파일은 최대 4개까지 선택하세요.');return;}
    if(list.some(f=>!f.size||f.size>limit)){setError('빈 파일이나 2MB를 넘는 파일은 첨부할 수 없습니다.');return;}
    if([...files,...list].reduce((n,f)=>n+f.size,0)>2*limit){setError('첨부 합계를 4MB 이내로 줄여 주세요.');return;}
    uploading.current=true;
    const staged:FileRef[]=[];
    let added=false;
    try{
      for(const file of list){
        setStatus('준비 중 '+(staged.length+1)+' / '+list.length);
        const data=await encode(file);
        if(model.draft!==draft)throw new Error('대화가 바뀌어 첨부를 중단했습니다.');
        staged.push(await model.api.request<FileRef>('POST',path,{name:file.name,data}));
      }
      if(model.draft!==draft||draft.conflict||!draft.content.mode||draft.content.files!==original)throw new Error('초안이 변경됐습니다. 첨부를 다시 선택하세요.');
      edit({files:[...files,...staged]});added=true;
      if(!await draft.flush()){
        const reason=draft.error;
        if([404,422].includes(draft.saveStatus)){
          const ids=new Set(staged.map(f=>f.id));
          draft.edit({files:draft.content.files?.filter(f=>!ids.has(f.id))});
          added=false;
          await draft.flush();
          setError(reason||'새 파일을 추가하지 못했습니다.');
        }else setError('저장 미확인 · '+reason);
      }
    }catch(err){fail(err);}
    finally{
      if(!added)for(const f of staged)void model.api.request('DELETE',path+'/'+f.id).catch(()=>{});
      uploading.current=false;setStatus('');
    }
  };
  const remove=(f:FileRef)=>{
    setError('');select(undefined);edit({files:files.filter(x=>x.id!==f.id)});
    void draft.flush().then(saved=>{
      if(saved)void model.api.request('DELETE',path+'/'+f.id).catch(()=>{});
    });
  };
  const show=()=>{select(undefined);setError('');open();};
  const back=()=>{setError('');select(undefined);};
  const inspect=(f:FileRef)=>{setError('');setPreview('');select(f);};
  const paste=(e:ClipboardEvent)=>{
    if(!e.clipboardData.files.length)return;
    e.preventDefault();void upload([...e.clipboardData.files]);
  };
  const dropArea={
    'data-drag':drag,
    onDragOver:(e:DragEvent)=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();setDrag(true);}},
    onDragLeave:(e:DragEvent)=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDrag(false);},
    onDrop:(e:DragEvent)=>{setDrag(false);if(e.dataTransfer.files.length){e.preventDefault();void upload([...e.dataTransfer.files]);}}
  };
  const attach=available&&<button className="compose-attach" aria-label="파일 첨부" title="파일 첨부" aria-haspopup="dialog"
    onClick={show} disabled={blocked}><IconPaperclip size={16}/></button>;
  const chip=available&&!!files.length&&<div className="compose-files">
    <button aria-label={'첨부 확인 · '+fileSummary(files)} onClick={show}><IconPaperclip size={14}/>
      {files.length>1?<bdi>파일 {files.length}개</bdi>:<FileLabel value={files[0].name}/>} <small>담당자 전용</small></button>
    {files.length===1&&<button disabled={gated} aria-label="첨부 파일 제거" onClick={()=>remove(files[0])}><IconX size={14}/></button>}
  </div>;
  const sheet=<div className="files-sheet">
    {error&&<span className="file-error" role="alert">{error}</span>}
    {status&&<span role="status">{status}</span>}
    {active?<><button ref={backButton} className="compose-role" onClick={back}>‹ 목록 · {active.name}</button>
      {error?null:!preview?<span role="status">읽는 중…</span>:active.kind.startsWith('image/')?
        <img alt={active.name} src={preview}/>:<pre tabIndex={0} aria-label="전달할 본문">{preview}</pre>}</>:
    <>
      {files.map(f=><div className="file-entry" key={f.id}>
        <button ref={register(f.id)} onClick={()=>inspect(f)} aria-label={f.name+' 미리보기'}>
          {f.kind.startsWith('image/')?<IconPhoto size={16}/>:<IconFileText size={16}/>}
          <FileLabel value={f.name}/><small>{format(f)} · {size(f.size)}</small><IconChevronRight size={14}/>
        </button>
        <button onClick={()=>remove(f)} disabled={gated} aria-label={f.name+' 제거'}><IconX size={15}/></button>
      </div>)}
      {files.length<4&&available&&<>
        <input type="file" ref={input} hidden multiple accept={accept} onChange={e=>{
          const chosen=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';void upload(chosen);
        }}/>
        <button className="compose-role file-browse" disabled={gated} onClick={()=>input.current?.click()}>
          <IconPaperclip size={16}/>{files.length?'더 선택':'파일 선택'}<span>{files.length} / 4</span>
        </button>
        {demo&&<button className="compose-role" disabled={gated} onClick={()=>void upload([new File(['# 점검 목록\n- 접은 화면\n- 펼친 화면'], '화면 점검.md',{type:'text/plain'})])}>예시 파일로 체험</button>}
      </>}
      <small>{demo?'체험판은 파일을 브라우저 메모리에만 보관합니다.':'파일은 내 초안에 저장됩니다. 작업 종료 시 서버의 첨부를 삭제합니다.'}</small>
      <small>텍스트·코드, PDF 본문, PNG·JPEG·WebP · 각 2MB, 합계 4MB</small>
      {!!files.length&&<button className="compose-role file-done" onClick={close} disabled={!!status}>완료 · {files.length}개</button>}
    </>}
  </div>;
  return {sheet,chip,attach,dropArea,paste,inspect,register,active,back,busy:!!status,uploading};
}
