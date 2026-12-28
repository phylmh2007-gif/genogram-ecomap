/*!
 * 한눈에 가족도 — 말로 그리는 가계도 · 생태도 (app.js)
 * 무료 · 무로그인 · 서버 전송 0% · localStorage 자동 저장
 */
(function () {
  'use strict';

  var P = window.GenogramParser;
  var R = window.GenogramRenderer;

  var LS_KEY = 'genogram_ecomap_v1';
  var LS_ONBOARD = 'genogram_ecomap_onboarding_v1';
  var MIC_GUIDE = '크롬·삼성 인터넷에서 직접 마이크를 쓰거나, 키보드 마이크 버튼으로 입력할 수 있어요.';
  var MIC_DEFAULT_HINT = '크롬·삼성 인터넷에서 무료로 바로 받아쓰기가 돼요. 실명·전화번호·주소는 적지 마세요.';

  var els = {};
  var state = {
    tab: 'genogram',
    inputMode: 'text',
    model: P.normalizeModel(null),
    selection: null,
    zoom: 'fit',
    lastScale: 1,
    pngBg: '#FFFFFF',
    householdManual: false,
    undoStack: [],
    onboardingStep: 0,
    confirmReset: false,
    confirmResetTimer: null,
    confirmDelete: null,
    confirmDeleteTimer: null,
    lastParsedText: ''
  };

  var parseTimer = null;
  var isComposing = false;
  var toastTimer = null;
  var fontCssCache = null;
  // 연속 녹음 세션은 speech.js(createSession)가 관리한다 — 한 번 누르면 중지할 때까지 끊기지 않는다
  var mic = { supported: false, session: null, timerId: null, startedAt: 0 };

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */
  function $(sel) { return document.querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function debounce(fn, ms) {
    var t;
    return function () { var args = arguments, self = this; clearTimeout(t); t = setTimeout(function () { fn.apply(self, args); }, ms); };
  }
  function toast(msg, ms) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, ms || 2600);
  }
  function icon(name, cls) {
    return '<svg class="icon ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }
  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function personById(id) { return byId(state.model.people, id); }
  function personName(id) { var p = personById(id); return p ? p.name : ''; }
  function nextId(prefix, list) {
    var max = 0;
    list.forEach(function (item) {
      var m = String(item.id || '').match(new RegExp('^' + prefix + '(\\d+)$'));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return prefix + (max + 1);
  }
  function todayStamp() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function safeStore(key, value) {
    try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
  }
  function safeRead(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function safeRemove(key) {
    try { localStorage.removeItem(key); } catch (e) {}
  }

  /* ------------------------------------------------------------------ */
  /* 안드로이드 뒤로가기 대응 — 열린 레이어마다 history 항목 하나        */
  /*  · 화면 상태에서 열린 레이어 id 목록(우선순위 순: 뒤일수록 위)을 계산 */
  /*  · UI로 닫으면 history.back()으로 항목을 정리해 '두 번 눌러야 닫히는' */
  /*    잔여 항목을 남기지 않고, popstate(뒤로가기)면 그 레이어를 닫는다  */
  /* ------------------------------------------------------------------ */
  var BackNav = (function () {
    var KEY = '__backNav';
    var APP = 'genogram-ecomap';
    var stack = [];
    var closers = {};
    var busy = false;
    var pending = false;
    var scheduled = false;
    var started = false;

    function depth() {
      var s = window.history.state;
      return s && s[KEY] === APP && typeof s.d === 'number' ? s.d : 0;
    }

    function run() {
      scheduled = false;
      if (busy || pending) return;
      var d = depth();
      if (!started) {
        started = true;
        // 새로고침·앱 재실행으로 새 문서가 열렸는데 이전 history 항목(d>0)이 남아 있으면
        // 뒤로 보내지 않고 현재 항목을 기준(0)으로 다시 맞춘 뒤, 지금 화면에 필요한 만큼 새로 쌓는다.
        if (d > 0 && stack.length < d) {
          try { window.history.replaceState({ __backNav: APP, d: 0 }, ''); } catch (e) {}
          d = 0;
        }
      }
      if (stack.length > d) {
        for (var i = d + 1; i <= stack.length; i++) {
          try { window.history.pushState({ __backNav: APP, d: i }, ''); } catch (e) {}
        }
      } else if (stack.length < d) {
        pending = true;
        try { window.history.back(); } catch (e) { pending = false; }
      }
    }

    function schedule() {
      if (scheduled) return;
      scheduled = true;
      if (typeof Promise === 'function') Promise.resolve().then(run);
      else setTimeout(run, 0);
    }

    window.addEventListener('popstate', function (e) {
      var s = e.state;
      var d = s && s[KEY] === APP && typeof s.d === 'number' ? s.d : 0;
      if (pending) { pending = false; schedule(); return; }
      var toClose = [];
      while (stack.length > d) toClose.push(stack.pop());
      if (toClose.length) {
        busy = true;
        try {
          for (var i = 0; i < toClose.length; i++) {
            var fn = closers[toClose[i]];
            if (typeof fn === 'function') { try { fn(); } catch (err) {} }
          }
        } finally { busy = false; }
      }
      schedule();
    });

    return {
      register: function (id, fn) { closers[id] = fn; },
      set: function (ids) {
        stack = ids.slice();
        schedule();
      }
    };
  })();

  // 지금 화면 상태에서 열려 있는 레이어를 우선순위 순서로 계산한다(뒤일수록 위에 있다).
  function syncBackNav() {
    var ids = [];
    if (state.tab === 'ecomap') ids.push('tab');
    if (state.inputMode === 'ai') ids.push('mode');
    if (state.selection) ids.push('sheet');
    if (els.exportMenu && !els.exportMenu.hidden) ids.push('export');
    if (els.onboarding && !els.onboarding.hidden) ids.push('onboarding');
    BackNav.set(ids);
  }

  /* ------------------------------------------------------------------ */
  /* init                                                                */
  /* ------------------------------------------------------------------ */
  function init() {
    els = {
      tabGenogram: $('#tabGenogram'), tabEcomap: $('#tabEcomap'),
      btnHelp: $('#btnHelp'), btnExport: $('#btnExport'), exportMenu: $('#exportMenu'),
      modeText: $('#modeText'), modeAi: $('#modeAi'),
      inputCard: $('.input-card'), inputLabelText: $('#inputLabelText'), inputLabelNote: $('#inputLabelNote'),
      inputText: $('#inputText'), sampleRow: $('#sampleRow'), btnMic: $('#btnMic'), btnMicText: $('#btnMicText'),
      btnDraw: $('#btnDraw'), micHint: $('#micHint'), modeHint: $('#modeHint'), chipRow: $('#chipRow'), statBadge: $('#statBadge'),
      btnPrompt: $('#btnPrompt'),
      btnAdd: $('#btnAdd'), btnAddLabel: $('#btnAddLabel'), btnUndo: $('#btnUndo'),
      btnSampleRestore: $('#btnSampleRestore'), btnReset: $('#btnReset'), btnResetLabel: $('#btnResetLabel'),
      canvasWrap: $('#canvasWrap'), diagramHost: $('#diagramHost'), emptyState: $('#emptyState'),
      emptyTitle: $('#emptyTitle'), emptyDesc: $('#emptyDesc'),
      legendGeno: $('#legendGeno'), legendEco: $('#legendEco'),
      zoomOut: $('#zoomOut'), zoomIn: $('#zoomIn'), zoomFit: $('#zoomFit'), zoomPct: $('#zoomPct'),
      sheet: $('#sheet'), sheetBody: $('#sheetBody'),
      btnPng: $('#btnPng'), btnSvg: $('#btnSvg'), btnJsonSave: $('#btnJsonSave'), btnJsonLoad: $('#btnJsonLoad'),
      btnCopySummary: $('#btnCopySummary'), jsonFileInput: $('#jsonFileInput'),
      onboarding: $('#onboarding'), onboardingBackdrop: $('#onboardingBackdrop'), onboardingClose: $('#onboardingClose'),
      onboardingHide: $('#onboardingHide'), onboardDots: $('#onboardDots'), btnOnboardSkip: $('#btnOnboardSkip'),
      btnOnboardPrev: $('#btnOnboardPrev'), btnOnboardNext: $('#btnOnboardNext'),
      toast: $('#toast')
    };

    mic.supported = !!(window.SpeechRecognition || window.webkitSpeechRecognition);

    // 뒤로가기로 닫을 때의 동작 — 가장 위에 열린 레이어부터 순서대로
    BackNav.register('tab', function () { switchTab('genogram'); });
    BackNav.register('mode', function () { setInputMode('text'); });
    BackNav.register('sheet', function () { select(null); });
    BackNav.register('export', function () { closeExportMenu(); });
    BackNav.register('onboarding', function () { closeOnboarding(false); });

    bindEvents();
    detectInAppBrowser();

    var restored = restoreState();
    if (!restored) {
      // 첫 방문: 시안과 같은 가상 예시 1을 기본으로 보여 준다
      var sample = P.SAMPLES[0];
      els.inputText.value = sample.text;
      state.lastParsedText = sample.text;
      state.model = P.parse(sample.text);
      state.tab = 'genogram';
    }
    state.selection = null;
    renderAll(true);

    if (!safeRead(LS_ONBOARD)) openOnboarding(0);

    window.addEventListener('resize', debounce(function () { applyZoom(); }, 120));
  }

  /* ------------------------------------------------------------------ */
  /* persistence                                                         */
  /* ------------------------------------------------------------------ */
  function restoreState() {
    var raw = safeRead(LS_KEY);
    if (!raw) return false;
    try {
      var data = JSON.parse(raw);
      if (!data || !data.model) return false;
      state.model = P.normalizeModel(data.model);
      state.tab = data.tab === 'ecomap' ? 'ecomap' : 'genogram';
      state.inputMode = data.inputMode === 'ai' ? 'ai' : 'text';
      state.zoom = data.zoom === 'fit' || typeof data.zoom === 'number' ? data.zoom : 'fit';
      state.pngBg = data.pngBg === '#F4F5F2' ? '#F4F5F2' : '#FFFFFF';
      state.householdManual = !!data.householdManual;
      if (typeof data.inputText === 'string') els.inputText.value = data.inputText;
      state.lastParsedText = els.inputText.value;
      return true;
    } catch (e) { return false; }
  }

  function saveState() {
    var payload = {
      model: state.model,
      tab: state.tab,
      inputMode: state.inputMode,
      zoom: state.zoom,
      pngBg: state.pngBg,
      householdManual: state.householdManual,
      inputText: els.inputText.value,
      savedAt: Date.now()
    };
    safeStore(LS_KEY, JSON.stringify(payload));
  }

  function pushUndo() {
    state.undoStack.push(JSON.stringify(state.model));
    if (state.undoStack.length > 25) state.undoStack.shift();
  }

  function undo() {
    if (!state.undoStack.length) { toast('되돌릴 수정이 없어요'); return; }
    var snap = state.undoStack.pop();
    try {
      state.model = P.normalizeModel(JSON.parse(snap));
      state.selection = null;
      renderAll();
      toast('마지막 수정을 되돌렸어요');
    } catch (e) { toast('되돌리기에 실패했어요'); }
  }

  function commit(mutator) {
    pushUndo();
    mutator(state.model);
    if (!state.householdManual) state.model.householdName = P.computeHouseholdName(state.model);
    validateSelection();
    renderAll();
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */
  function renderAll(skipSave) {
    renderTabs();
    renderModeUI();
    renderChips();
    renderToolbar();
    renderDiagram();
    renderSheet();
    if (!skipSave) saveState(); else saveState();
  }

  function renderTabs() {
    var isGeno = state.tab === 'genogram';
    els.tabGenogram.classList.toggle('active', isGeno);
    els.tabEcomap.classList.toggle('active', !isGeno);
    els.tabGenogram.setAttribute('aria-selected', isGeno ? 'true' : 'false');
    els.tabEcomap.setAttribute('aria-selected', !isGeno ? 'true' : 'false');
    els.legendGeno.hidden = !isGeno;
    els.legendEco.hidden = isGeno;
    els.btnAddLabel.textContent = isGeno ? '인물 추가' : '자원 추가';
    syncBackNav();
  }

  function renderModeUI() {
    var isAi = state.inputMode === 'ai';
    els.modeText.classList.toggle('active', !isAi);
    els.modeAi.classList.toggle('active', isAi);
    els.modeText.setAttribute('aria-selected', !isAi ? 'true' : 'false');
    els.modeAi.setAttribute('aria-selected', isAi ? 'true' : 'false');
    els.inputCard.classList.toggle('ai-mode', isAi);
    els.sampleRow.hidden = isAi;
    if (els.modeHint) {
      els.modeHint.hidden = isAi;
      els.modeHint.classList.toggle('ai', isAi);
      els.modeHint.textContent = '짧은 핵심 문장으로 뼈대를 먼저 잡는 용도예요. 빠진 선은 그림이나 칩을 눌러 바로 고칠 수 있어요.';
    }
    if (isAi) {
      els.inputLabelText.textContent = 'AI가 정리한 JSON 결과를 붙여넣으세요';
      els.inputLabelNote.textContent = '붙여넣기 파싱';
      els.inputText.placeholder = '{"title":"가상 사례","people":[{"name":"본인","sex":"male","age":17,"index":true}],"unions":[{"a":"부","b":"모","type":"divorced","label":"이혼 2019","children":["본인"]}],"bonds":[{"from":"본인","to":"부","type":"conflict","label":"갈등"}],"resources":[{"name":"학교 상담실","category":"education","tie":"strong","label":"도움"}]}';
      els.btnDraw.lastChild.textContent = '반영하기';
    } else {
      els.inputLabelText.textContent = '한 문단으로 말하거나 적어 주세요 (가상 예시)';
      els.inputLabelNote.textContent = '자동 인식';
      els.inputText.placeholder = '예: 부(52)와 모(48)는 2019년 이혼했고, 현재 조모(76)가 본인(남, 17)을 돌보고 있음. 본인은 부와 갈등, 조모와 밀착. 학교 상담실(도움), 아르바이트(스트레스).';
      els.btnDraw.lastChild.textContent = '그리기';
    }
    if (!mic.supported) {
      // 미지원 브라우저에서도 버튼은 남겨 두되, 누르면 안내한다
    }
    syncBackNav();
  }

  function renderToolbar() {
    els.btnUndo.disabled = state.undoStack.length === 0;
  }

  var SEX_KO = { male: '남', female: '여', unknown: '성별 미상' };

  function unionTypeText(u) {
    var typeKo = P.UNION_TYPE_KO[u.type] || u.type;
    if (!u.label) return typeKo;
    if (u.label.indexOf(typeKo) !== -1) return u.label;
    return typeKo + ' · ' + u.label;
  }

  function renderChips() {
    var m = state.model;
    var st = P.stats(m);
    els.statBadge.textContent = st.people + '명 · 관계 ' + st.relations + ' · 자원 ' + st.resources;
    var html = [];

    if (m.people.length) {
      html.push('<div class="chip-group-label">가족 · ' + m.people.length + '명</div>');
      m.people.forEach(function (p) {
        var bits = [p.name];
        if (p.sex !== 'unknown') bits.push(SEX_KO[p.sex]);
        if (p.age != null) bits.push(String(p.age));
        if (p.index) bits.push('중심');
        if (p.caregiver) bits.push('주양육');
        if (p.deceased) bits.push('사망');
        if (p.note) bits.push(p.note);
        var cls = 'chip' + (p.index ? ' focus' : '');
        html.push('<button type="button" class="' + cls + '" data-chip-type="person" data-chip-id="' + esc(p.id) + '">' + esc(bits.join(' · ')) + '</button>');
      });
    }

    var relChips = [];
    m.unions.forEach(function (u) {
      var a = personName(u.a) || '?';
      if (u.b) {
        var b = personName(u.b) || '?';
        var cls = (u.type === 'divorced' || u.type === 'separated') ? ' warn' : ' indigo';
        var kids = (u.children || []).map(function (id) { return personName(id); }).filter(Boolean);
        var label = a + '–' + b + ' ' + unionTypeText(u);
        if (kids.length) label += ' → ' + kids.join(', ');
        relChips.push('<button type="button" class="chip' + cls + '" data-chip-type="union" data-chip-id="' + esc(u.id) + '">' + esc(label) + '</button>');
      } else if ((u.children || []).length) {
        var kids2 = u.children.map(function (id) { return personName(id); }).filter(Boolean).join(', ');
        relChips.push('<button type="button" class="chip focus" data-chip-type="union" data-chip-id="' + esc(u.id) + '">' + esc(a + ' → ' + kids2) + '</button>');
      }
    });
    m.bonds.forEach(function (b) {
      var cls = (b.type === 'conflict' || b.type === 'cutoff') ? ' warn' : (b.type === 'close' || b.type === 'support') ? ' focus' : '';
      var txt = personName(b.from) + '–' + personName(b.to) + ' ' + (b.label || P.BOND_TYPE_KO[b.type] || b.type);
      relChips.push('<button type="button" class="chip' + cls + '" data-chip-type="bond" data-chip-id="' + esc(b.id) + '">' + esc(txt) + '</button>');
    });
    if (relChips.length) {
      html.push('<div class="chip-group-label">가족 관계 · ' + relChips.length + '</div>');
      html.push(relChips.join(''));
    }

    if (m.resources.length) {
      html.push('<div class="chip-group-label">주변 자원 · ' + m.resources.length + '개</div>');
      m.resources.forEach(function (r) {
        var cls = (r.tie === 'strong') ? ' focus' : (r.tie === 'stressful' || r.tie === 'conflictual') ? ' warn' : (r.tie === 'moderate' || r.tie === 'normal') ? ' indigo' : '';
        var txt = r.name + ' · ' + (r.label || P.TIE_KO[r.tie] || r.tie);
        html.push('<button type="button" class="chip' + cls + '" data-chip-type="resource" data-chip-id="' + esc(r.id) + '">' + esc(txt) + '</button>');
      });
    }

    els.chipRow.innerHTML = html.join('');
  }

  function toRendererSelection() {
    var sel = state.selection;
    if (!sel) return null;
    if (sel.type === 'bond') {
      var b = byId(state.model.bonds, sel.id);
      return b ? { type: 'bond', bond: b } : null;
    }
    if (sel.type === 'union') {
      var u = byId(state.model.unions, sel.id);
      return u ? { type: 'union', union: u } : null;
    }
    return sel;
  }

  function showEmpty(title, desc, isError) {
    els.emptyTitle.textContent = title;
    els.emptyDesc.textContent = desc;
    els.emptyState.classList.toggle('error', !!isError);
    els.emptyState.hidden = false;
  }

  function renderDiagram() {
    var host = els.diagramHost;
    els.emptyState.hidden = true;
    host.innerHTML = '';
    var kind = state.tab;
    var hasContent = kind === 'ecomap' ? state.model.resources.length > 0 : state.model.people.length > 0;
    if (!hasContent) {
      if (kind === 'ecomap') showEmpty('아직 표시할 주변 자원이 없어요', '왼쪽 문단에 “학교 상담실(도움), 아르바이트(스트레스)”처럼 자원과 관계를 적어 보세요.');
      else showEmpty('아직 그린 가계도가 없어요', '왼쪽에 한 문단을 적거나 예시를 눌러 시작해 보세요.');
      els.zoomPct.textContent = '–';
      return;
    }
    try {
      R.renderTo(host, kind, state.model, { selected: toRendererSelection() });
    } catch (err) {
      host.innerHTML = '';
      showEmpty('도표를 그리지 못했어요', (err && err.message ? err.message : '입력 내용을 조금 다듬어 주세요.'), true);
      return;
    }
    applyZoom();
  }

  function applyZoom() {
    var svg = els.diagramHost.querySelector('svg');
    if (!svg) return;
    var vb = svg.viewBox && svg.viewBox.baseVal;
    if (!vb || !vb.width || !vb.height) return;
    var wrap = els.canvasWrap;
    var availW = Math.max(120, wrap.clientWidth - 36);
    var availH = Math.max(140, wrap.clientHeight - 64);
    var fit = Math.min(availW / vb.width, availH / vb.height);
    if (!isFinite(fit) || fit <= 0) fit = 1;
    fit = Math.min(fit, 1.2);
    fit = Math.max(fit, 0.3);
    var scale = state.zoom === 'fit' ? fit : Number(state.zoom) || 1;
    state.lastScale = scale;
    svg.style.width = Math.round(vb.width * scale) + 'px';
    svg.style.height = Math.round(vb.height * scale) + 'px';
    svg.style.maxWidth = state.zoom === 'fit' ? '100%' : 'none';
    els.zoomPct.textContent = Math.round(scale * 100) + '%';
  }

  function validateSelection() {
    var sel = state.selection;
    if (!sel) return;
    if (sel.type === 'person' && !personById(sel.id)) state.selection = null;
    else if (sel.type === 'union' && !byId(state.model.unions, sel.id)) state.selection = null;
    else if (sel.type === 'bond' && !byId(state.model.bonds, sel.id)) state.selection = null;
    else if (sel.type === 'resource' && !byId(state.model.resources, sel.id)) state.selection = null;
    if (state.selection) {
      // 현재 탭과 맞지 않으면 정리
      if (state.tab === 'ecomap' && ['person', 'union', 'bond'].indexOf(state.selection.type) !== -1) state.selection = null;
      if (state.tab === 'genogram' && ['resource', 'center'].indexOf(state.selection.type) !== -1) state.selection = null;
    }
  }

  /* ------------------------------------------------------------------ */
  /* edit sheet                                                          */
  /* ------------------------------------------------------------------ */
  function optionList(items, selected) {
    return items.map(function (it) {
      return '<option value="' + esc(it[0]) + '"' + (String(it[0]) === String(selected) ? ' selected' : '') + '>' + esc(it[1]) + '</option>';
    }).join('');
  }

  var UNION_OPTIONS = [['married', '혼인'], ['divorced', '이혼'], ['separated', '별거'], ['cohabiting', '동거']];
  var BOND_OPTIONS = [['close', '친밀'], ['support', '지지'], ['conflict', '갈등'], ['cutoff', '단절'], ['distant', '소원']];
  var TIE_OPTIONS = [['strong', '강한 지지'], ['moderate', '보통'], ['normal', '연계'], ['weak', '약함'], ['stressful', '스트레스'], ['conflictual', '갈등'], ['broken', '단절']];
  var CATEGORY_OPTIONS = ['education', 'community', 'health', 'mental-health', 'legal', 'government', 'work', 'religion', 'friends', 'other'].map(function (c) {
    return [c, P.RESOURCE_CATEGORY_KO[c]];
  });

  function childChipsHTML(u) {
    var chips = [];
    (u.children || []).forEach(function (cid) {
      var name = personName(cid);
      if (!name) return;
      chips.push('<span class="child-chip">' + esc(name) + '<button type="button" data-action="remove-child" data-union-id="' + esc(u.id) + '" data-child-id="' + esc(cid) + '" aria-label="' + esc(name) + ' 자녀에서 빼기">' + icon('close', 'icon-sm') + '</button></span>');
    });
    if (!chips.length) chips.push('<span class="child-chip plain">자녀 없음</span>');
    var taken = {};
    taken[u.a] = true; if (u.b) taken[u.b] = true;
    (u.children || []).forEach(function (cid) { taken[cid] = true; });
    var candidates = state.model.people.filter(function (p) { return !taken[p.id]; });
    var addSel = '';
    if (candidates.length) {
      addSel = '<select class="select" style="height:26px;width:auto;max-width:130px;font-size:11px;padding:0 22px 0 8px;border-radius:999px" data-child-add="' + esc(u.id) + '" aria-label="자녀 추가">'
        + '<option value="">+ 자녀 추가</option>'
        + candidates.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>'; }).join('')
        + '</select>';
    }
    return chips.join('') + addSel;
  }

  function unionBlockHTML(u, standalone) {
    var a = personById(u.a);
    var b = u.b ? personById(u.b) : null;
    var title = b ? ((a ? a.name : '?') + ' – ' + b.name) : ((a ? a.name : '?') + ' <small>한쪽 부모</small>');
    var head = standalone ? '<div class="sheet-title">' + title + '</div>' : '<span class="rel-name">' + title + '</span>';
    var grid;
    if (b) {
      grid = '<div class="rel-grid">'
        + '<select class="select" data-union-field="type" data-id="' + esc(u.id) + '" aria-label="관계 종류">' + optionList(UNION_OPTIONS, u.type) + '</select>'
        + '<input class="input" data-union-field="label" data-id="' + esc(u.id) + '" value="' + esc(u.label || '') + '" placeholder="예: 이혼 2019" aria-label="관계 메모">'
        + '</div>';
    } else {
      // 한쪽 부모만 있는 관계: 짝(배우자) 추가 + 메모
      var taken = {}; taken[u.a] = true;
      var cands = state.model.people.filter(function (p) { return !taken[p.id]; });
      var partnerSel = '<select class="select" data-partner-add="' + esc(u.id) + '" aria-label="짝 추가"><option value="">짝(배우자) 추가…</option>'
        + cands.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>'; }).join('') + '</select>';
      grid = '<div class="rel-grid">'
        + partnerSel
        + '<input class="input" data-union-field="label" data-id="' + esc(u.id) + '" value="' + esc(u.label || '') + '" placeholder="메모 (예: 혼자 양육)" aria-label="관계 메모">'
        + '</div>';
    }
    var delBtn = '<button type="button" class="mini-x" data-action="delete-union" data-id="' + esc(u.id) + '" title="이 관계 삭제" aria-label="관계 삭제">' + icon('trash', 'icon-sm') + '</button>';
    return '<div class="rel-row" data-union-row="' + esc(u.id) + '">'
      + '<div class="rel-row-top">' + head + (standalone ? '' : delBtn) + '</div>'
      + grid
      + '<div class="child-chips"><span class="rel-name" style="flex:0 0 auto;font-size:10.5px;color:var(--muted);font-weight:700">자녀</span>' + childChipsHTML(u) + '</div>'
      + '</div>';
  }

  function bondBlockHTML(b) {
    var from = personName(b.from) || '?';
    var to = personName(b.to) || '?';
    return '<div class="rel-row" data-bond-row="' + esc(b.id) + '">'
      + '<div class="rel-row-top"><span class="rel-name">' + esc(from + ' – ' + to) + '</span>'
      + '<button type="button" class="mini-x" data-action="delete-bond" data-id="' + esc(b.id) + '" title="관계선 삭제" aria-label="관계선 삭제">' + icon('trash', 'icon-sm') + '</button></div>'
      + '<div class="rel-grid">'
      + '<select class="select" data-bond-field="type" data-id="' + esc(b.id) + '" aria-label="관계 종류">' + optionList(BOND_OPTIONS, b.type) + '</select>'
      + '<input class="input" data-bond-field="label" data-id="' + esc(b.id) + '" value="' + esc(b.label || '') + '" placeholder="예: 갈등" aria-label="관계 메모">'
      + '</div></div>';
  }

  function personSheetHTML(id) {
    var p = personById(id);
    if (!p) return '';
    var m = state.model;
    var unions = m.unions.filter(function (u) { return u.a === p.id || u.b === p.id; });
    var bonds = m.bonds.filter(function (b) { return b.from === p.id || b.to === p.id; });

    var html = '';
    html += '<div class="sheet-head"><div>'
      + '<div class="sheet-kicker">가계도 · 인물 편집</div>'
      + '<div class="sheet-title">' + esc(p.name || '이름 없음') + (p.index ? ' <span class="tag">중심 인물</span>' : '') + '</div>'
      + '<div class="sheet-sub">이름·성별·나이를 고치면 도표에 바로 반영돼요.</div>'
      + '</div><button class="sheet-close" type="button" data-action="close" aria-label="편집 닫기">' + icon('close') + '</button></div>';

    html += '<div class="field"><label>이름 (가명)</label><input class="input" data-field="name" value="' + esc(p.name) + '" placeholder="예: 본인, 조모, 부" maxlength="24"></div>';
    html += '<div class="field-row">'
      + '<div class="field"><label>성별</label><select class="select" data-field="sex">' + optionList([['male', '남성'], ['female', '여성'], ['unknown', '미상']], p.sex) + '</select></div>'
      + '<div class="field"><label>나이</label><input class="input" type="number" inputmode="numeric" min="0" max="120" data-field="age" value="' + (p.age != null ? esc(p.age) : '') + '" placeholder="예: 17"></div>'
      + '</div>';
    html += '<div class="field"><label>상태</label><div class="toggle-row">'
      + '<label class="toggle"><input type="checkbox" data-field="index"' + (p.index ? ' checked' : '') + '>중심 인물</label>'
      + '<label class="toggle"><input type="checkbox" data-field="caregiver"' + (p.caregiver ? ' checked' : '') + '>주양육</label>'
      + '<label class="toggle danger"><input type="checkbox" data-field="deceased"' + (p.deceased ? ' checked' : '') + '>사망</label>'
      + '<label class="toggle"><input type="checkbox" data-field="cohabit"' + (p.cohabit ? ' checked' : '') + '>동거</label>'
      + '</div></div>';
    html += '<div class="field"><label>메모 (이름 아래 표시)</label><input class="input" data-field="note" value="' + esc(p.note || '') + '" placeholder="예: 독립, 중학생" maxlength="40"></div>';

    // 이 인물이 자녀로 속한 관계(부모) 안내
    var asChild = m.unions.filter(function (u) { return (u.children || []).indexOf(p.id) !== -1; });
    if (asChild.length) {
      var parentBits = asChild.map(function (u) {
        var pa = personName(u.a);
        var pb = u.b ? personName(u.b) : '';
        var head = pb ? (pa + ' · ' + pb) : pa;
        return head + (u.label ? ' (' + u.label + ')' : '');
      });
      html += '<p class="sheet-hint" style="margin:0 0 9px">부모·양육 연결: <b>' + esc(parentBits.join(' / ')) + '</b> — 자녀 구성은 이 선을 눌러 바꿀 수 있어요.</p>';
    }

    html += '<div class="sheet-section"><div class="sheet-section-title">부부 · 양육 관계 <small>이혼·별거는 여기서</small></div>';
    if (unions.length) {
      unions.forEach(function (u) { html += unionBlockHTML(u, false); });
    } else {
      html += '<p class="no-rel">아직 연결된 관계가 없어요. 아래에서 상대를 골라 추가해 보세요.</p>';
    }
    // 새 관계 추가 (부부·양육 또는 정서 관계)
    var others = m.people.filter(function (q) { return q.id !== p.id; });
    if (others.length) {
      html += '<div class="add-row">'
        + '<select class="select" id="addRelTarget" aria-label="관계를 맺을 사람">'
        + others.map(function (q) { return '<option value="' + esc(q.id) + '">' + esc(q.name) + '</option>'; }).join('')
        + '</select>'
        + '<select class="select" id="addRelKind" aria-label="관계 종류">'
        + '<optgroup label="부부·동거">' + UNION_OPTIONS.map(function (o) { return '<option value="union:' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</optgroup>'
        + '<optgroup label="정서 관계선">' + BOND_OPTIONS.map(function (o) { return '<option value="bond:' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</optgroup>'
        + '</select>'
        + '<button class="btn btn-primary btn-sm" type="button" data-action="add-relation">추가</button>'
        + '</div>';
    } else {
      html += '<p class="sheet-hint">다른 인물을 추가하면 관계(배우자·부모-자녀·갈등·친밀)를 이어 줄 수 있어요. 부모-자녀 연결은 “부부·양육 관계”의 자녀 추가로 해요.</p>';
    }
    html += '</div>';

    html += '<div class="sheet-section"><div class="sheet-section-title">정서 관계선 <small>친밀·지지·갈등·단절·소원</small></div>';
    if (bonds.length) bonds.forEach(function (b) { html += bondBlockHTML(b); });
    else html += '<p class="no-rel">아직 정서 관계선이 없어요.</p>';
    html += '</div>';

    html += '<div class="sheet-foot"><button class="btn btn-danger btn-sm" type="button" data-action="delete-person" data-id="' + esc(p.id) + '">' + icon('trash', 'icon-sm') + ' 이 인물 삭제</button><span class="note">변경은 자동 저장됩니다</span></div>';
    return html;
  }

  function unionSheetHTML(id) {
    var u = byId(state.model.unions, id);
    if (!u) return '';
    return '<div class="sheet-head"><div>'
      + '<div class="sheet-kicker">가계도 · 관계 편집</div>'
      + unionBlockHTML(u, true)
      + '<div class="sheet-sub" style="margin-top:6px">선을 누르면 이혼·별거·동거와 자녀를 고칠 수 있어요.</div>'
      + '</div><button class="sheet-close" type="button" data-action="close" aria-label="편집 닫기">' + icon('close') + '</button></div>'
      + '<div class="sheet-foot"><button class="btn btn-danger btn-sm" type="button" data-action="delete-union" data-id="' + esc(u.id) + '">' + icon('trash', 'icon-sm') + ' 이 관계 삭제</button><span class="note">변경은 자동 저장됩니다</span></div>';
  }

  function bondSheetHTML(id) {
    var b = byId(state.model.bonds, id);
    if (!b) return '';
    return '<div class="sheet-head"><div>'
      + '<div class="sheet-kicker">가계도 · 정서 관계선</div>'
      + '<div class="sheet-title">' + esc((personName(b.from) || '?') + ' – ' + (personName(b.to) || '?')) + '</div>'
      + '<div class="sheet-sub">친밀·지지·갈등·단절·소원을 바꿀 수 있어요.</div>'
      + '</div><button class="sheet-close" type="button" data-action="close" aria-label="편집 닫기">' + icon('close') + '</button></div>'
      + '<div class="field"><label>관계 종류</label><select class="select" data-bond-field="type" data-id="' + esc(b.id) + '">' + optionList(BOND_OPTIONS, b.type) + '</select></div>'
      + '<div class="field"><label>메모 (선 위에 표시)</label><input class="input" data-bond-field="label" data-id="' + esc(b.id) + '" value="' + esc(b.label || '') + '" placeholder="예: 갈등" maxlength="24"></div>'
      + '<div class="sheet-foot"><button class="btn btn-danger btn-sm" type="button" data-action="delete-bond" data-id="' + esc(b.id) + '">' + icon('trash', 'icon-sm') + ' 이 관계선 삭제</button><span class="note">변경은 자동 저장됩니다</span></div>';
  }

  function resourceSheetHTML(id) {
    var r = byId(state.model.resources, id);
    if (!r) return '';
    return '<div class="sheet-head"><div>'
      + '<div class="sheet-kicker">생태도 · 자원 편집</div>'
      + '<div class="sheet-title">' + esc(r.name || '자원') + '</div>'
      + '<div class="sheet-sub">원이나 연결선을 누르면 강도를 바꿀 수 있어요.</div>'
      + '</div><button class="sheet-close" type="button" data-action="close" aria-label="편집 닫기">' + icon('close') + '</button></div>'
      + '<div class="field"><label>자원 이름</label><input class="input" data-res-field="name" value="' + esc(r.name) + '" placeholder="예: 학교 상담실" maxlength="24"></div>'
      + '<div class="field"><label>분류</label><select class="select" data-res-field="category">' + optionList(CATEGORY_OPTIONS, r.category) + '</select></div>'
      + '<div class="field"><label>관계 강도</label><select class="select" data-res-field="tie">' + optionList(TIE_OPTIONS, r.tie) + '</select></div>'
      + '<div class="field"><label>관계 메모 (선 위에 표시)</label><input class="input" data-res-field="label" value="' + esc(r.label || '') + '" placeholder="예: 정기 지지 · 강함" maxlength="24"></div>'
      + '<div class="field"><label>메모</label><input class="input" data-res-field="note" value="' + esc(r.note || '') + '" placeholder="예: 주 2회 방문" maxlength="40"></div>'
      + '<div class="sheet-foot"><button class="btn btn-danger btn-sm" type="button" data-action="delete-resource" data-id="' + esc(r.id) + '">' + icon('trash', 'icon-sm') + ' 이 자원 삭제</button><span class="note">변경은 자동 저장됩니다</span></div>';
  }

  function centerSheetHTML() {
    var m = state.model;
    var idx = null;
    m.people.forEach(function (p) { if (p.index) idx = p; });
    var members = m.people.filter(function (p) { return p.cohabit || p.caregiver || (idx && p.id === idx.id); });
    return '<div class="sheet-head"><div>'
      + '<div class="sheet-kicker">생태도 · 가운데 가구</div>'
      + '<div class="sheet-title">' + esc(m.householdName || '동거 가구') + '</div>'
      + '<div class="sheet-sub">가운데 원은 중심 인물과 함께 사는 가구를 나타내요.</div>'
      + '</div><button class="sheet-close" type="button" data-action="close" aria-label="편집 닫기">' + icon('close') + '</button></div>'
      + '<div class="field"><label>가구 이름 (가운데 원에 표시)</label><input class="input" data-center-field="householdName" value="' + esc(m.householdName || '') + '" placeholder="예: 본인 · 조모 가구" maxlength="28"></div>'
      + '<div class="sheet-section"><div class="sheet-section-title">함께 사는 사람 <small>가계도에서 자동</small></div>'
      + (members.length ? members.map(function (p) {
        return '<div class="rel-row"><div class="rel-row-top"><span class="rel-name">' + esc(p.name) + ' <small>' + esc((p.age != null ? p.age + '세 · ' : '') + (p.index ? '중심 인물' : p.caregiver ? '주양육' : '동거')) + '</small></span></div></div>';
      }).join('') : '<p class="no-rel">가계도에 중심 인물이 있으면 여기에 표시돼요.</p>')
      + '<p class="sheet-hint">가구 이름을 직접 고치면 이후 인물을 수정해도 유지돼요. 자동 이름으로 되돌리려면 비우고 저장하거나 생태도 탭에서 새로 불러오세요.</p>'
      + '</div>';
  }

  function renderSheet() {
    var sel = state.selection;
    if (!sel) {
      els.sheet.classList.remove('open');
      els.sheet.setAttribute('aria-hidden', 'true');
      els.sheetBody.innerHTML = '';
      syncBackNav();
      return;
    }
    validateSelection();
    sel = state.selection;
    if (!sel) {
      els.sheet.classList.remove('open');
      els.sheet.setAttribute('aria-hidden', 'true');
      els.sheetBody.innerHTML = '';
      syncBackNav();
      return;
    }
    var html = '';
    if (sel.type === 'person') html = personSheetHTML(sel.id);
    else if (sel.type === 'union') html = unionSheetHTML(sel.id);
    else if (sel.type === 'bond') html = bondSheetHTML(sel.id);
    else if (sel.type === 'resource') html = resourceSheetHTML(sel.id);
    else if (sel.type === 'center') html = centerSheetHTML();
    if (!html) {
      state.selection = null;
      els.sheet.classList.remove('open');
      els.sheet.setAttribute('aria-hidden', 'true');
      els.sheetBody.innerHTML = '';
      syncBackNav();
      return;
    }
    els.sheetBody.innerHTML = html;
    els.sheet.classList.add('open');
    els.sheet.setAttribute('aria-hidden', 'false');
    syncBackNav();
  }

  /* ------------------------------------------------------------------ */
  /* selection                                                           */
  /* ------------------------------------------------------------------ */
  function select(sel) {
    state.selection = sel;
    renderDiagram();
    renderSheet();
  }

  function selectFromChip(type, id) {
    if (type === 'resource') {
      state.tab = 'ecomap';
      state.selection = { type: 'resource', id: id };
      state.zoom = 'fit';
    } else {
      state.tab = 'genogram';
      state.selection = { type: type, id: id };
      state.zoom = 'fit';
    }
    renderAll();
    if (window.matchMedia && window.matchMedia('(max-width: 900px)').matches) {
      var pane = document.querySelector('.canvas-pane');
      if (pane && pane.scrollIntoView) pane.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /* ------------------------------------------------------------------ */
  /* parsing & samples                                                   */
  /* ------------------------------------------------------------------ */
  function isMobileView() {
    return !!(window.matchMedia && window.matchMedia('(max-width: 900px)').matches);
  }
  function scrollToCanvas() {
    if (!isMobileView()) return;
    var pane = document.querySelector('.canvas-pane');
    if (pane && pane.scrollIntoView) pane.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function applyParsedModel(model, opts) {
    opts = opts || {};
    state.model = model;
    state.selection = null;
    state.householdManual = false;
    state.zoom = 'fit';
    renderAll();
  }

  function parseTextNow(showFeedback) {
    var text = els.inputText.value;
    if (!text.trim()) {
      if (showFeedback) toast('한 문단을 먼저 적어 주세요');
      return false;
    }
    if (state.inputMode === 'ai') {
      var res = P.parseJsonBridge(text);
      if (!res.ok) { if (showFeedback) toast(res.error, 3200); return false; }
      pushUndo();
      applyParsedModel(res.model);
      if (res.model.warnings && res.model.warnings.length) toast('일부 항목을 건너뛰었어요: ' + res.model.warnings[0], 3600);
      else if (showFeedback) toast('AI 결과를 도표에 반영했어요');
      if (showFeedback) scrollToCanvas();
      return true;
    }
    var parsed = P.parse(text);
    if (!parsed.people.length && !parsed.resources.length) {
      if (showFeedback) toast(parsed.warnings[0] || '인식된 가족·자원이 없어요. 역할(부·모·본인)과 자원을 적어 보세요.', 3200);
      return false;
    }
    pushUndo();
    applyParsedModel(parsed);
    if (showFeedback) {
      var st = P.stats(parsed);
      toast('문단에서 ' + st.people + '명 · 자원 ' + st.resources + '개를 찾아 그렸어요');
      scrollToCanvas();
    }
    return true;
  }

  function onInputChanged() {
    if (isComposing || mic.session) return;
    clearTimeout(parseTimer);
    parseTimer = setTimeout(function () {
      var text = els.inputText.value;
      if (text === state.lastParsedText) return;
      state.lastParsedText = text;
      parseTextNow(false);
    }, 700);
  }

  function loadSample(index, opts) {
    opts = opts || {};
    cancelMic();
    var sample = P.SAMPLES[index] || P.SAMPLES[0];
    if (!opts.silent) pushUndo();
    state.inputMode = 'text';
    if (els.modeText && state.selection) state.selection = null;
    els.inputText.value = sample.text;
    state.lastParsedText = sample.text;
    var model = P.parse(sample.text);
    applyParsedModel(model);
    if (!opts.silent) {
      toast('예시로 그렸어요 · ' + sample.title);
      scrollToCanvas();
    }
  }

  function setInputMode(mode) {
    if (state.inputMode === mode) return;
    if (mic.session) cancelMic();
    state.inputMode = mode;
    renderModeUI();
    saveState();
    if (mode === 'ai') {
      els.inputText.focus();
      toast('AI가 준 JSON을 붙여넣고 “반영하기”를 눌러 주세요', 3000);
    }
  }

  /* ------------------------------------------------------------------ */
  /* mic (Web Speech API) — 한 번 누르면 중지할 때까지 끊기지 않는 연속 녹음 */
  /* ------------------------------------------------------------------ */
  function showMicHint(msg, warn) {
    els.micHint.textContent = msg;
    els.micHint.classList.toggle('warn', !!warn);
  }

  function detectInAppBrowser() {
    var ua = navigator.userAgent || '';
    var inApp = /KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER\(in-app\)|DaumApps|everytime|Pickle/i.test(ua);
    if (inApp) showMicHint(MIC_GUIDE, true);
    else if (!mic.supported) showMicHint('이 브라우저에서는 음성 입력을 지원하지 않아요. ' + MIC_GUIDE, true);
  }

  function micElapsedText(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var m = Math.floor(total / 60);
    var sec = total % 60;
    return m + ':' + (sec < 10 ? '0' : '') + sec;
  }

  function setMicUI(listening) {
    els.btnMic.classList.toggle('listening', !!listening);
    els.btnMic.setAttribute('aria-pressed', listening ? 'true' : 'false');
    els.btnMicText.textContent = listening ? '듣는 중 0:00 · 중지' : '말로 입력';
  }

  function updateMicTimerText() {
    if (!mic.session) return;
    els.btnMicText.textContent = '듣는 중 ' + micElapsedText(Date.now() - mic.startedAt) + ' · 중지';
  }

  function startMicTimer() {
    stopMicTimer();
    mic.startedAt = Date.now();
    updateMicTimerText();
    mic.timerId = setInterval(updateMicTimerText, 1000);
  }

  function stopMicTimer() {
    if (mic.timerId) { clearInterval(mic.timerId); mic.timerId = null; }
  }

  function stopMic() {
    if (mic.session) mic.session.stop();
  }

  // 예시 불러오기·초기화·모드 전환처럼 입력칸 내용이 바뀔 때 녹음을 조용히 버린다
  function cancelMic() {
    if (!mic.session) return;
    var s = mic.session;
    mic.session = null;
    s.cancel();
  }

  function startMic() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (mic.session) { stopMic(); return; }
    if (state.inputMode === 'ai') { toast('AI 붙여넣기 모드에서는 음성 입력 대신 텍스트를 붙여넣어 주세요'); return; }
    if (!SR || !window.GenogramSpeech) { showMicHint(MIC_GUIDE, true); toast('이 브라우저에서는 음성 입력을 쓸 수 없어요', 3000); return; }

    // 한 번 누르면 중지할 때까지: 무음·자동 종료(onend)에도 speech.js가 스스로 다시 연결하고,
    // 재연결 사이 문장도 중복 없이 이어 붙인다. 사용자가 다시 누를 때만 멈춰 그때까지를 반영한다.
    var session = window.GenogramSpeech.createSession({
      SR: SR,
      lang: 'ko-KR',
      baseText: els.inputText.value,
      onListening: function (listening) {
        els.inputText.readOnly = !!listening;
        if (listening) {
          setMicUI(true);
          startMicTimer();
          showMicHint('듣고 있어요… 말씀을 마치면 버튼을 한 번 더 눌러 주세요. 잠깐 멈춰도 저절로 다시 이어 들어요.', false);
        } else {
          stopMicTimer();
          setMicUI(false);
        }
      },
      onUpdate: function (text) {
        els.inputText.value = text;
      },
      onFinish: function (res) {
        if (mic.session === session) mic.session = null;
        stopMicTimer();
        setMicUI(false);
        els.inputText.readOnly = false;
        if (res.reason === 'error') {
          showMicHint(res.message + ' ' + MIC_GUIDE, true);
          toast('마이크를 쓸 수 없어요 · ' + res.message, 4200);
        } else {
          showMicHint(MIC_DEFAULT_HINT, false);
        }
        if (res.changed) {
          els.inputText.value = res.text;
          state.lastParsedText = res.text;
          parseTextNow(true);
        } else if (res.reason !== 'error') {
          toast('들은 말이 없어요. 버튼을 눌러 다시 말씀해 주세요.', 3000);
        }
      }
    });
    mic.session = session;
    session.start();
  }

  /* ------------------------------------------------------------------ */
  /* editing changes from sheet                                          */
  /* ------------------------------------------------------------------ */
  function handleSheetChange(e) {
    var t = e.target;
    if (!t || !t.dataset) return;
    var d = t.dataset;
    var sel = state.selection;
    if (!sel) return;

    // ---- 가계도 인물 ----
    if (d.field && sel.type === 'person') {
      var p = personById(sel.id);
      if (!p) return;
      commit(function (m) {
        var pp = personById(sel.id);
        if (d.field === 'name') pp.name = (t.value || '').trim() || pp.name;
        else if (d.field === 'sex') pp.sex = t.value;
        else if (d.field === 'age') {
          var v = parseInt(t.value, 10);
          pp.age = isNaN(v) ? null : Math.max(0, Math.min(120, v));
        }
        else if (d.field === 'note') pp.note = (t.value || '').trim();
        else if (d.field === 'index' || d.field === 'caregiver' || d.field === 'deceased' || d.field === 'cohabit') {
          pp[d.field] = !!t.checked;
          if (d.field === 'index' && t.checked) {
            m.people.forEach(function (q) { if (q.id !== pp.id) q.index = false; });
          }
        }
      });
      return;
    }

    // ---- 부부·양육 관계 필드 ----
    if (d.unionField) {
      var u = byId(state.model.unions, d.id);
      if (!u) return;
      commit(function () {
        var uu = byId(state.model.unions, d.id);
        if (d.unionField === 'type') uu.type = t.value;
        else if (d.unionField === 'label') uu.label = (t.value || '').trim();
      });
      return;
    }
    if (d.childAdd) {
      var uni = byId(state.model.unions, d.childAdd);
      var childId = t.value;
      if (!uni || !childId) return;
      commit(function (m) {
        var uu = byId(m.unions, d.childAdd);
        // 다른 관계의 자녀로 이미 있으면 정리
        m.unions.forEach(function (o) {
          if (o.id !== uu.id) o.children = (o.children || []).filter(function (c) { return c !== childId; });
        });
        if (childId !== uu.a && childId !== uu.b && uu.children.indexOf(childId) === -1) uu.children.push(childId);
        var pp = personById(childId);
        if (pp) pp.siblingOf = null;
      });
      toast('자녀로 연결했어요');
      return;
    }
    if (d.partnerAdd) {
      var pid = t.value;
      if (!pid) return;
      commit(function () {
        var uu = byId(state.model.unions, d.partnerAdd);
        if (uu && pid !== uu.a) uu.b = pid;
      });
      toast('짝(배우자)을 연결했어요');
      return;
    }

    // ---- 정서 관계선 필드 ----
    if (d.bondField) {
      var b = byId(state.model.bonds, d.id);
      if (!b) return;
      commit(function () {
        var bb = byId(state.model.bonds, d.id);
        if (d.bondField === 'type') {
          var oldDefault = P.BOND_TYPE_KO[bb.type];
          bb.type = t.value;
          if (!bb.label || bb.label === oldDefault) bb.label = P.BOND_TYPE_KO[bb.type];
        } else if (d.bondField === 'label') bb.label = (t.value || '').trim();
      });
      return;
    }

    // ---- 생태도 자원 ----
    if (d.resField && sel.type === 'resource') {
      var r = byId(state.model.resources, sel.id);
      if (!r) return;
      commit(function () {
        var rr = byId(state.model.resources, sel.id);
        if (d.resField === 'name') rr.name = (t.value || '').trim() || rr.name;
        else if (d.resField === 'category') rr.category = t.value;
        else if (d.resField === 'tie') {
          var oldDef = P.TIE_KO[rr.tie];
          rr.tie = t.value;
          if (!rr.label || rr.label === oldDef) rr.label = P.TIE_KO[rr.tie];
        }
        else if (d.resField === 'label') rr.label = (t.value || '').trim();
        else if (d.resField === 'note') rr.note = (t.value || '').trim();
      });
      return;
    }

    // ---- 생태도 가운데 가구 이름 ----
    if (d.centerField === 'householdName') {
      commit(function (m) {
        var v = (t.value || '').trim();
        state.householdManual = !!v;
        m.householdName = v || P.computeHouseholdName(m);
      });
      return;
    }
  }

  function handleSheetClick(e) {
    var btn = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.dataset.action;
    var sel = state.selection;

    if (action === 'close') { select(null); return; }

    if (action === 'add-relation' && sel && sel.type === 'person') {
      var targetSel = $('#addRelTarget');
      var kindSel = $('#addRelKind');
      if (!targetSel || !kindSel) return;
      var targetId = targetSel.value;
      var kind = kindSel.value;
      if (!targetId || targetId === sel.id) return;
      if (kind.indexOf('union:') === 0) {
        var utype = kind.slice(6);
        commit(function (m) {
          var existing = m.unions.filter(function (u) { return u.b && ((u.a === sel.id && u.b === targetId) || (u.a === targetId && u.b === sel.id)); })[0];
          if (existing) { existing.type = utype; }
          else {
            m.unions.push({ id: nextId('u', m.unions), a: sel.id, b: targetId, type: utype, label: '', children: [] });
          }
        });
        toast((P.UNION_TYPE_KO[utype] || '관계') + ' 관계를 연결했어요');
      } else {
        var btype = kind.slice(5);
        commit(function (m) {
          var existing = m.bonds.filter(function (b) { return (b.from === sel.id && b.to === targetId) || (b.from === targetId && b.to === sel.id); })[0];
          if (existing) { existing.type = btype; existing.label = P.BOND_TYPE_KO[btype]; }
          else m.bonds.push({ id: nextId('b', m.bonds), from: sel.id, to: targetId, type: btype, label: P.BOND_TYPE_KO[btype] });
        });
        toast('정서 관계선(' + (P.BOND_TYPE_KO[btype] || btype) + ')을 이었어요');
      }
      return;
    }

    if (action === 'remove-child') {
      var uid = btn.dataset.unionId, cid = btn.dataset.childId;
      commit(function (m) {
        var uu = byId(m.unions, uid);
        if (uu) uu.children = (uu.children || []).filter(function (c) { return c !== cid; });
      });
      return;
    }

    // 삭제류는 두 번 눌러 확인
    if (action === 'delete-person' || action === 'delete-union' || action === 'delete-bond' || action === 'delete-resource') {
      var key = action + ':' + (btn.dataset.id || '');
      if (!state.confirmDelete || state.confirmDelete.key !== key) {
        clearTimeout(state.confirmDeleteTimer);
        state.confirmDelete = { key: key, btn: btn };
        var orig = btn.innerHTML;
        btn.dataset.orig = orig;
        btn.innerHTML = icon('check', 'icon-sm') + ' 정말 삭제할까요? 다시 누르세요';
        state.confirmDeleteTimer = setTimeout(function () {
          if (state.confirmDelete && state.confirmDelete.btn === btn) {
            btn.innerHTML = btn.dataset.orig || btn.innerHTML;
            state.confirmDelete = null;
          }
        }, 3500);
        return;
      }
      clearTimeout(state.confirmDeleteTimer);
      state.confirmDelete = null;
      var id = btn.dataset.id;
      if (action === 'delete-person') {
        commit(function (m) {
          m.people = m.people.filter(function (p) { return p.id !== id; });
          m.unions = m.unions.filter(function (u) { return u.a !== id && u.b !== id; });
          m.unions.forEach(function (u) { u.children = (u.children || []).filter(function (c) { return c !== id; }); });
          m.bonds = m.bonds.filter(function (b) { return b.from !== id && b.to !== id; });
          m.people.forEach(function (p) { if (p.siblingOf === id) p.siblingOf = null; });
          if (m.people.length && !m.people.some(function (p) { return p.index; })) m.people[0].index = true;
        });
        state.selection = null;
        renderSheet();
        toast('인물을 삭제했어요');
      } else if (action === 'delete-union') {
        commit(function (m) { m.unions = m.unions.filter(function (u) { return u.id !== id; }); });
        state.selection = null; renderSheet();
        toast('관계를 삭제했어요');
      } else if (action === 'delete-bond') {
        commit(function (m) { m.bonds = m.bonds.filter(function (b) { return b.id !== id; }); });
        state.selection = null; renderSheet();
        toast('정서 관계선을 삭제했어요');
      } else if (action === 'delete-resource') {
        commit(function (m) { m.resources = m.resources.filter(function (r) { return r.id !== id; }); });
        state.selection = null; renderSheet();
        toast('자원을 삭제했어요');
      }
      return;
    }
  }

  /* ------------------------------------------------------------------ */
  /* add / reset                                                         */
  /* ------------------------------------------------------------------ */
  function addItem() {
    if (state.tab === 'genogram') {
      var n = state.model.people.filter(function (p) { return /^새 인물/.test(p.name); }).length;
      var name = '새 인물' + (n ? ' ' + (n + 1) : '');
      var newId = nextId('p', state.model.people);
      commit(function (m) {
        m.people.push({ id: newId, name: name, role: name, sex: 'unknown', age: null, deceased: false, caregiver: false, index: m.people.length === 0, cohabit: false, note: '', siblingOf: null });
      });
      state.selection = { type: 'person', id: newId };
      renderAll();
      toast('인물을 추가했어요 · 오른쪽 시트에서 이름과 관계를 정해 주세요', 3200);
    } else {
      var rid = nextId('r', state.model.resources);
      commit(function (m) {
        m.resources.push({ id: rid, name: '새 자원', category: 'community', tie: 'moderate', label: '보통', note: '' });
      });
      state.selection = { type: 'resource', id: rid };
      renderAll();
      toast('자원을 추가했어요 · 오른쪽 시트에서 이름과 강도를 정해 주세요', 3200);
    }
  }

  function restoreSample() {
    loadSample(0);
  }

  function resetAll() {
    if (!state.confirmReset) {
      state.confirmReset = true;
      els.btnResetLabel.textContent = '정말 초기화?';
      clearTimeout(state.confirmResetTimer);
      state.confirmResetTimer = setTimeout(function () {
        state.confirmReset = false;
        els.btnResetLabel.textContent = '초기화';
      }, 3200);
      return;
    }
    clearTimeout(state.confirmResetTimer);
    state.confirmReset = false;
    els.btnResetLabel.textContent = '초기화';
    cancelMic();
    pushUndo();
    state.model = P.normalizeModel(null);
    state.selection = null;
    state.householdManual = false;
    els.inputText.value = '';
    state.lastParsedText = '';
    renderAll();
    toast('모두 지웠어요 · “되돌리기”로 되살릴 수 있어요', 3000);
  }

  /* ------------------------------------------------------------------ */
  /* tabs & zoom                                                         */
  /* ------------------------------------------------------------------ */
  function switchTab(tab) {
    if (state.tab === tab) return;
    state.tab = tab;
    state.selection = null;
    state.zoom = 'fit';
    renderAll();
  }

  function zoomStep(delta) {
    var current = state.zoom === 'fit' ? state.lastScale : Number(state.zoom);
    var next = Math.round(Math.max(0.4, Math.min(2.4, current + delta)) * 100) / 100;
    state.zoom = next;
    applyZoom();
    saveState();
  }

  /* ------------------------------------------------------------------ */
  /* onboarding                                                          */
  /* ------------------------------------------------------------------ */
  function openOnboarding(step) {
    state.onboardingStep = step || 0;
    renderOnboarding();
    els.onboarding.hidden = false;
    els.onboardingHide.checked = true;
    syncBackNav();
  }

  function renderOnboarding() {
    var step = state.onboardingStep;
    $$('.step-box', els.onboarding).forEach(function (box) {
      box.classList.toggle('current', Number(box.dataset.step) === step);
    });
    $$('.dot', els.onboardDots).forEach(function (dot, i) {
      dot.classList.toggle('active', i === step);
    });
    els.btnOnboardPrev.hidden = step === 0;
    if (step === 2) {
      els.btnOnboardNext.innerHTML = '시작하기';
    } else {
      els.btnOnboardNext.innerHTML = '다음' + icon('chevron', 'icon-sm');
    }
  }

  function closeOnboarding(skip) {
    if (els.onboardingHide.checked || skip) safeStore(LS_ONBOARD, '1');
    else safeRemove(LS_ONBOARD);
    els.onboarding.hidden = true;
    syncBackNav();
  }

  /* ------------------------------------------------------------------ */
  /* export / import / copy                                              */
  /* ------------------------------------------------------------------ */
  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('이미지를 만들지 못했어요')); };
      img.src = url;
    });
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var res = String(reader.result || '');
        var idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = function () { reject(new Error('글꼴을 읽지 못했어요')); };
      reader.readAsDataURL(blob);
    });
  }

  function getFontCss() {
    if (fontCssCache !== null) return Promise.resolve(fontCssCache);
    if (typeof fetch !== 'function') { fontCssCache = ''; return Promise.resolve(''); }
    return fetch('fonts/PretendardVariable.woff2').then(function (res) {
      if (!res.ok) throw new Error('font fetch failed');
      return res.blob();
    }).then(blobToBase64).then(function (b64) {
      fontCssCache = "@font-face { font-family: 'Pretendard'; src: url(data:font/woff2;base64," + b64 + ") format('woff2-variations'); font-weight: 45 920; font-style: normal; }";
      return fontCssCache;
    }).catch(function () {
      fontCssCache = '';
      return '';
    });
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 800);
  }

  function baseName() {
    return todayStamp() + '_' + (state.tab === 'ecomap' ? '생태도' : '가계도');
  }

  function buildExportXml(bg) {
    var svg = els.diagramHost.querySelector('svg');
    if (!svg) return Promise.resolve(null);
    return getFontCss().then(function (fontCss) {
      return R.serializeForExport(svg, { fontCss: fontCss, background: bg });
    });
  }

  function exportPNG() {
    var svg = els.diagramHost.querySelector('svg');
    if (!svg || !svg.viewBox || !svg.viewBox.baseVal.width) { toast('저장할 도표가 없어요'); return; }
    closeExportMenu();
    var bg = state.pngBg || '#FFFFFF';
    var vb = svg.viewBox.baseVal;
    toast('PNG(2x)를 만드는 중이에요…', 1800);
    buildExportXml(bg).then(function (xml) {
      var blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      return loadImage(url).then(function (img) {
        URL.revokeObjectURL(url);
        var scale = 2;
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vb.width * scale));
        canvas.height = Math.max(1, Math.round(vb.height * scale));
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return new Promise(function (resolve, reject) {
          canvas.toBlob(function (pngBlob) {
            if (pngBlob) resolve(pngBlob); else reject(new Error('PNG 변환 실패'));
          }, 'image/png');
        });
      });
    }).then(function (pngBlob) {
      downloadBlob(pngBlob, baseName() + '_2x.png');
      toast('PNG(2x)로 저장했어요 · 워터마크 없음', 3000);
    }).catch(function (err) {
      toast('PNG 저장 중 문제가 생겼어요: ' + (err && err.message ? err.message : err), 3400);
    });
  }

  function exportSVG() {
    var svg = els.diagramHost.querySelector('svg');
    if (!svg || !svg.viewBox || !svg.viewBox.baseVal.width) { toast('저장할 도표가 없어요'); return; }
    closeExportMenu();
    buildExportXml('#FFFFFF').then(function (xml) {
      if (!xml) { toast('저장할 도표가 없어요'); return; }
      var blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      downloadBlob(blob, baseName() + '.svg');
      toast('SVG로 저장했어요 · 한글 글꼴을 파일 안에 넣었어요', 3000);
    }).catch(function (err) {
      toast('SVG 저장 중 문제가 생겼어요: ' + (err && err.message ? err.message : err), 3400);
    });
  }

  function saveJSON() {
    closeExportMenu();
    var data = {
      app: 'genogram-ecomap',
      type: 'backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      title: state.model.title || '',
      householdName: state.model.householdName || '',
      people: state.model.people,
      unions: state.model.unions,
      bonds: state.model.bonds,
      resources: state.model.resources
    };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, '가계도_백업_' + todayStamp() + '.json');
    toast('JSON 백업 파일을 저장했어요', 2600);
  }

  function importJSONFile(file) {
    if (!file) return;
    cancelMic();
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var obj = JSON.parse(String(reader.result || ''));
        var raw = obj && obj.model ? obj.model : obj;
        if (!raw || typeof raw !== 'object' || (!Array.isArray(raw.people) && !Array.isArray(raw.resources))) {
          toast('이 파일에서는 가계도 데이터를 찾지 못했어요', 3200);
          return;
        }
        var model = P.normalizeModel(raw);
        pushUndo();
        state.model = model;
        state.householdManual = !!(raw.householdName);
        state.selection = null;
        state.zoom = 'fit';
        renderAll();
        var st = P.stats(model);
        toast('불러왔어요 · 인물 ' + st.people + '명 · 자원 ' + st.resources + '개', 3000);
      } catch (e) {
        toast('JSON 파일을 읽지 못했어요: ' + e.message, 3200);
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function copyPrompt() {
    var prompt = P.buildPrompt();
    copyText(prompt).then(function (ok) {
      if (ok) {
        setInputMode('ai');
        toast('프롬프트를 복사했어요 · ChatGPT·Gemini에 붙여넣고 상담 기록을 이어 보내세요', 3600);
      } else {
        // 클립보드가 막힌 환경: textarea에 넣어 직접 복사하게 한다
        state.inputMode = 'ai';
        els.inputText.value = prompt;
        renderModeUI();
        els.inputText.focus();
        els.inputText.select();
        toast('프롬프트를 입력칸에 넣었어요 · 전체 선택했으니 복사(Ctrl+C)해 주세요', 3600);
      }
    });
  }

  function copySummary() {
    closeExportMenu();
    var text = P.describe(state.model);
    copyText(text).then(function (ok) {
      toast(ok ? '텍스트 요약을 복사했어요 · AI 행정실·문서에 붙여넣어 보세요' : '복사가 막혀 있어요. 브라우저 권한을 확인해 주세요', 3000);
    });
  }

  function openExportMenu() {
    els.exportMenu.hidden = false;
    els.btnExport.setAttribute('aria-expanded', 'true');
    syncBackNav();
  }
  function closeExportMenu() {
    els.exportMenu.hidden = true;
    els.btnExport.setAttribute('aria-expanded', 'false');
    syncBackNav();
  }
  function toggleExportMenu() {
    if (els.exportMenu.hidden) openExportMenu(); else closeExportMenu();
  }

  /* ------------------------------------------------------------------ */
  /* events                                                              */
  /* ------------------------------------------------------------------ */
  function bindEvents() {
    // tabs
    els.tabGenogram.addEventListener('click', function () { switchTab('genogram'); });
    els.tabEcomap.addEventListener('click', function () { switchTab('ecomap'); });

    // mode
    els.modeText.addEventListener('click', function () { setInputMode('text'); });
    els.modeAi.addEventListener('click', function () { setInputMode('ai'); });

    // input
    els.inputText.addEventListener('compositionstart', function () { isComposing = true; });
    els.inputText.addEventListener('compositionend', function () { isComposing = false; onInputChanged(); });
    els.inputText.addEventListener('input', onInputChanged);
    els.btnDraw.addEventListener('click', function () { clearTimeout(parseTimer); state.lastParsedText = els.inputText.value; parseTextNow(true); });
    // samples
    els.sampleRow.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-sample]') : null;
      if (!btn) return;
      loadSample(Number(btn.dataset.sample));
    });
    els.btnPrompt.addEventListener('click', copyPrompt);

    // mic
    els.btnMic.addEventListener('click', startMic);
    window.addEventListener('pagehide', cancelMic);

    // chips
    els.chipRow.addEventListener('click', function (e) {
      var chip = e.target.closest ? e.target.closest('[data-chip-type]') : null;
      if (!chip) return;
      selectFromChip(chip.dataset.chipType, chip.dataset.chipId);
    });

    // toolbar
    els.btnAdd.addEventListener('click', addItem);
    els.btnUndo.addEventListener('click', undo);
    els.btnSampleRestore.addEventListener('click', restoreSample);
    els.btnReset.addEventListener('click', resetAll);

    // zoom
    els.zoomIn.addEventListener('click', function () { zoomStep(0.1); });
    els.zoomOut.addEventListener('click', function () { zoomStep(-0.1); });
    els.zoomFit.addEventListener('click', function () { state.zoom = 'fit'; applyZoom(); saveState(); });

    // diagram clicks
    els.diagramHost.addEventListener('click', onDiagramClick);

    // sheet
    els.sheetBody.addEventListener('change', handleSheetChange);
    els.sheetBody.addEventListener('click', handleSheetClick);

    // help / onboarding
    els.btnHelp.addEventListener('click', function () { openOnboarding(0); });
    els.onboardingClose.addEventListener('click', function () { closeOnboarding(false); });
    els.onboardingBackdrop.addEventListener('click', function () { closeOnboarding(false); });
    els.btnOnboardSkip.addEventListener('click', function () { closeOnboarding(true); });
    els.btnOnboardPrev.addEventListener('click', function () {
      if (state.onboardingStep > 0) { state.onboardingStep--; renderOnboarding(); }
    });
    els.btnOnboardNext.addEventListener('click', function () {
      if (state.onboardingStep < 2) { state.onboardingStep++; renderOnboarding(); }
      else closeOnboarding(false);
    });

    // export popover
    els.btnExport.addEventListener('click', function (e) { e.stopPropagation(); toggleExportMenu(); });
    document.addEventListener('click', function (e) {
      if (!els.exportMenu.hidden && !els.exportMenu.contains(e.target) && e.target !== els.btnExport && !els.btnExport.contains(e.target)) closeExportMenu();
    });
    $$('input[name="pngBg"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        if (radio.checked) { state.pngBg = radio.value; saveState(); }
      });
    });
    els.btnPng.addEventListener('click', exportPNG);
    els.btnSvg.addEventListener('click', exportSVG);
    els.btnJsonSave.addEventListener('click', saveJSON);
    els.btnJsonLoad.addEventListener('click', function () { closeExportMenu(); els.jsonFileInput.value = ''; els.jsonFileInput.click(); });
    els.jsonFileInput.addEventListener('change', function () { importJSONFile(els.jsonFileInput.files && els.jsonFileInput.files[0]); });
    els.btnCopySummary.addEventListener('click', copySummary);

    // keyboard
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!els.onboarding.hidden) { closeOnboarding(false); return; }
        if (!els.exportMenu.hidden) { closeExportMenu(); return; }
        if (state.selection) { select(null); return; }
      }
    });
  }

  function onDiagramClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var m = state.model;

    if (state.tab === 'genogram') {
      var lbl = t.closest('.schematex-genogram-edge-labels [data-from]');
      if (lbl) {
        var lf = lbl.getAttribute('data-from'), lt = lbl.getAttribute('data-to');
        var lb = m.bonds.filter(function (b) { return (b.from === lf && b.to === lt) || (b.from === lt && b.to === lf); })[0];
        if (lb) { select({ type: 'bond', id: lb.id }); return; }
      }
      var pEl = t.closest('[data-individual-id]');
      if (pEl) {
        var pid = pEl.getAttribute('data-individual-id');
        if (personById(pid)) { select({ type: 'person', id: pid }); return; }
      }
      var emo = t.closest('.schematex-genogram-emotional');
      if (emo) {
        var ef = emo.getAttribute('data-from'), et = emo.getAttribute('data-to');
        var bond = m.bonds.filter(function (b) { return (b.from === ef && b.to === et) || (b.from === et && b.to === ef); })[0];
        if (bond) { select({ type: 'bond', id: bond.id }); return; }
      }
      var edge = t.closest('.schematex-genogram-edge');
      if (edge) {
        var f = edge.getAttribute('data-from') || '';
        var to = edge.getAttribute('data-to') || '';
        var ids = f.split('+').map(function (s) { return s.trim(); });
        var u = m.unions.filter(function (un) {
          var phantom = 'x' + un.id;
          if (un.b && ((ids[0] === un.a && ids[1] === un.b) || (ids[0] === un.b && ids[1] === un.a))) return true;
          if (!un.b && ids.length === 1 && ids[0] === un.a) return true;
          if (ids.indexOf(phantom) !== -1) return true;
          if (un.b && ids.length === 2 && ids.every(function (id) { return id === un.a || id === un.b || id === phantom; })) return true;
          if (ids.length === 1 && ids[0] === un.a && (un.children || []).indexOf(to) !== -1) return true;
          if (ids.length === 2 && (ids[0] === un.a || ids[1] === un.a) && (un.children || []).indexOf(to) !== -1) return true;
          return false;
        })[0];
        if (u) { select({ type: 'union', id: u.id }); return; }
        return;
      }
      select(null);
      return;
    }

    // ecomap
    var sys = t.closest('[data-system-id]');
    if (sys) {
      var sid = sys.getAttribute('data-system-id');
      if (byId(m.resources, sid)) { select({ type: 'resource', id: sid }); return; }
    }
    var cen = t.closest('.schematex-ecomap-center');
    if (cen) { select({ type: 'center' }); return; }
    var conn = t.closest('.schematex-ecomap-connection');
    if (conn) {
      var toId = conn.getAttribute('data-to');
      if (toId && toId !== 'family' && byId(m.resources, toId)) { select({ type: 'resource', id: toId }); return; }
      var fromId = conn.getAttribute('data-from');
      if (fromId && fromId !== 'family' && byId(m.resources, fromId)) { select({ type: 'resource', id: fromId }); return; }
    }
    select(null);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
