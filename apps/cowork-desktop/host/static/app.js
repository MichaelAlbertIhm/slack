'use strict';

// Cowork tasks use a selected Orca chat or local document analysis.
(() => {
  const app = document.querySelector('#app');
  const dialog = document.querySelector('#dialog');
  const toastNode = document.querySelector('#toast');
  const activeStates = new Set(['queued', 'running', 'stop_requested']);
  const labels = { queued: '대기', running: '실행 중', stop_requested: '중지 정리 중', completed: '완료', stopped: '중지됨', interrupted: '중단됨', failed: '실패', detached: '수신 중지' };
  const symbols = { human: '👤', fox: '🦊', owl: '🦉', robot: '🤖', crystal: '💎', plant: '🌱' };
  const objectSymbols = { table: '▤', board: '▥', computer: '▣', studio: '◈' };
  const objectKinds = { table: '협업 테이블', board: '화이트보드', computer: '검색 컴퓨터', studio: '작업실' };
  const S = { catalog: null, room: null, roomId: null, view: 'chat', auth: 'login', connected: 'connected', timer: null, pollBusy: false, generation: 0, draft: '', target: 'all:', pendingMessage: null, delivery: '', lastCatalog: 0, selectedObject: null, messageCursor: 0 };
  let refreshQueue = Promise.resolve();
  const e = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const apiPath = (rid = S.roomId) => `/api/rooms/${encodeURIComponent(rid)}`;
  const token = () => crypto.randomUUID();
  const byId = (id, list) => list.find(x => x.id === id);
  const isAdmin = () => S.room?.room.owner_id === S.catalog?.me.id;
  const member = id => S.room?.members.find(m => m.participant_id === id);
  const agentTasks = id => (S.room?.tasks || []).filter(t => t.agent_id === id && activeStates.has(t.state));
  const owned = a => a.owner_id === S.catalog?.me.id;
  const seconds = n => Number(n || 0) < 60 ? `${Number(n || 0).toFixed(1)}초` : `${Math.floor(n / 60)}분 ${Math.floor(n % 60)}초`;
  const stamp = t => new Date(t * 1000).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  const avatar = (value, cls = '') => `<span class="avatar ${cls}" aria-hidden="true">${String(value || '').startsWith('data:image/') ? `<img src="${e(value)}" alt="">` : e(symbols[value] || value || '👤')}</span>`;
  const button = (action, text, attrs = '', cls = '') => `<button type="button" class="${cls}" data-action="${action}" ${attrs}>${text}</button>`;
  const option = (value, text, selected = false) => `<option value="${e(value)}"${selected ? ' selected' : ''}>${e(text)}</option>`;
  const field = (name, label, value = '', attrs = '') => `<label>${e(label)}<input name="${name}" value="${e(value)}" ${attrs}></label>`;
  const area = (name, label, value = '', attrs = '') => `<label>${e(label)}<textarea name="${name}" ${attrs}>${e(value)}</textarea></label>`;
  const status = (state, text) => `<span class="status-chip tag" data-state="${e(state)}">${e(text || labels[state] || state)}</span>`;
  const sameHTML = (selector, html) => { const node = document.querySelector(selector); if (node && node.innerHTML !== html) node.innerHTML = html; };

  async function api(path, body, method) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const opts = { method: method || (body === undefined ? 'GET' : 'POST'), credentials: 'same-origin', signal: controller.signal, headers: { 'X-Cowork-Request': '1' } };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    try {
      const response = await fetch(path, opts);
      const content = await response.text();
      let value; try { value = JSON.parse(content); } catch { value = content; }
      if (!response.ok) {
        const detail = value && typeof value === 'object' ? value.detail : value;
        const error = new Error(Array.isArray(detail) ? detail.map(x => `${x.loc?.slice(1).join('.') || '입력'}: ${x.msg}`).join('\n') : detail || `요청 실패 (${response.status})`);
        error.status = response.status;
        throw error;
      }
      return value;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('서버 응답이 늦어 확인하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.');
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  function toast(text) {
    toastNode.textContent = text; toastNode.classList.add('show');
    clearTimeout(toastNode.timer); toastNode.timer = setTimeout(() => toastNode.classList.remove('show'), 5000);
  }

  function connection(state) {
    S.connected = state;
    const node = document.querySelector('.connection');
    if (node) { node.dataset.state = state; node.textContent = ({ connected: '동기화됨', reconnecting: '다시 연결 중', offline: '연결 끊김 · 자동 재시도' })[state]; }
  }

  function authPage() {
    clearTimeout(S.timer); S.catalog = null; S.room = null; S.generation++;
    if (dialog.open) dialog.close();
    const register = S.auth === 'register';
    app.innerHTML = `<main id="main-content" tabindex="-1" class="auth-shell"><section class="auth-art"><div class="brand">함께</div><div><h1>같은 공간에서,<br>함께 만드는 성취.</h1><p>사람과 에이전트의 역할, 진행 상황, 기여를 한눈에 확인하는 작업실입니다.</p></div></section><section class="auth-form"><div class="eyebrow">CREW WORKSPACE</div><h2>${register ? '작업실에 합류하기' : '다시 만나 반가워요'}</h2><p>개인 계정으로 팀의 작업실에 참여하세요.</p><div class="tabs" aria-label="계정 메뉴">${button('auth-login', '로그인', `aria-pressed="${!register}"`)}${button('auth-register', '초대받아 가입', `aria-pressed="${register}"`)}</div><form id="auth-form">${field('username', '아이디', '', 'required minlength="3" maxlength="40" autocomplete="username" pattern="[a-zA-Z0-9_.-]+"')}${register ? field('name', '표시 이름', '', 'required maxlength="40" autocomplete="nickname"') : ''}${field('password', '비밀번호', '', `type="password" required ${register ? 'minlength="10"' : ''} maxlength="128" autocomplete="${register ? 'new-password' : 'current-password'}"`)}${register ? field('invite', '참가 코드', '', 'required maxlength="128" autocomplete="off"') : ''}<p class="form-error" role="alert"></p><button class="primary" type="submit">${register ? '계정 만들기' : '로그인'}</button></form><small class="section-gap">Orca 대화에 작업을 연결하고 응답과 진행 상태를 작업실에서 확인할 수 있습니다.</small></section></main>`;
    document.querySelector('#auth-form').addEventListener('submit', async event => {
      event.preventDefault(); const form = event.currentTarget; const submit = form.querySelector('[type=submit]'); submit.disabled = true;
      try { await api(`/api/${register ? 'register' : 'login'}`, Object.fromEntries(new FormData(form))); await start(); }
      catch (error) { form.querySelector('.form-error').textContent = error.message; submit.disabled = false; }
    });
  }

  function shell() {
    app.innerHTML = `<a class="skip-link" href="#main-content">본문으로 건너뛰기</a><header class="topbar"><div class="brand">함께</div><span class="muted">사람과 에이전트의 작업실</span><span class="connection" role="status" data-state="connected">동기화됨</span>${button('theme', '밝기 전환', 'aria-label="밝은 테마와 어두운 테마 전환"', 'plain')}${button('logout', '로그아웃', '', 'plain')}</header><div class="shell"><nav class="left" aria-label="작업실 탐색"><div class="room-nav"><div class="left-title">대화방</div><div class="rooms" id="room-list"></div></div>${button('new-room', '+ 대화방 만들기', '', 'primary')}${button('new-agent', '+ 에이전트 프로필')}<div class="left-bottom"><div id="my-name"></div><p class="muted">모델을 바꿔도 페르소나와 스킬 설정은 유지됩니다.</p></div></nav><main class="room-main" id="main-content" tabindex="-1"><div id="room-heading"></div><div id="room-content"></div></main><aside class="rail" aria-label="참가자 역할과 스킬"><div class="pane-title"><h2>함께하는 팀</h2><div id="invite-control"></div></div><div id="roster" class="roster-list"></div><div class="rail-footer"><strong>실제 기능 범위</strong><p>Orca에 연결한 프로필은 실제 대화로 작업을 전달합니다. 모델과 도구 권한은 Orca 설정을 따릅니다. 미연결 프로필은 로컬 문서 집계를 실행합니다.</p></div></aside></div>`;
    renderCatalog(); renderRoom(true);
  }

  function renderCatalog() {
    if (!S.catalog) return;
    sameHTML('#room-list', S.catalog.rooms.map(r => button('room', e(r.name), `data-id="${e(r.id)}" aria-current="${S.roomId === r.id}"`, 'room-button')).join('') || '<small class="muted">아직 대화방이 없습니다.</small>');
    sameHTML('#my-name', `<strong>${e(S.catalog.me.name)}</strong><small class="muted"> · @${e(S.catalog.me.username)}</small>`);
  }

  function renderRoster() {
    sameHTML('#invite-control', S.room && isAdmin() ? button('add-member', '+ 추가', '', 'small') : '');
    if (!S.room) { sameHTML('#roster', '<p class="muted">대화방을 만들면 참가자의 역할과 스킬이 여기에 표시됩니다.</p>'); return; }
    sameHTML('#roster', S.room.members.map(m => {
      const p = m.profile; const agent = m.kind === 'agent'; const tasks = agentTasks(p.id);
      const canDrain = agent && (isAdmin() || owned(p));
      const subtitle = agent ? `소유자 ${p.owner_name} · ${p.shared ? '요청 공유' : '소유자만 요청'}` : '사람';
      const state = m.draining ? (tasks.length ? '중지 정리 중 · 제외 대기' : '수신 중지 · 제외 가능') : tasks.length ? `${tasks.length}개 작업 진행` : '새 작업을 기다리는 중';
      const skills = (p.spec?.skills || []);
      let controls = '';
      if (canDrain && !m.draining && tasks.length) controls += button('drain', '작업 중지', `data-id="${e(p.id)}"`, 'small danger');
      if (agent && m.draining && isAdmin()) controls += button('ready', '수신 재개', `data-id="${e(p.id)}" ${tasks.length ? 'disabled title="작업 정리가 끝나면 재개할 수 있습니다."' : ''}`, 'small');
      if (isAdmin() && p.id !== S.room.room.owner_id) controls += button('remove', tasks.length ? '중지 후 제외' : '방에서 제외', `data-id="${e(p.id)}" data-kind="${m.kind}" ${m.draining && tasks.length ? 'disabled title="실행 중인 작업의 정리가 끝나기를 기다립니다."' : ''}`, 'small danger');
      return `<article class="member" data-draining="${!!m.draining}"><button type="button" class="member-main" data-action="profile" data-id="${e(p.id)}" data-kind="${m.kind}" aria-label="${e(p.name)} 프로필 보기">${avatar(p.avatar)}<span><span class="member-name">${e(p.name)}</span><span class="member-role">${e(p.role)}</span></span></button><div class="member-owner muted">${e(subtitle)}</div><div class="member-skills skill-tags">${skills.slice(0, 3).map(s => `<span class="tag" title="${e(s)}">${e(s)}</span>`).join('')}${skills.length > 3 ? `<span class="tag">+${skills.length - 3}</span>` : ''}</div>${agent ? `<p class="member-status">${e(state)}</p>` : ''}<div class="member-actions">${controls}</div></article>`;
    }).join(''));
  }

  function taskRow(t, result = false) {
    const live = activeStates.has(t.state); const pct = Math.round(Math.min(1, t.processed / Math.max(1, t.total)) * 100);
    const hints = t.result.findings || 0;
    return `<article class="task-row" data-state="${e(t.state)}"><div class="task-copy"><strong>${e(t.title)}</strong><small>${e(t.requester_name)} → ${e(t.agent_name)} <span class="muted">· 소유자 ${e(t.owner_name)}</span></small><div class="task-meta">${status(t.state)}${hints ? `<span class="tag warning">힌트 ${hints}개</span>` : ''}<span class="muted">${e(byId(t.object_id, S.room.objects)?.name || '작업 공간')}</span></div>${result ? `<p class="result-body">${e(t.result.reason || t.result.text || `${Number(t.result.characters || 0).toLocaleString()}자 검토 · 확인 항목 ${hints}개`)}${t.result.words ? `<br><span class="result-keywords">주요 단어: ${Object.entries(t.result.words).slice(0, 5).map(([w, n]) => `${e(w)} (${n})`).join(', ') || '없음'}</span>` : ''}</p>` : ''}</div><div class="task-stats"><span class="mono">${seconds(t.elapsed_seconds)}</span><small style="display:block">실행 ${seconds(t.active_seconds)}</small>${live && t.result.engine !== 'orca' ? `<div class="meter" role="progressbar" aria-label="${e(t.title)} 처리 진행률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">${Array.from({ length: 10 }, (_, i) => `<i class="${i < pct / 10 ? 'on' : ''}"></i>`).join('')}</div><small>${pct}%</small>` : ''}</div>${live && t.can_stop ? button('stop-task', t.state === 'stop_requested' ? '정리 중' : t.result.engine === 'orca' ? '수신 중지' : '중지', `data-id="${e(t.id)}" ${t.state === 'stop_requested' ? 'disabled' : ''}`, 'small danger') : ''}</article>`;
  }

  function renderRoom(rebuild = false) {
    renderRoster(); renderCatalog();
    if (!S.room) {
      sameHTML('#room-heading', '<div class="eyebrow">YOUR WORKSPACE</div><h1>첫 작업실을 만들어 보세요</h1>');
      sameHTML('#room-content', `<section class="empty panel"><h2>함께할 팀부터 구성해요</h2><p>대화방을 만들고 에이전트 프로필을 추가하면 문서 검토를 시작할 수 있습니다.</p>${button('new-room', '대화방 만들기', '', 'primary')} ${button('new-agent', '에이전트 프로필 만들기')}</section>`);
      return;
    }
    sameHTML('#room-heading', `<div class="heading row between"><div><div class="eyebrow">CREW WORKSPACE</div><h1>${e(S.room.room.name)}</h1><small>${S.room.members.length}명 참여 · ${isAdmin() ? '방 관리자' : '참가자'}</small></div><div class="tabs" aria-label="화면 모드">${[['chat', '대화 보기'], ['map', '협업 현황'], ['results', '결과·기여']].map(([v, title]) => button('view', title, `data-view="${v}" aria-pressed="${S.view === v}"`)).join('')}</div></div>`);
    const content = document.querySelector('#room-content');
    if (rebuild || content.dataset.view !== S.view || content.dataset.room !== S.roomId) {
      content.dataset.view = S.view; content.dataset.room = S.roomId;
      content.innerHTML = `<div class="hint app-notice">작업 요청은 프로필에 연결한 Orca 대화에서 실행합니다. 아래 채팅은 방 참가자에게 공개되는 대화 기록이며, Orca를 호출하려면 작업 요청을 사용하세요.</div><section class="section-gap"><div class="pane-title"><h2>진행 중인 작업</h2>${button('new-task', '+ 작업 요청', '', 'primary')}</div><div id="active-tasks" class="tasks"></div></section><section id="view-panel"></section>`;
      if (S.view === 'chat') {
        document.querySelector('#view-panel').innerHTML = `<section class="panel"><div class="pane-title"><h2>팀 대화</h2><small id="message-count"></small></div><div class="messages" id="messages" role="log" aria-label="대화 메시지" aria-live="polite"></div><form id="composer" class="composer"><label for="message-body">메시지<textarea id="message-body" name="body" maxlength="6000" required placeholder="상황을 공유하거나 도움을 요청하세요."></textarea></label><div class="composer-foot"><label for="message-target">수신 대상<select id="message-target" name="target"></select></label><small>방 전체에 공개 · Ctrl+Enter로 전송</small><button type="submit" class="primary">전송</button></div><div class="delivery-status" role="status" data-state="sent" id="delivery-status"></div></form></section>`;
        document.querySelector('#message-body').value = S.draft;
        document.querySelector('#composer').addEventListener('submit', sendMessage);
        document.querySelector('#message-body').addEventListener('input', event => { S.draft = event.target.value; });
        document.querySelector('#message-body').addEventListener('keydown', event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) { event.preventDefault(); document.querySelector('#composer').requestSubmit(); } });
        document.querySelector('#message-target').addEventListener('change', event => { S.target = event.target.value; });
      }
    }
    sameHTML('#active-tasks', S.room.tasks.filter(t => activeStates.has(t.state)).map(t => taskRow(t)).join('') || '<p class="hint">진행 중인 작업이 없습니다. 완료된 작업은 결과·기여에서 확인할 수 있습니다.</p>');
    if (S.view === 'chat') renderMessages();
    else if (S.view === 'map') renderMap();
    else renderResults();
  }

  function renderMessages() {
    const options = option('all:', '채널 전체') + S.room.members.filter(m => m.participant_id !== S.catalog.me.id).map(m => option(`${m.kind}:${m.participant_id}`, `${m.profile.name} · ${m.kind === 'agent' ? '에이전트' : '사람'}`)).join('');
    sameHTML('#message-target', options);
    const target = document.querySelector('#message-target');
    if (![...target.options].some(o => o.value === S.target)) S.target = 'all:';
    target.value = S.target;
    const container = document.querySelector('#messages');
    const nearEnd = container.scrollHeight - container.scrollTop - container.clientHeight < 65;
    const first = !container.childElementCount;
    const html = S.room.messages.map(m => {
      const recipient = m.target_kind === 'all' ? '채널 전체' : `${m.target_name || member(m.target_id)?.profile.name || '이전 참가자'}에게 · 채널 공개`;
      return `<article class="message" data-message-id="${e(m.id)}">${avatar('human')}<div class="grow"><header><strong>${e(m.sender_name)}</strong><span class="recipient-chip tag">${e(recipient)}</span><time datetime="${new Date(m.created * 1000).toISOString()}">${stamp(m.created)}</time></header><p>${e(m.body)}</p></div></article>`;
    }).join('') || '<p class="empty">첫 메시지로 팀에 인사해 보세요.</p>';
    sameHTML('#messages', html);
    if (first || nearEnd) container.scrollTop = container.scrollHeight;
    sameHTML('#message-count', `최근 ${S.room.messages.length}개`);
    renderDelivery();
  }

  function renderDelivery() {
    const node = document.querySelector('#delivery-status'); if (!node) return;
    node.dataset.state = S.delivery || 'sent';
    node.textContent = S.delivery === 'sending' ? '서버에 전송 중…' : S.delivery === 'failed' ? '전송을 확인하지 못했습니다. 같은 내용으로 다시 전송하면 중복 저장되지 않습니다.' : S.delivery === 'sent' ? '서버 저장 확인됨' : '';
    const form = document.querySelector('#composer');
    if (form) form.querySelector('[type=submit]').disabled = S.delivery === 'sending';
  }

  async function sendMessage(event) {
    event.preventDefault(); if (S.delivery === 'sending') return;
    const form = event.currentTarget; const body = form.elements.body.value.trim(); if (!body) return;
    const [target_kind, target_id] = form.elements.target.value.split(':'); const rid = S.roomId;
    const payload = { body, target_kind, target_id };
    const fingerprint = JSON.stringify([rid, payload]);
    if (S.pendingMessage?.fingerprint !== fingerprint) S.pendingMessage = { fingerprint, client_id: token() };
    S.delivery = 'sending'; renderDelivery();
    try {
      await api(`${apiPath(rid)}/messages`, { ...payload, client_id: S.pendingMessage.client_id });
      S.pendingMessage = null; S.delivery = 'sent';
      if (S.roomId === rid && form.elements.body.value.trim() === body) { S.draft = ''; form.elements.body.value = ''; }
      await refresh();
    } catch (error) { S.delivery = 'failed'; toast(error.message); }
    renderDelivery();
  }

  function renderMap() {
    const objects = S.room.objects;
    const positions = [[37, 50], [61, 31], [76, 51], [53, 74]];
    const html = `<div class="map-toolbar"><h2>공간별 협업</h2>${button('new-object', '+ 작업 공간')}</div><div class="map-window"><div class="map-scene"><img src="/static/assets/room-exact.svg" alt="대화방의 협업 테이블, 화이트보드, 컴퓨터, 작업실 배치">${objects.slice(0, 4).map((o, i) => {
      const tasks = S.room.tasks.filter(t => t.object_id === o.id && activeStates.has(t.state));
      const names = [...new Set(tasks.map(t => t.agent_name))];
      return button('object', `${e(o.name)}<small>${names.length ? e(names.join(' · ')) : '사용 중인 작업 없음'}</small>`, `data-id="${e(o.id)}" style="left:${positions[i][0]}%;top:${positions[i][1]}%"`, `hotspot ${S.selectedObject === o.id ? 'selected' : ''}`);
    }).join('')}</div></div><p class="map-note">진행 중인 작업을 실제 데이터로 표시합니다. 캐릭터 애니메이션은 별도 제작 중이며 이 화면에 아직 연결되지 않았습니다.</p><div class="object-grid">${objects.map(o => {
      const tasks = S.room.tasks.filter(t => t.object_id === o.id && activeStates.has(t.state));
      return button('object', `<span class="object-symbol" aria-hidden="true">${objectSymbols[o.kind]}</span><span><strong>${e(o.name)}</strong><small style="display:block">${tasks.length ? `${tasks.length}개 작업 · ${e(tasks.map(t => t.agent_name).join(', '))}` : objectKinds[o.kind]}</small></span>`, `data-id="${e(o.id)}"`, 'object-card');
    }).join('')}</div>`;
    sameHTML('#view-panel', html);
  }

  function renderResults() {
    const done = S.room.tasks.filter(t => !activeStates.has(t.state));
    const usage = new Map();
    S.room.tasks.forEach(t => {
      const key = `${t.requester_id}:${t.agent_id}`;
      const item = usage.get(key) || { requester: t.requester_name, agent: t.agent_name, owner: t.owner_name, count: 0, seconds: 0, characters: 0 };
      item.count++; item.seconds += t.active_seconds || 0; item.characters += t.result.characters || 0; usage.set(key, item);
    });
    sameHTML('#view-panel', `<section><div class="pane-title"><h2>작업 결과</h2><small>최근 100개 작업 기준</small></div><div class="results">${done.map(t => taskRow(t, true)).join('') || '<p class="hint">완료·중지된 작업이 여기에 쌓입니다.</p>'}</div></section><section class="section-gap panel"><h2>누가 누구의 에이전트를 사용했나요?</h2><p class="muted">요청의 경과 시간과 로컬 집계의 처리 문자 수입니다. Orca의 토큰·요금은 아직 수집하지 않습니다.</p>${[...usage.values()].map(u => `<div class="audit"><strong>${e(u.requester)} → ${e(u.agent)}</strong> <span class="muted">소유자 ${e(u.owner)}</span><div>${u.count}개 요청 · 실행 ${seconds(u.seconds)} · ${u.characters.toLocaleString()}자 처리</div></div>`).join('') || '<p class="empty">사용 기록이 없습니다.</p>'}</section><details class="section-gap"><summary>최근 작업실 활동 기록</summary><div>${S.room.audit.map(a => `<div class="audit"><time>${stamp(a.created)}</time> · ${e(a.action)} <small>${e(a.actor_id === S.catalog.me.id ? '나' : member(a.actor_id)?.profile.name || (a.actor_id === 'worker' ? '작업 워커' : '시스템 / 이전 참가자'))}</small></div>`).join('')}</div></details>`);
  }

  function modal(title, content, onSubmit) {
    if (dialog.open) dialog.close();
    dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${e(title)}</h2>${button('close-dialog', '×', 'aria-label="닫기"', 'plain')}</div><div class="dialog-body">${onSubmit ? `<form id="dialog-form">${content}<p class="form-error" role="alert"></p><div class="dialog-actions">${button('close-dialog', '취소')}<button class="primary" type="submit">저장</button></div></form>` : content}</div>`;
    dialog.setAttribute('aria-labelledby', 'dialog-title'); dialog.showModal();
    setTimeout(() => dialog.querySelector('input,textarea,select,button')?.focus(), 0);
    if (onSubmit) dialog.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault(); const form = event.currentTarget; const submit = form.querySelector('[type=submit]');
      submit.disabled = true; dialog.dataset.busy = 'true'; form.querySelector('.form-error').textContent = '';
      try { await onSubmit(new FormData(form), form); dialog.dataset.busy = ''; dialog.close(); await refresh(true); }
      catch (error) { form.querySelector('.form-error').textContent = error.message; submit.disabled = false; dialog.dataset.busy = ''; }
    });
  }

  function agentEditor(a) {
    const spec = a?.spec || {};
    let avatarValue = a?.avatar || 'fox';
    modal(a ? `${a.name} 프로필 편집` : '에이전트 프로필 만들기', `<div class="form-row">${field('name', '이름', a?.name, 'required maxlength="40"')}${field('role', '역할·직책', a?.role, 'required maxlength="80" placeholder="예: 자료 검토 담당"')}</div><div><label>아바타</label><div class="avatar-options">${Object.entries(symbols).filter(([k]) => k !== 'human').map(([k, v]) => button('avatar-choice', v, `data-avatar="${k}" aria-label="${k} 아바타" aria-pressed="${avatarValue === k}"`)).join('')}</div><label class="section-gap">참조 이미지로 프로필 사용<input type="file" name="avatar_file" accept="image/png,image/jpeg,image/webp,image/gif"></label><div id="avatar-preview">${avatar(avatarValue, 'large')}</div><small>2 MB 이하. 이미지 자체를 아바타로 저장합니다.</small></div>${area('persona', '페르소나', spec.persona, 'maxlength="6000" placeholder="이 팀원이 어떤 태도와 전문성을 갖는지 써주세요."')}${area('skills', '특화 스킬 (한 줄에 하나)', (spec.skills || []).join('\n'), 'placeholder="자료 검토\n결과 요약"')}${area('context', '지속 컨텍스트', spec.context, 'maxlength="12000"')}<label class="check"><input type="checkbox" name="shared" ${a?.shared ? 'checked' : ''}>다른 사람이 이 에이전트를 방에 추가하고 작업을 요청하도록 허용</label><details><summary>접근 설정 보관 (아직 실행에 연결되지 않음)</summary><div class="stack"><p class="hint">폴더·MCP·환경변수는 설정만 보관합니다. 비밀값은 입력하지 말고 비밀 저장소 참조명을 사용하세요.</p>${area('folders', '폴더 설정 JSON', JSON.stringify(spec.folders || [], null, 2), 'class="code" placeholder=\'[{"path":"C:/work","mode":"read"}]\'')}${area('mcp', 'MCP 설정 JSON', JSON.stringify(spec.mcp || [], null, 2), 'class="code" placeholder=\'[{"name":"docs","connection_ref":"docs-server"}]\'')}${area('env_refs', '환경변수 참조 JSON', JSON.stringify(spec.env_refs || [], null, 2), 'class="code" placeholder=\'[{"name":"API_KEY","secret_ref":"vault/key"}]\'')}</div></details>`, async data => {
      const parse = name => { try { const value = JSON.parse(data.get(name)); if (!Array.isArray(value)) throw new Error(); return value; } catch { throw new Error(`${name} 설정은 JSON 배열이어야 합니다.`); } };
      const skills = data.get('skills').split('\n').map(s => s.trim()).filter(Boolean);
      if (skills.length > 30 || skills.some(s => s.length > 500)) throw new Error('스킬은 30개 이하, 각각 500자 이하로 작성하세요.');
      await api(a ? `/api/agents/${encodeURIComponent(a.id)}` : '/api/agents', { name: data.get('name'), role: data.get('role'), avatar: avatarValue, shared: data.has('shared'), revision: a?.revision || null, spec: { persona: data.get('persona'), context: data.get('context'), skills, folders: parse('folders'), mcp: parse('mcp'), env_refs: parse('env_refs') } }, a ? 'PUT' : 'POST');
      toast(a ? '프로필을 저장했습니다.' : '에이전트 프로필을 만들었습니다. 방 참가자로 추가해 주세요.');
    });
    dialog.querySelectorAll('[data-action=avatar-choice]').forEach(b => b.addEventListener('click', () => {
      avatarValue = b.dataset.avatar; dialog.querySelectorAll('[data-action=avatar-choice]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); dialog.querySelector('#avatar-preview').innerHTML = avatar(avatarValue, 'large');
    }));
    dialog.querySelector('[name=avatar_file]').addEventListener('change', async event => {
      const file = event.target.files[0]; if (!file) return;
      if (file.size > 2 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) { toast('PNG·JPEG·WebP·GIF 이미지 2 MB 이하를 선택하세요.'); event.target.value = ''; return; }
      const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); }).catch(() => null);
      if (!data) { toast('이미지를 읽지 못했습니다.'); return; }
      avatarValue = data; dialog.querySelector('#avatar-preview').innerHTML = avatar(data, 'large'); dialog.querySelectorAll('[data-action=avatar-choice]').forEach(x => x.setAttribute('aria-pressed', 'false'));
    });
  }

  function profile(id, kind) {
    const p = member(id)?.profile || byId(id, S.catalog.agents); if (!p) return;
    if (kind === 'human') { modal(p.name, `<div class="row">${avatar('human', 'large')}<div><h3>${e(p.name)}</h3><p>${e(p.role)}</p></div></div><p class="hint section-gap">사람의 역할과 스킬을 직접 편집하는 기능은 아직 제공하지 않습니다.</p>`); return; }
    const spec = p.spec || {};
    modal(p.name, `<div class="row">${avatar(p.avatar, 'large')}<div><h3>${e(p.name)}</h3><p>${e(p.role)}</p><small>소유자 ${e(p.owner_name)} · ${p.shared ? '다른 참가자 요청 허용' : '소유자만 요청'}</small></div></div><div class="profile-section"><h3>페르소나</h3><pre>${e(spec.persona || '아직 작성되지 않았습니다.')}</pre></div><div class="profile-section"><h3>특화 스킬</h3><ul>${(spec.skills || []).map(s => `<li>${e(s)}</li>`).join('') || '<li>등록된 스킬이 없습니다.</li>'}</ul></div>${owned(p) ? `<div class="profile-section"><h3>지속 컨텍스트</h3><pre>${e(spec.context || '없음')}</pre></div><div class="profile-section"><h3>실행 연결</h3><p>${e(p.binding?.provider || '제공자 미설정')} · ${e(p.binding?.model || '모델 미설정')}</p><small>${p.capability_status === 'orca' ? 'Orca 대화 연결됨 · 모델·도구 권한은 Orca에서 관리' : '로컬 문서 집계 · Orca 미연결'}</small><p class="section-gap">폴더 ${(spec.folders || []).length}개 · MCP ${(spec.mcp || []).length}개 · 환경변수 참조 ${(spec.env_refs || []).length}개</p></div><div class="dialog-actions section-gap">${button('edit-agent', '프로필 편집', `data-id="${e(p.id)}"`)}${button('binding', '실행 연결', `data-id="${e(p.id)}"`, 'primary')}</div>` : '<p class="hint section-gap">세부 컨텍스트와 접근 설정은 소유자에게만 보입니다.</p>'}`);
  }

  function createRoom() {
    modal('새 대화방', `${field('name', '대화방 이름', '', 'required maxlength="80" placeholder="예: 우주선 제품팀"')}<div><label>함께 시작할 에이전트</label><div class="choices">${S.catalog.agents.map(a => `<label class="choice"><input type="checkbox" name="agents" value="${e(a.id)}">${avatar(a.avatar)}<span class="grow"><strong>${e(a.name)}</strong><small style="display:block">${e(a.role)} · 소유자 ${e(a.owner_name)}</small></span></label>`).join('') || '<p class="hint">에이전트 없이 먼저 방을 만들고 나중에 추가할 수 있습니다.</p>'}</div></div>`, async data => {
      const result = await api('/api/rooms', { name: data.get('name'), agents: data.getAll('agents') }); S.roomId = result.id; S.room = null; S.generation++; S.draft = ''; S.target = 'all:';
    });
  }

  function addMember() {
    const present = new Set(S.room.members.map(m => `${m.kind}:${m.participant_id}`));
    const choices = [...S.catalog.agents.map(p => ({ kind: 'agent', p })), ...S.catalog.humans.map(p => ({ kind: 'human', p }))].filter(({ kind, p }) => !present.has(`${kind}:${p.id}`));
    if (!choices.length) { modal('팀원 추가', `<p class="hint">추가할 참가자가 없습니다. 새 에이전트 프로필을 먼저 만들어 주세요.</p>${button('new-agent', '프로필 만들기', '', 'primary')}`); return; }
    const rid = S.roomId;
    modal('팀원 추가', `<label>참가자<select name="participant">${choices.map(({ kind, p }) => option(`${kind}:${p.id}`, `${p.name} · ${kind === 'human' ? '사람' : `${p.role} / 소유자 ${p.owner_name}`}`)).join('')}</select></label><p class="hint">공유된 다른 계정의 에이전트도 추가할 수 있습니다. 실제 요청 가능 여부는 소유자의 공유 설정을 따릅니다.</p>`, async data => { const [kind, participant_id] = data.get('participant').split(':'); await api(`${apiPath(rid)}/members`, { kind, participant_id }); });
  }

  function requestTask(objectId) {
    const agents = S.room.members.filter(m => m.kind === 'agent' && !m.draining && (owned(m.profile) || m.profile.shared));
    const objects = S.room.objects.filter(o => ['table', 'studio'].includes(o.kind));
    if (!agents.length) { modal('작업 요청', `<p class="hint">요청 가능한 에이전트가 없습니다. 공유된 에이전트를 추가하거나 수신 중지 상태를 해제해 주세요.</p>${isAdmin() ? button('add-member', '팀원 추가', '', 'primary') : ''}`); return; }
    const rid = S.roomId; const client_id = token();
    modal('작업 요청', `<p class="hint">Orca 연결 프로필은 요청·페르소나·스킬 설명·컨텍스트를 해당 대화에 전송합니다. 결과는 이 방의 참가자에게 공개됩니다. 미연결 프로필은 로컬 문서 집계를 실행합니다.</p><div class="form-row"><label>담당 에이전트<select name="agent_id">${agents.map(m => option(m.profile.id, `${m.profile.name} · ${m.profile.capability_status === 'orca' ? 'Orca' : '로컬 집계'} · 소유자 ${m.profile.owner_name}`)).join('')}</select></label><label>작업 공간<select name="object_id">${objects.map(o => option(o.id, o.name, o.id === objectId)).join('')}</select></label></div>${field('title', '작업 제목', '', 'required maxlength="100"')}${area('text', '요청 내용·참고 문서', '', 'required maxlength="100000" style="min-height:180px"')}<p class="muted">Orca 작업의 수신 중지는 결과 수신만 종료합니다. 실행을 멈추려면 Orca에서 직접 중지하세요. 요청자·소유자·방 관리자가 수신을 중지할 수 있습니다.</p>`, async data => { await api(`${apiPath(rid)}/tasks`, { title: data.get('title'), text: data.get('text'), agent_id: data.get('agent_id'), object_id: data.get('object_id'), client_id }); toast('작업을 대기열에 넣었습니다.'); });
  }

  function objectDialog(id) {
    const o = byId(id, S.room.objects); if (!o) return; S.selectedObject = id;
    const tasks = S.room.tasks.filter(t => t.object_id === id && activeStates.has(t.state));
    modal(o.name, `<div class="row"><span class="object-symbol">${objectSymbols[o.kind]}</span><p>${objectKinds[o.kind]}</p></div><p class="hint section-gap">${o.kind === 'computer' ? '검색용 공간입니다. 실제 검색 연결은 아직 제공하지 않습니다.' : o.kind === 'board' ? '팀의 메모와 공유할 맥락을 기록하세요.' : '에이전트에게 작업을 요청할 수 있습니다.'}</p><div class="profile-section"><h3>공유 메모</h3><pre>${e(o.note || '아직 메모가 없습니다.')}</pre></div><div class="section-gap">${tasks.map(t => `<p>${e(t.requester_name)} → ${e(t.agent_name)} · ${e(t.title)} ${status(t.state)}</p>`).join('') || '<p class="muted">현재 작업이 없습니다.</p>'}</div><div class="dialog-actions section-gap">${button('edit-object', '메모 편집', `data-id="${e(id)}"`)}${['table', 'studio'].includes(o.kind) ? button('object-task', '작업 요청', `data-id="${e(id)}"`, 'primary') : ''}</div>`);
  }

  async function removeMember(id, kind) {
    const m = member(id); if (!m) return;
    const tasks = kind === 'agent' ? agentTasks(id) : []; const rid = S.roomId;
    modal(tasks.length ? '작업을 중지한 뒤 제외하기' : '방에서 제외하기', `<p><strong>${e(m.profile.name)}</strong>${tasks.length ? `의 진행 중인 작업 ${tasks.length}개를 중지하고 새 요청을 차단합니다. 정리가 끝나면 참가자 목록에서 ‘방에서 제외’를 눌러 주세요.` : '을(를) 이 방에서 제외합니다. 프로필과 기존 작업·대화 기록은 유지됩니다.'}</p>`, async () => {
      await api(tasks.length ? `${apiPath(rid)}/agents/${encodeURIComponent(id)}/drain` : `${apiPath(rid)}/members/${kind}/${encodeURIComponent(id)}`, undefined, tasks.length ? 'POST' : 'DELETE');
      toast(tasks.length ? '작업 중지를 요청했습니다. 정리가 끝나면 제외할 수 있습니다.' : '방에서 제외했습니다.');
    });
    dialog.querySelector('[type=submit]').textContent = tasks.length ? '중지 요청' : '방에서 제외';
  }

  async function act(action, node) {
    const id = node.dataset.id;
    switch (action) {
      case 'auth-login': S.auth = 'login'; authPage(); break;
      case 'auth-register': S.auth = 'register'; authPage(); break;
      case 'theme': document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('cowork-theme', document.documentElement.dataset.theme); } catch {} break;
      case 'close-dialog': if (dialog.dataset.busy !== 'true') dialog.close(); break;
      case 'logout': await api('/api/logout', undefined, 'POST'); S.roomId = null; S.draft = ''; S.pendingMessage = null; authPage(); break;
      case 'new-room': createRoom(); break;
      case 'new-agent': agentEditor(); break;
      case 'edit-agent': agentEditor(member(id)?.profile || byId(id, S.catalog.agents)); break;
      case 'profile': profile(id, node.dataset.kind); break;
      case 'room': if (id !== S.roomId) { S.roomId = id; S.room = null; S.generation++; S.draft = ''; S.target = 'all:'; S.delivery = ''; S.selectedObject = null; await refresh(true); } break;
      case 'view': S.view = node.dataset.view; renderRoom(true); break;
      case 'add-member': addMember(); break;
      case 'new-task': requestTask(); break;
      case 'stop-task': await api(`/api/tasks/${encodeURIComponent(id)}/stop`, undefined, 'POST'); await refresh(); toast('중지 요청을 보냈습니다.'); break;
      case 'drain': await api(`${apiPath()}/agents/${encodeURIComponent(id)}/drain`, undefined, 'POST'); await refresh(); toast('새 작업을 차단하고 진행 중인 작업의 정리를 요청했습니다.'); break;
      case 'ready': await api(`${apiPath()}/agents/${encodeURIComponent(id)}/ready`, undefined, 'POST'); await refresh(); break;
      case 'remove': await removeMember(id, node.dataset.kind); break;
      case 'object': objectDialog(id); break;
      case 'object-task': requestTask(id); break;
      case 'new-object': {
        const rid = S.roomId; modal('작업 공간 추가', `${field('name', '공간 이름', '', 'required maxlength="80"')}<label>종류<select name="kind">${Object.entries(objectKinds).map(([k, v]) => option(k, v)).join('')}</select></label>`, async data => { await api(`${apiPath(rid)}/objects`, Object.fromEntries(data)); }); break;
      }
      case 'edit-object': {
        const o = byId(id, S.room.objects); const rid = S.roomId;
        modal('공유 메모 편집', `${field('name', '공간 이름', o.name, 'required maxlength="80"')}${area('note', '메모', o.note, 'maxlength="12000"')}`, async data => { await api(`${apiPath(rid)}/objects/${encodeURIComponent(id)}`, { ...Object.fromEntries(data), revision: o.revision }, 'PUT'); }); break;
      }
      case 'binding': {
        const a = member(id)?.profile || byId(id, S.catalog.agents);
        let sessions = [], error = '';
        if (S.catalog.can_connect_orca) {
          try { sessions = (await api('/api/orca/sessions')).sessions; }
          catch (err) { error = err.message; }
        }
        modal('실행 연결', `<p class="hint">프로필의 페르소나·스킬·컨텍스트를 유지한 채 실행할 Orca 대화를 선택하세요. 해당 대화의 기존 맥락과 모델·도구 권한이 적용됩니다.</p>${error ? `<p class="form-error">${e(error)}</p>` : ''}${!S.catalog.can_connect_orca ? '<p class="hint">Orca 연결은 서버에서 지정한 운영 계정이 설정할 수 있습니다.</p>' : ''}<label>실행 대상<select name="orca_session_id">${option('', '로컬 문서 집계', !a.binding?.orca_session_id)}${sessions.map(s => option(s.orcaSessionId, `${s.title || s.orcaSessionId} · ${s.workspace || ''} · ${s.agent} · ${s.state}`, s.orcaSessionId === a.binding?.orca_session_id)).join('')}</select></label><p class="muted">모델 변경은 Orca에서 수행하세요. 같은 대화는 하나의 프로필에만 연결할 수 있습니다.</p>`, async data => {
          const session = data.get('orca_session_id');
          await api(`/api/agents/${encodeURIComponent(id)}/binding`, { provider: session ? 'orca' : '', orca_session_id: session, revision: a.revision }, 'PUT');
        }); break;
      }
    }
  }

  document.addEventListener('click', async event => {
    const node = event.target.closest('[data-action]'); if (!node || node.disabled) return;
    const action = node.dataset.action; if (action === 'avatar-choice') return;
    if (dialog.dataset.busy === 'true' && dialog.contains(node)) return;
    node.disabled = true;
    try { await act(action, node); } catch (error) { if (error.status === 401) authPage(); toast(error.message); } finally { if (node.isConnected) node.disabled = false; }
  });
  dialog.addEventListener('cancel', event => { if (dialog.dataset.busy === 'true') event.preventDefault(); });

  function refresh(catalog = false) {
    refreshQueue = refreshQueue.catch(() => {}).then(() => refreshNow(catalog));
    return refreshQueue;
  }

  async function refreshNow(catalog = false) {
    const generation = S.generation;
    const fetchCatalog = catalog || !S.catalog || Date.now() - S.lastCatalog > 10000;
    const nextCatalog = fetchCatalog ? await api('/api/state') : S.catalog;
    if (generation !== S.generation) return;
    S.catalog = nextCatalog;
    if (fetchCatalog) S.lastCatalog = Date.now();
    if (!S.catalog.rooms.some(r => r.id === S.roomId)) S.roomId = S.catalog.rooms[0]?.id || null;
    const rid = S.roomId;
    const initial = !S.room || S.room.room.id !== rid;
    let room = rid ? await api(`${apiPath(rid)}${initial ? '' : '?include_messages=false'}`) : null;
    if (generation !== S.generation || rid !== S.roomId) return;
    if (room) {
      if (initial) S.messageCursor = room.message_cursor || room.messages.at(-1)?.seq || 0;
      else {
        const messages = new Map(S.room.messages.map(m => [m.seq, m]));
        let cursor = S.messageCursor;
        // Bound each catch-up pass; a busy channel continues from the same cursor next poll.
        for (let page = 0; page < 5; page++) {
          let batch;
          try { batch = await api(`${apiPath(rid)}/messages?after=${cursor}&limit=100`); }
          catch (error) {
            if (error.status !== 409) throw error;
            room = await api(apiPath(rid)); messages.clear(); room.messages.forEach(m => messages.set(m.seq, m)); cursor = room.message_cursor; break;
          }
          if (generation !== S.generation || rid !== S.roomId) return;
          batch.messages.forEach(m => messages.set(m.seq, m));
          cursor = batch.next_seq;
          if (!batch.has_more) break;
        }
        room.messages = [...messages.values()].sort((a, b) => a.seq - b.seq).slice(-500);
        S.messageCursor = cursor;
      }
    }
    S.room = room; connection('connected');
    if (!document.querySelector('.shell')) shell(); else renderRoom();
  }

  async function poll() {
    clearTimeout(S.timer);
    if (!S.catalog || S.pollBusy) return;
    S.pollBusy = true;
    try { await refresh(); }
    catch (error) { if (error.status === 401) { authPage(); return; } connection(navigator.onLine ? 'reconnecting' : 'offline'); }
    finally { S.pollBusy = false; }
    if (S.catalog) S.timer = setTimeout(poll, document.hidden ? 10000 : S.connected === 'connected' ? 1500 : 4000);
  }

  async function start() {
    clearTimeout(S.timer);
    try { await refresh(true); S.timer = setTimeout(poll, 1500); }
    catch (error) { if (error.status === 401) authPage(); else { app.innerHTML = `<main id="main-content" class="empty"><h1>작업실에 연결하지 못했습니다</h1><p>${e(error.message)}</p>${button('reload', '다시 시도')}</main>`; app.querySelector('[data-action=reload]').addEventListener('click', start, { once: true }); } }
  }

  try { document.documentElement.dataset.theme = localStorage.getItem('cowork-theme') === 'light' ? 'light' : 'dark'; } catch {}
  window.addEventListener('online', () => { if (S.catalog) { connection('reconnecting'); clearTimeout(S.timer); S.timer = setTimeout(poll, 0); } });
  window.addEventListener('offline', () => connection('offline'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.catalog) { clearTimeout(S.timer); S.timer = setTimeout(poll, 0); } });
  start();
})();
