import React, {useId} from 'react';
import {IconChevronDown} from '@tabler/icons-react';

export function SummaryRow({name,label,value,open,onOpen,children}:{name:string;label:string;
  value:string;open:string|null;onOpen:(name:string|null)=>void;children:React.ReactNode}) {
  const id=useId();const expanded=open===name;
  return <section className={`summary-row ${expanded?'is-open':''}`}>
    <button className="summary-row-heading" aria-label={`${label} 편집`} aria-expanded={expanded}
      aria-controls={id} onClick={()=>onOpen(expanded?null:name)}>
      <span className="summary-label">{label}</span><span className="summary-value" title={value}>{value}</span>
      <IconChevronDown size={16} aria-hidden="true"/>
    </button>
    {expanded&&<div className="summary-row-editor" id={id}>{children}</div>}
  </section>;
}
