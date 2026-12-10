import React, {useEffect, useState} from 'react';
import {ActionIcon, Checkbox, Group, Popover, Portal, Stack, Text, Tooltip} from '@mantine/core';
import {IconLayoutGrid} from '@tabler/icons-react';

export function LayoutLayers() {
  const preset=new URLSearchParams(location.search).get('grid')??'';
  const enabled=(layer:string)=>(preset==='1'&&layer!=='8')||preset.split(',').includes(layer);
  const [fine,setFine]=useState(enabled('8'));
  const [columns,setColumns]=useState(enabled('columns')||enabled('64'));
  const [bounds,setBounds]=useState(enabled('bounds'));
  useEffect(()=>{
    document.documentElement.dataset.layoutBounds=String(bounds);
    const url=new URL(location.href);
    const layers=[columns?'columns':'',fine?'8':'',bounds?'bounds':''].filter(Boolean);
    if(layers.length)url.searchParams.set('grid',layers.join(','));else url.searchParams.delete('grid');
    history.replaceState(null,'',url);
    return ()=>{delete document.documentElement.dataset.layoutBounds;};
  },[fine,columns,bounds]);
  return <>
    <Popover position="bottom-end" width={256} shadow="sm" withinPortal zIndex={1100}>
      <Popover.Target><Tooltip label="정렬 레이어"><ActionIcon className="layout-layer-trigger" size={32} variant="subtle" color="gray" aria-label="정렬 레이어" aria-pressed={fine||columns||bounds}><IconLayoutGrid size={16}/></ActionIcon></Tooltip></Popover.Target>
      <Popover.Dropdown className="layout-layer-menu"><Stack gap={16}>
        <Group justify="space-between"><Text size="sm" fw={600}>정렬 레이어</Text><Text size="xs" c="dimmed" className="grid-breakpoint-label"/></Group>
        <Checkbox label="컬럼 · 거터" checked={columns} onChange={e=>setColumns(e.currentTarget.checked)}/>
        <Checkbox label="8px 세로 리듬" checked={fine} onChange={e=>setFine(e.currentTarget.checked)}/>
        <Checkbox label="영역 경계" checked={bounds} onChange={e=>setBounds(e.currentTarget.checked)}/>
        <Text size="xs" c="dimmed">너비는 컬럼의 배수<br/>거터 16px · 최대 폭 944px<br/>한 줄 24px · 버튼 32px</Text>
      </Stack></Popover.Dropdown>
    </Popover>
    <Portal><div className={`layout-grid-layer ${fine?'grid-fine':''}`} aria-hidden="true">{columns&&<div className="layout-column-frame"><div className="layout-columns">{Array.from({length:12},(_,i)=><span key={i}>{i+1}</span>)}</div></div>}</div></Portal>
  </>;
}
