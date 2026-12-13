"""Instruction skills and enforceable runtime restrictions are separate contracts."""
import json
from typing import Literal
from fastapi import Depends,HTTPException
from pydantic import BaseModel,ConfigDict,Field

COMMON = [
    {'id':'web_search','name':'웹 검색·출처 검증','instructions':'필요한 최신 사실을 검색하고 원 출처와 확인 시점을 남긴다.'},
    {'id':'file_read','name':'파일 읽기·근거 추출','instructions':'허용된 파일을 읽고 경로·구간·원문 근거를 보존한다.'},
    {'id':'file_write','name':'파일 쓰기·수정','instructions':'허용된 범위에서 변경하고 기존 사용자 작업을 보존하며 결과를 확인한다.'},
    {'id':'shell','name':'셸·실행 검증','instructions':'허용된 명령을 실행하고 종료 코드와 검증 결과를 기록한다.'},
    {'id':'browser','name':'브라우저 조작','instructions':'허용된 화면 작업을 수행하고 로그인·민감한 확정 단계는 사용자에게 연결한다.'},
    {'id':'evidence','name':'자료 요약·근거 정리','instructions':'관측 사실, 추정, 미확인 사항을 구분하고 출처를 연결한다.'},
    {'id':'handoff','name':'인계·협업','instructions':'목표·완료 조건·현재 상태·결과물·남은 일을 명시해 인계한다.'},
    {'id':'review','name':'검토·상호 피드백','instructions':'과업의 지시와 수행 품질을 근거에 따라 평가하고 구체적 개선 행동을 제안한다.'},
]


class CustomSkill(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    id: str=Field(pattern=r'^[a-z][a-z0-9_-]{1,50}$')
    name: str=Field(min_length=1,max_length=80)
    instructions: str=Field(min_length=1,max_length=4000)
    enabled: bool=True


class SkillsInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    revision: int
    disabled: list[str]=Field(default_factory=list,max_length=8)
    custom: list[CustomSkill]=Field(default_factory=list,max_length=20)
    deny_tools: list[Literal['web_search','file_read','file_write','shell','browser','network','external_mcp']]=Field(default_factory=list,max_length=7)


class Skills:
    def __init__(self,app,store,actor):
        with store.db(True) as c:
            c.execute('CREATE TABLE IF NOT EXISTS agent_skill_configs(agent_id TEXT PRIMARY KEY REFERENCES agents(id),config TEXT)')

        @app.put('/api/agents/{aid}/skills')
        def save(aid: str,body: SkillsInput,user=Depends(actor)):
            ids=[s.id for s in body.custom]
            if set(body.disabled)-{s['id'] for s in COMMON} or len(ids)!=len(set(ids)) or set(ids)&{s['id'] for s in COMMON}:
                raise HTTPException(422,'스킬 ID 또는 기본 스킬 목록을 확인하세요.')
            with store.db(True) as c:
                a=c.execute('SELECT * FROM agents WHERE id=? AND owner_id=?',(aid,user['id'])).fetchone()
                if not a:
                    raise HTTPException(403,'작업자 소유자만 스킬과 실행 정책을 바꿀 수 있습니다.')
                if a['revision']!=body.revision:
                    raise HTTPException(409,'프로필이 변경되었습니다. 다시 열어 주세요.')
                if 'deny_tools' not in body.model_fields_set:
                    body.deny_tools=self.config(c,aid).get('deny_tools',[])
                c.execute('INSERT INTO agent_skill_configs VALUES(?,?) ON CONFLICT(agent_id) DO UPDATE SET config=excluded.config',
                          (aid,body.model_dump_json(exclude={'revision'})))
                c.execute('UPDATE agents SET revision=revision+1 WHERE id=?',(aid,))
                store.audit(c,None,user['id'],'agent.skills.changed',aid)
            return {'ok':True}

    @staticmethod
    def config(c,aid):
        r=c.execute('SELECT config FROM agent_skill_configs WHERE agent_id=?',(aid,)).fetchone()
        return Skills.parse_config(r[0] if r else None)

    @staticmethod
    def parse_config(raw):
        return json.loads(raw) if raw else {'disabled':[],'custom':[],'deny_tools':[]}

    @staticmethod
    def validate(config,binding):
        # The existing Codex connector always uses a read-only sandbox. Other
        # per-tool blocks have no verified enforcement channel in these adapters.
        supported={'file_write'} if binding.get('provider')=='codex' else ({'web_search','file_read','file_write','shell','browser','network','external_mcp'} if binding.get('provider') in ('local_api','claude_code') else set())
        unsupported=set(config.get('deny_tools',[]))-supported
        if unsupported:
            raise HTTPException(409,'현재 연결에서 강제할 수 없는 도구 차단입니다: '+', '.join(sorted(unsupported))+'. 실행하지 않았습니다.')


def instructions(config):
    skills=[s for s in COMMON if s['id'] not in config.get('disabled',[])]+[s for s in config.get('custom',[]) if s.get('enabled',True)]
    return '\n'.join(s['name']+': '+s['instructions'] for s in skills)
