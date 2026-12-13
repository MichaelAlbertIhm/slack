"""Native API formats for owner-only text generation. No secrets in URLs or errors."""
import re
from urllib.parse import urlencode

from fastapi import HTTPException

COMPAT = 'openai_compatible'
ROOTS = {'anthropic':'https://api.anthropic.com/v1',
         'gemini':'https://generativelanguage.googleapis.com/v1beta'}


def endpoint(kind, url):
    if kind!=COMPAT and (kind not in ROOTS or url!=ROOTS[kind]):
        raise HTTPException(422,'공식 API 주소가 일치하지 않습니다.')


def auth(kind, key):
    if kind==COMPAT:
        return {'Authorization':'Bearer '+key} if key else {}
    if not key:
        raise HTTPException(422,'API 키가 필요합니다.')
    if kind=='anthropic':
        return {'x-api-key':key,'anthropic-version':'2026-10-21'}
    if kind=='gemini':
        return {'x-goog-api-key':key}
    raise HTTPException(422,'제공자를 확인하세요.')


def model_id(kind, model):
    if kind!=COMPAT and not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,199}', model):
        raise HTTPException(422,'목록에 표시된 모델 ID를 사용하세요. 경로는 제외하세요.')
    return model


def catalog(kind, get):
    found={}
    path='/models'
    for _ in range(4):
        reply=get(path)
        if kind=='gemini':
            for row in reply.get('models',[]):
                if 'generateContent' in row.get('supportedGenerationMethods',[]):
                    name=row.get('name','').removeprefix('models/')
                    if re.fullmatch(r'[A-Za-z0-9][\w.-]{0,199}',name,re.ASCII):
                        found[name]=None
            cursor=reply.get('nextPageToken')
            field='pageToken'
        else:
            for row in reply.get('data',[]):
                name=row.get('id') if isinstance(row,dict) else None
                if isinstance(name,str) and 0<len(name)<=200 and name.isprintable():
                    found[name]=None
            cursor=reply.get('last_id') if kind=='anthropic' and reply.get('has_more') else None
            field='after_id'
        if not cursor or len(found)>=200:
            break
        path='/models?'+urlencode({field:cursor})
    return list(found)[:200]


def request(kind, model, prompt, images, stream=True):
    model_id(kind,model)
    if kind==COMPAT:
        content=prompt if not images else [
            {'type':'text','text':prompt},*({'type':'image_url','image_url':{'url':url}} for url in images)]
        data={'model':model,'messages':[{'role':'user','content':content}],'stream':stream}
        if not stream:
            data['max_tokens']=32
        return '/chat/completions',data
    parts=[]
    for url in images:
        prefix,data=url.split(';base64,',1)
        mime=prefix.removeprefix('data:')
        if kind=='anthropic':
            parts.append({'type':'image','source':{'type':'base64','media_type':mime,'data':data}})
        else:
            parts.append({'inlineData':{'mimeType':mime,'data':data}})
    if kind=='anthropic':
        parts.append({'type':'text','text':prompt})
        return '/messages',{'model':model,'messages':[{'role':'user','content':parts}],
                            'max_tokens':4096 if stream else 128,'stream':stream}
    if kind=='gemini':
        parts.append({'text':prompt})
        method='streamGenerateContent?alt=sse' if stream else 'generateContent'
        return f'/models/{model}:{method}',{'contents':[{'role':'user','parts':parts}],
            'generationConfig':{'maxOutputTokens':4096 if stream else 256}}
    raise HTTPException(422,'지원하지 않는 API입니다.')


def answer(kind, data):
    if kind=='anthropic':
        if data.get('stop_reason') not in ('end_turn','stop_sequence'):
            raise ValueError()
        return ''.join(x['text'] for x in data['content'] if x['type']=='text')
    if kind=='gemini':
        if data['candidates'][0].get('finishReason')!='STOP':
            raise ValueError()
        return ''.join(x.get('text','') for x in data['candidates'][0]['content']['parts'] if not x.get('thought'))
    return data['choices'][0]['message']['content']


def count(n):
    return type(n) is int and 0<=n<=2**53-1


class NativeStream:
    """Only public text deltas. Hidden reasoning, signatures and tool calls are not chat."""
    def __init__(self,kind):
        self.kind=kind
        self.done=False
        self.started=False
        self.stop=False
        self.counters={}

    def update(self, packet, result):
        if packet.get('error') or packet.get('type')=='error':
            raise HTTPException(502,'제공자에서 응답 생성에 실패했습니다.')
        text=''
        failed=False
        if self.kind=='anthropic':
            event=packet.get('type')
            if event=='message_start':
                self.started=True
                self.counters.update(packet['message'].get('usage') or {})
            elif event=='content_block_start':
                block=packet['content_block']
                if block.get('type')=='text':
                    text=block.get('text','')
                elif 'tool' in block.get('type',''):
                    raise HTTPException(502,'도구가 필요한 응답은 지원하지 않습니다.')
            elif event=='content_block_delta':
                delta=packet['delta']
                if delta.get('type')=='text_delta':
                    text=delta['text']
            elif event=='message_delta':
                self.counters.update(packet.get('usage') or {})
                reason=packet['delta'].get('stop_reason')
                if reason:
                    if reason not in ('end_turn','stop_sequence'):
                        failed=True
                    self.stop=not failed
            elif event=='message_stop':
                self.done=self.started and self.stop
            if event in ('message_delta','message_stop'):
                u=self.counters
                amounts=[u.get('input_tokens'),u.get('output_tokens'),u.get('cache_creation_input_tokens',0),
                         u.get('cache_read_input_tokens',0)]
                if all(map(count,amounts)):
                    result['usage']={'inputTokens':amounts[0]+sum(amounts[2:]),'outputTokens':amounts[1],
                                     'cachedInputTokens':amounts[3],'totalTokens':sum(amounts)}
        elif self.kind=='gemini':
            for choice in packet.get('candidates',[]):
                if choice.get('index',0)!=0:
                    continue
                for part in choice.get('content',{}).get('parts',[]):
                    if 'functionCall' in part:
                        raise HTTPException(502,'도구가 필요한 응답은 지원하지 않습니다.')
                    if not part.get('thought'):
                        text+=part.get('text','')
                reason=choice.get('finishReason')
                if reason and reason!='STOP':
                    failed=True
                self.done=self.done or reason=='STOP'
            u=packet.get('usageMetadata',{})
            numbers=[u.get('promptTokenCount'),u.get('candidatesTokenCount'),u.get('totalTokenCount')]
            if all(map(count,numbers)):
                result['usage']=dict(zip(('inputTokens','outputTokens','totalTokens'),numbers))
                if count(u.get('thoughtsTokenCount')):
                    result['usage']['reasoningOutputTokens']=u['thoughtsTokenCount']
        if text:
            result['text']+=text
            result['activity']='speaking'
            if len(result['text'])>200000:
                raise HTTPException(502,'답변 길이 한도를 넘었습니다.')
        if failed:
            raise HTTPException(502,'모델 출력이 정상적으로 끝나지 않았습니다.')
        return self.done
