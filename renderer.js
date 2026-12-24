/*!
 * 말로 그리는 가계도 · 생태도 — SVG 렌더러 (renderer.js)
 * 도표 엔진: Schematex 1.2.0 (AGPL-3.0-only, vendor/ 에 번들) — 가계도·생태도 배치/렌더링
 * 이 파일은 데이터 모델을 Schematex DSL로 바꾸고, 결과 SVG를 앱 디자인 시스템(2026·2027 트렌드 색감)으로 마무리한다.
 */
(function (root) {
  'use strict';

  var THEME = {
    teal: '#0F6E6E', tealDark: '#0A5252', tealSoft: '#E4F2F0',
    coral: '#D96248', coralSoft: '#FCECE8',
    indigo: '#4B56B2', indigoSoft: '#ECEEFB',
    amber: '#B7791F', amberSoft: '#FDF3DF',
    sage: '#F4F5F2', ink: '#141A1A', ink2: '#435050', muted: '#72807E',
    lineStrong: '#CDD5D0'
  };

  var UNION_OP = { married: '--', divorced: '~x~', separated: '-/-', cohabiting: '~' };
  var BOND_OP = { close: 'close', support: 'harmony', conflict: 'hostile', cutoff: 'cutoff', distant: 'distant' };
  var TIE_OP = { strong: '===', moderate: '==', normal: '---', weak: '- -', stressful: '~~~', conflictual: '~x~', broken: '-/-' };

  var FONT_STACK = "Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif";

  function escDsl(s) {
    return String(s == null ? '' : s).replace(/"/g, "'").replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function personLabel(p) {
    var name = escDsl(p.name || p.role || p.id);
    return p.index ? (name + ' (중심 인물)') : name;
  }

  /* ------------------------------------------------------------------ *
   *  DSL 만들기
   * ------------------------------------------------------------------ */
  function buildGenogramDSL(model) {
    var people = (model && model.people) || [];
    var byId = {};
    people.forEach(function (p) { byId[p.id] = p; });
    var unions = ((model && model.unions) || []).filter(function (u) {
      return byId[u.a] && (!u.b || byId[u.b]);
    });
    var childIds = {};
    unions.forEach(function (u) {
      (u.children || []).forEach(function (cid) { if (cid !== u.a && cid !== u.b) childIds[cid] = true; });
    });

    var lines = ['genogram'];
    people.forEach(function (p) {
      var props = [];
      props.push(p.sex === 'male' ? 'male' : p.sex === 'female' ? 'female' : 'unknown');
      if (p.deceased) props.push('deceased');
      if (p.index) props.push('index');
      if (p.age != null && p.age !== '' && !isNaN(Number(p.age))) props.push('age:' + Math.round(Number(p.age)));
      props.push('label:"' + personLabel(p) + '"');
      var noteParts = [];
      if (p.caregiver) noteParts.push('주양육');
      if (p.note) noteParts.push(escDsl(p.note));
      if (noteParts.length) props.push('note:"' + noteParts.join(' · ') + '"');
      if (p.siblingOf && !childIds[p.id] && byId[p.siblingOf] && p.siblingOf !== p.id) props.push('sibling-of:' + p.siblingOf);
      lines.push('  ' + p.id + ' [' + props.join(', ') + ']');
    });

    var phantomIds = [];
    unions.forEach(function (u) {
      if (!u.b) {
        var pid = 'x' + u.id;
        phantomIds.push(pid);
        lines.push('  ' + pid + ' [unknown]');
      }
    });

    unions.forEach(function (u) {
      var b = u.b || ('x' + u.id);
      var op = UNION_OP[u.type] || '--';
      var label = u.label ? (' "' + escDsl(u.label) + '"') : '';
      lines.push('  ' + u.a + ' ' + op + ' ' + b + label);
      (u.children || []).forEach(function (cid) {
        if (cid === u.a || cid === u.b || !byId[cid]) return;
        lines.push('    ' + cid);
      });
    });

    ((model && model.bonds) || []).forEach(function (bd) {
      if (!byId[bd.from] || !byId[bd.to] || bd.from === bd.to) return;
      var op = BOND_OP[bd.type] || 'close';
      var label = bd.label ? (' "' + escDsl(bd.label) + '"') : '';
      lines.push('  ' + bd.from + ' -' + op + '- ' + bd.to + label);
    });

    return { dsl: lines.join('\n'), phantomIds: phantomIds };
  }

  function buildEcomapDSL(model) {
    var resources = (model && model.resources) || [];
    var household = escDsl((model && model.householdName) || '동거 가구') || '동거 가구';
    var lines = ['ecomap'];
    lines.push('  center: family [label:"' + household + '"]');
    resources.forEach(function (r) {
      lines.push('  ' + r.id + ' [label:"' + escDsl(r.name || '자원') + '", category: ' + (r.category || 'other') + ']');
    });
    resources.forEach(function (r) {
      var op = TIE_OP[r.tie] || '---';
      var label = r.label ? (' [label:"' + escDsl(r.label) + '"]') : '';
      lines.push('  family ' + op + ' ' + r.id + label);
    });
    return { dsl: lines.join('\n') };
  }

  /* ------------------------------------------------------------------ *
   *  테마 CSS (Schematex 기본 SVG 스타일 뒤에 덧씌워 2026·2027 색감으로)
   * ------------------------------------------------------------------ */
  var GENOGRAM_THEME_CSS = [
    '.ge-themed text { font-family: ' + FONT_STACK + '; }',
    '.ge-themed .schematex-genogram-title { display: none; }',
    '.ge-themed .schematex-genogram-shape { fill: #FFFFFF; stroke: #141A1A; stroke-width: 2.2; }',
    '.ge-themed .schematex-genogram-male .schematex-genogram-shape { fill: #FFFFFF; }',
    '.ge-themed .schematex-genogram-female .schematex-genogram-shape { fill: #FFFFFF; }',
    '.ge-themed .schematex-genogram-unknown .schematex-genogram-shape { fill: #FFFFFF; stroke: #72807E; }',
    '.ge-themed .schematex-genogram-index-person .schematex-genogram-shape { fill: ' + THEME.tealSoft + '; stroke: ' + THEME.teal + '; stroke-width: 2.4; }',
    '.ge-themed .schematex-genogram-index-border { stroke: ' + THEME.teal + '; stroke-width: 2.2; }',
    '.ge-themed .schematex-genogram-age { font-size: 13px; font-weight: 800; fill: ' + THEME.ink + '; }',
    '.ge-themed .schematex-genogram-index-person .schematex-genogram-age { fill: ' + THEME.tealDark + '; }',
    '.ge-themed .schematex-genogram-label { font-size: 12.5px; font-weight: 700; fill: ' + THEME.ink + '; }',
    '.ge-themed .schematex-genogram-index-person + .schematex-genogram-label { fill: ' + THEME.tealDark + '; }',
    '.ge-themed .schematex-genogram-note { font-style: normal; font-size: 11px; font-weight: 600; fill: ' + THEME.teal + '; }',
    '.ge-themed .schematex-genogram-edge { stroke: #35403F; stroke-width: 2; }',
    '.ge-themed .schematex-genogram-descend, .ge-themed .schematex-genogram-siblings { stroke: #35403F; }',
    '.ge-themed .schematex-genogram-edge-divorced .schematex-genogram-divorce-mark, .ge-themed .schematex-genogram-edge-separated .schematex-genogram-separation-mark { stroke: ' + THEME.coral + '; stroke-width: 2.5; }',
    '.ge-themed .schematex-genogram-edge-cohabiting path, .ge-themed .schematex-genogram-edge-cohabiting-ended path { stroke-dasharray: 6,4; }',
    '.ge-themed .schematex-genogram-sibling-of path { stroke: #8A9693; }',
    '.ge-themed .schematex-genogram-deceased-mark { stroke: #6B7876; stroke-width: 1.8; }',
    '.ge-themed .schematex-genogram-deceased-halo { stroke: #FFFFFF; stroke-width: 5; }',
    '.ge-themed .schematex-genogram-status-cross { stroke: #6B7876; }',
    '.ge-themed .schematex-genogram-ink-positive { color: ' + THEME.teal + '; }',
    '.ge-themed .schematex-genogram-ink-negative { color: ' + THEME.coral + '; }',
    '.ge-themed .schematex-genogram-ink-neutral { color: #8A9693; }',
    '.ge-themed .schematex-genogram-ink-accent { color: ' + THEME.indigo + '; }',
    '.ge-themed .schematex-genogram-ink-warn { color: ' + THEME.amber + '; }',
    '.ge-themed .schematex-genogram-edge-label { font-weight: 700; fill: ' + THEME.ink2 + '; font-size: 10.5px; }',
    '.ge-themed .schematex-genogram-unknown-mark { fill: ' + THEME.muted + '; }',
    '.ge-themed .schematex-genogram-node, .ge-themed .schematex-genogram-label { cursor: pointer; }',
    '.ge-themed .schematex-genogram-node:hover .schematex-genogram-shape { stroke: ' + THEME.teal + '; }',
    '.ge-themed .schematex-genogram-node.is-selected .schematex-genogram-shape { stroke: ' + THEME.teal + '; stroke-width: 3.4; filter: drop-shadow(0 0 5px rgba(15,110,110,0.35)); }',
    '.ge-themed .schematex-genogram-node.is-selected .schematex-genogram-index-border { stroke-width: 3; }',
    '.ge-themed .schematex-genogram-label.is-selected { fill: ' + THEME.tealDark + '; font-weight: 800; }',
    '.ge-themed .schematex-genogram-edge, .ge-themed .schematex-genogram-emotional { cursor: pointer; }',
    '.ge-themed .schematex-genogram-emotional:hover .schematex-genogram-emotional-stroke { stroke-width: 3.4; }',
    '.ge-themed .schematex-genogram-emotional.is-selected .schematex-genogram-emotional-stroke { stroke-width: 4; filter: drop-shadow(0 0 4px rgba(15,110,110,0.25)); }',
    '.ge-themed .schematex-genogram-edge.is-selected .schematex-genogram-edge-path { stroke: ' + THEME.teal + '; stroke-width: 3.2; }'
  ].join('\n');

  var ECOMAP_THEME_CSS = [
    '.ge-themed text { font-family: ' + FONT_STACK + '; }',
    '.ge-themed .schematex-ecomap-center-shape { fill: #F2F7F6; stroke: ' + THEME.teal + '; stroke-width: 2.8; }',
    '.ge-themed .schematex-ecomap-center-label { font-size: 14px; font-weight: 800; fill: ' + THEME.tealDark + '; }',
    '.ge-themed .schematex-ecomap-center-age { fill: ' + THEME.teal + '; font-weight: 600; }',
    '.ge-themed .schematex-ecomap-system-shape { fill: #FFFFFF; stroke-width: 2.2; }',
    '.ge-themed .schematex-ecomap-system-label { font-size: 12.5px; font-weight: 700; fill: ' + THEME.ink + '; }',
    '.ge-themed .schematex-ecomap-system-education .schematex-ecomap-system-shape { fill: ' + THEME.tealSoft + '; stroke: ' + THEME.teal + '; }',
    '.ge-themed .schematex-ecomap-system-education .schematex-ecomap-system-label { fill: ' + THEME.tealDark + '; }',
    '.ge-themed .schematex-ecomap-system-community .schematex-ecomap-system-shape { fill: ' + THEME.indigoSoft + '; stroke: ' + THEME.indigo + '; }',
    '.ge-themed .schematex-ecomap-system-community .schematex-ecomap-system-label { fill: #2F3882; }',
    '.ge-themed .schematex-ecomap-system-health .schematex-ecomap-system-shape { fill: ' + THEME.tealSoft + '; stroke: ' + THEME.teal + '; }',
    '.ge-themed .schematex-ecomap-system-health .schematex-ecomap-system-label { fill: ' + THEME.tealDark + '; }',
    '.ge-themed .schematex-ecomap-system-mental-health .schematex-ecomap-system-shape { fill: ' + THEME.tealSoft + '; stroke: ' + THEME.teal + '; }',
    '.ge-themed .schematex-ecomap-system-mental-health .schematex-ecomap-system-label { fill: ' + THEME.tealDark + '; }',
    '.ge-themed .schematex-ecomap-system-legal .schematex-ecomap-system-shape { fill: ' + THEME.indigoSoft + '; stroke: ' + THEME.indigo + '; }',
    '.ge-themed .schematex-ecomap-system-legal .schematex-ecomap-system-label { fill: #2F3882; }',
    '.ge-themed .schematex-ecomap-system-government .schematex-ecomap-system-shape { fill: ' + THEME.indigoSoft + '; stroke: ' + THEME.indigo + '; }',
    '.ge-themed .schematex-ecomap-system-government .schematex-ecomap-system-label { fill: #2F3882; }',
    '.ge-themed .schematex-ecomap-system-work .schematex-ecomap-system-shape { fill: ' + THEME.coralSoft + '; stroke: ' + THEME.coral + '; }',
    '.ge-themed .schematex-ecomap-system-work .schematex-ecomap-system-label { fill: #9E3924; }',
    '.ge-themed .schematex-ecomap-system-religion .schematex-ecomap-system-shape { fill: ' + THEME.amberSoft + '; stroke: ' + THEME.amber + '; }',
    '.ge-themed .schematex-ecomap-system-religion .schematex-ecomap-system-label { fill: #7A5213; }',
    '.ge-themed .schematex-ecomap-system-friends .schematex-ecomap-system-shape { fill: #F4F6F5; stroke: ' + THEME.muted + '; }',
    '.ge-themed .schematex-ecomap-system-friends .schematex-ecomap-system-label { fill: #3B4746; }',
    '.ge-themed .schematex-ecomap-system-other .schematex-ecomap-system-shape { fill: #F4F6F5; stroke: ' + THEME.muted + '; }',
    '.ge-themed .schematex-ecomap-eco-line, .ge-themed .schematex-ecomap-eco-line-parallel { stroke: ' + THEME.indigo + '; stroke-width: 2.2; }',
    '.ge-themed .schematex-ecomap-connection-strong .schematex-ecomap-eco-line-parallel { stroke: ' + THEME.teal + '; }',
    '.ge-themed .schematex-ecomap-connection-strong .schematex-ecomap-eco-line { stroke: ' + THEME.teal + '; }',
    '.ge-themed .schematex-ecomap-connection-moderate .schematex-ecomap-eco-line-parallel { stroke: ' + THEME.indigo + '; }',
    '.ge-themed .schematex-ecomap-connection-normal .schematex-ecomap-eco-line { stroke: ' + THEME.muted + '; }',
    '.ge-themed .schematex-ecomap-connection-weak .schematex-ecomap-eco-line-weak { stroke: ' + THEME.muted + '; stroke-width: 2; }',
    '.ge-themed .schematex-ecomap-connection-stressful .schematex-ecomap-eco-line-stressful { stroke: ' + THEME.coral + '; stroke-width: 2.4; }',
    '.ge-themed .schematex-ecomap-connection-conflictual .schematex-ecomap-eco-line-stressful { stroke: ' + THEME.coral + '; }',
    '.ge-themed .schematex-ecomap-connection-conflictual .schematex-ecomap-eco-line { stroke: ' + THEME.coral + '; }',
    '.ge-themed .schematex-ecomap-connection-stressful-strong .schematex-ecomap-eco-line-stressful { stroke: ' + THEME.coral + '; }',
    '.ge-themed .schematex-ecomap-connection-broken .schematex-ecomap-eco-line { stroke: #9AA7A4; }',
    '.ge-themed .schematex-ecomap-eco-conn-label { font-size: 10.5px; font-weight: 700; fill: ' + THEME.ink2 + '; }',
    '.ge-themed .schematex-ecomap-center, .ge-themed .schematex-ecomap-system, .ge-themed .schematex-ecomap-connection { cursor: pointer; }',
    '.ge-themed .schematex-ecomap-system:hover .schematex-ecomap-system-shape, .ge-themed .schematex-ecomap-center:hover .schematex-ecomap-center-shape { stroke-width: 3.2; }',
    '.ge-themed .schematex-ecomap-system.is-selected .schematex-ecomap-system-shape, .ge-themed .schematex-ecomap-center.is-selected .schematex-ecomap-center-shape { stroke-width: 3.8; filter: drop-shadow(0 0 6px rgba(15,110,110,0.3)); }',
    '.ge-themed .schematex-ecomap-connection.is-selected .schematex-ecomap-eco-line, .ge-themed .schematex-ecomap-connection.is-selected .schematex-ecomap-eco-line-parallel, .ge-themed .schematex-ecomap-connection.is-selected .schematex-ecomap-eco-line-weak, .ge-themed .schematex-ecomap-connection.is-selected .schematex-ecomap-eco-line-stressful { stroke-width: 3.4; }'
  ].join('\n');

  /* ------------------------------------------------------------------ *
   *  raw SVG 렌더 (Schematex 호출)
   * ------------------------------------------------------------------ */
  function getGenoEngine() {
    var eng = root && root.SchemaTexGenogram;
    if (!eng) throw new Error('Schematex 가계도 엔진을 찾지 못했습니다. vendor/schematex.genogram.min.js를 확인해 주세요.');
    return eng;
  }
  function getEcoEngine() {
    var eng = root && root.SchemaTexEcomap;
    if (!eng) throw new Error('Schematex 생태도 엔진을 찾지 못했습니다. vendor/schematex.ecomap.min.js를 확인해 주세요.');
    return eng;
  }

  var GENO_LAYOUT = { fontSize: 12, nodeSpacingX: 86, nodeSpacingY: 120, nodeWidth: 46, nodeHeight: 46 };

  function renderGenogramRaw(model) {
    var eng = getGenoEngine();
    var built = buildGenogramDSL(model);
    if (!model.people || !model.people.length) return { svg: '', phantomIds: [], dsl: built.dsl };
    var ast = eng.parseGenogram(built.dsl);
    var layout = eng.layoutGenogram(ast, GENO_LAYOUT);
    var svg = eng.renderGenogram(layout, { fontFamily: 'Pretendard', fontSize: 12, padding: 24 }, ast);
    return { svg: svg, phantomIds: built.phantomIds, dsl: built.dsl, width: layout.width, height: layout.height };
  }

  function renderEcomapRaw(model) {
    var eng = getEcoEngine();
    var built = buildEcomapDSL(model);
    if (!model.resources || !model.resources.length) return { svg: '', dsl: built.dsl };
    var ast = eng.parseEcomap(built.dsl);
    var layout = eng.layoutEcomap(ast, {});
    var svg = eng.renderEcomap(layout, { fontFamily: 'Pretendard', fontSize: 12, padding: 20 }, ast);
    return { svg: svg, dsl: built.dsl, width: layout.width, height: layout.height };
  }

  /* ------------------------------------------------------------------ *
   *  DOM 마무리 (브라우저 전용)
   * ------------------------------------------------------------------ */
  function removeWithWrapper(el) {
    if (!el) return;
    var parent = el.parentNode;
    if (parent && parent.tagName.toLowerCase() === 'g' && parent.childNodes.length === 1 && /translate\(/.test(parent.getAttribute('transform') || '')) {
      parent.parentNode.removeChild(parent);
    } else {
      parent.removeChild(el);
    }
  }

  // phantom(한쪽 부모만 있는 가족의 빈 자리) 노드·라벨을 숨기고, 부부선을 중간점까지만 남긴다
  function hidePhantoms(svg, phantomIds) {
    if (!phantomIds || !phantomIds.length) return;
    var phantomSet = {};
    phantomIds.forEach(function (id) { phantomSet[id] = true; });

    // phantom 노드의 중심 좌표
    var centers = {};
    var nodeGroups = svg.querySelectorAll('[data-individual-id]');
    Array.prototype.forEach.call(nodeGroups, function (el) {
      var id = el.getAttribute('data-individual-id');
      if (!phantomSet[id]) return;
      if (el.tagName.toLowerCase() === 'g') {
        var tf = el.getAttribute('transform') || '';
        var m = tf.match(/translate\(\s*([-\d.]+)[ ,]+([-\d.]+)\s*\)/);
        if (m) centers[id] = { x: parseFloat(m[1]), y: parseFloat(m[2]) };
        el.parentNode.removeChild(el);
      } else {
        el.parentNode.removeChild(el); // 라벨 text
      }
    });

    // 부부선(가로)을 phantom 쪽 끝에서 중간점까지 자른다
    var edges = svg.querySelectorAll('.schematex-genogram-edge');
    Array.prototype.forEach.call(edges, function (g) {
      var from = g.getAttribute('data-from');
      var to = g.getAttribute('data-to');
      var phantomId = phantomSet[from] ? from : (phantomSet[to] ? to : null);
      if (!phantomId) return;
      var path = g.querySelector('path');
      if (!path) return;
      var d = path.getAttribute('d') || '';
      var m = d.match(/^M\s*([-\d.eE]+)[ ,]+([-\d.eE]+)\s*L\s*([-\d.eE]+)[ ,]+([-\d.eE]+)/);
      if (!m) return;
      var x1 = parseFloat(m[1]), y1 = parseFloat(m[2]), x2 = parseFloat(m[3]), y2 = parseFloat(m[4]);
      if (Math.abs(y1 - y2) > 0.5) return; // 세로선(자녀 연결)은 그대로 둔다
      var midX = (x1 + x2) / 2;
      var c = centers[phantomId];
      if (!c) return;
      var phantomAtStart = Math.abs(x1 - c.x) < Math.abs(x2 - c.x);
      var nd;
      if (phantomAtStart) {
        // 왼쪽이 phantom → 중간점에서 주인 쪽(x2)까지
        nd = 'M ' + midX + ' ' + y1 + ' L ' + x2 + ' ' + y2;
      } else {
        nd = 'M ' + x1 + ' ' + y1 + ' L ' + midX + ' ' + y2;
      }
      path.setAttribute('d', nd);
      // 이혼·별거 표시 등 부가 요소가 phantom 쪽에 있으면 제거
      Array.prototype.forEach.call(g.querySelectorAll('line'), function (ln) {
        var lx = parseFloat(ln.getAttribute('x1'));
        if (!isNaN(lx) && phantomAtStart ? lx < midX : lx > midX) ln.parentNode.removeChild(ln);
      });
    });

    // phantom 노드의 빈 껍데기 그룹 정리
    var emptyGroups = svg.querySelectorAll('.schematex-genogram-labels, .schematex-genogram-generation');
    Array.prototype.forEach.call(emptyGroups, function (g) {
      if (g.childNodes.length === 0) g.parentNode.removeChild(g);
    });
  }

  // 테두리 여백을 콘텐츠에 맞춰 viewBox를 조정
  function fitViewBox(svg, padding) {
    var bb;
    try { bb = svg.getBBox(); } catch (e) { bb = null; }
    if (!bb || !isFinite(bb.width) || !isFinite(bb.height) || bb.width <= 0 || bb.height <= 0) return;
    var pad = padding == null ? 18 : padding;
    // getBBox는 viewBox와 무관한 사용자 좌표계를 돌려줄 수 있어 현재 viewBox 기준으로 보정
    var vb = (svg.getAttribute('viewBox') || '0 0 0 0').split(/\s+/).map(Number);
    var x0 = vb[0] || 0, y0 = vb[1] || 0;
    // 요소들의 실제 bbox가 화면 좌표로 잡히는 환경을 위해 transform 기준 x,y를 구한다
    var x = Math.max(0, Math.min(bb.x, x0 + 0));
    var y = Math.max(0, Math.min(bb.y, y0 + 0));
    var w = Math.min(vb[2] || bb.width, bb.width + (bb.x - x));
    var h = Math.min(vb[3] || bb.height, bb.height + (bb.y - y));
    var nx = Math.max(0, x - pad);
    var ny = Math.max(0, y - pad);
    var nw = Math.min((vb[2] || bb.width) - nx, (x + w + pad) - nx);
    var nh = Math.min((vb[3] || bb.height) - ny, (y + h + pad) - ny);
    if (nw <= 0 || nh <= 0) return;
    svg.setAttribute('viewBox', [nx, ny, nw, nh].map(function (n) { return Math.round(n * 100) / 100; }).join(' '));
    svg.setAttribute('width', Math.round(nw));
    svg.setAttribute('height', Math.round(nh));
  }

  // 원본 SVG 문자열에 테마를 입히고 브라우저 DOM에서 마무리해서 host에 붙인다
  function renderTo(host, kind, model, opts) {
    opts = opts || {};
    var raw = kind === 'ecomap' ? renderEcomapRaw(model) : renderGenogramRaw(model);
    if (!raw.svg) { host.innerHTML = ''; return null; }
    host.innerHTML = raw.svg;
    var svg = host.querySelector('svg');
    if (!svg) return null;
    svg.classList.add('ge-themed');
    svg.setAttribute('font-family', 'Pretendard');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', kind === 'ecomap' ? '생태도' : '가계도');
    // 테마 CSS 삽입 (기본 스타일 뒤)
    var style = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.setAttribute('data-ge-theme', '1');
    style.textContent = kind === 'ecomap' ? ECOMAP_THEME_CSS : GENOGRAM_THEME_CSS;
    svg.appendChild(style);

    // 범례(영문) 제거 — 한국어 범례는 앱 UI에서 제공
    var legend = svg.querySelector('.schematex-legend');
    removeWithWrapper(legend);

    if (kind !== 'ecomap') {
      // 가계도 내부 타이틀 제거 + 40px 아래로 밀린 콘텐츠를 위로
      var titleEl = svg.querySelector('.schematex-genogram-title');
      if (titleEl) {
        titleEl.parentNode.removeChild(titleEl);
        var shifts = svg.querySelectorAll('g[transform]');
        Array.prototype.forEach.call(shifts, function (g) {
          var tf = g.getAttribute('transform') || '';
          if (/^translate\([-\d.]+,\s*40\)$/.test(tf)) g.setAttribute('transform', tf.replace(/40\)$/, '0)'));
        });
        var vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
        if (vb.length === 4) {
          svg.setAttribute('viewBox', vb[0] + ' ' + vb[1] + ' ' + vb[2] + ' ' + Math.max(1, vb[3] - 40));
          svg.setAttribute('height', Math.max(1, vb[3] - 40));
        }
      }
      hidePhantoms(svg, raw.phantomIds);
    }

    // 선택 표시
    if (opts.selected) {
      applySelection(svg, kind, opts.selected);
    }

    fitViewBox(svg, kind === 'ecomap' ? 16 : 20);
    svg.style.maxWidth = '100%';
    return raw;
  }

  function applySelection(svg, kind, sel) {
    Array.prototype.forEach.call(svg.querySelectorAll('.is-selected'), function (el) { el.classList.remove('is-selected'); });
    if (!sel) return;
    if (kind === 'ecomap') {
      if (sel.type === 'center' || sel.id === 'family') {
        var c = svg.querySelector('.schematex-ecomap-center');
        if (c) c.classList.add('is-selected');
      } else if (sel.type === 'resource') {
        Array.prototype.forEach.call(svg.querySelectorAll('[data-system-id="' + sel.id + '"]'), function (el) { el.classList.add('is-selected'); });
        Array.prototype.forEach.call(svg.querySelectorAll('.schematex-ecomap-connection[data-to="' + sel.id + '"]'), function (el) { el.classList.add('is-selected'); });
      } else if (sel.type === 'tie') {
        Array.prototype.forEach.call(svg.querySelectorAll('.schematex-ecomap-connection[data-to="' + sel.id + '"]'), function (el) { el.classList.add('is-selected'); });
      }
      return;
    }
    if (sel.type === 'person') {
      Array.prototype.forEach.call(svg.querySelectorAll('[data-individual-id="' + sel.id + '"]'), function (el) { el.classList.add('is-selected'); });
    } else if (sel.type === 'bond') {
      // 정서 관계선: from/to/type으로 찾기
      var bond = sel.bond;
      if (!bond) return;
      var gs = svg.querySelectorAll('.schematex-genogram-emotional');
      Array.prototype.forEach.call(gs, function (g) {
        var f = g.getAttribute('data-from'), t = g.getAttribute('data-to');
        if ((f === bond.from && t === bond.to) || (f === bond.to && t === bond.from)) g.classList.add('is-selected');
      });
    } else if (sel.type === 'union') {
      var u = sel.union;
      if (!u) return;
      Array.prototype.forEach.call(svg.querySelectorAll('.schematex-genogram-edge'), function (g) {
        var f = g.getAttribute('data-from'), t = g.getAttribute('data-to');
        if (u.b && ((f === u.a && t === u.b) || (f === u.b && t === u.a))) g.classList.add('is-selected');
        else if (!u.b && (f === u.a || t === u.a)) g.classList.add('is-selected');
      });
    }
  }

  // 내보내기용: 현재 DOM의 SVG를 독립 실행 SVG 문서 문자열로
  function serializeForExport(svg, opts) {
    opts = opts || {};
    var clone = svg.cloneNode(true);
    clone.classList.add('ge-themed');
    clone.removeAttribute('style');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    var vb = (clone.getAttribute('viewBox') || '0 0 600 400').split(/\s+/).map(Number);
    clone.setAttribute('width', Math.round(vb[2]));
    clone.setAttribute('height', Math.round(vb[3]));
    if (opts.fontCss) {
      var st = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'style');
      st.setAttribute('data-ge-font', '1');
      st.textContent = opts.fontCss;
      clone.insertBefore(st, clone.firstChild);
    }
    if (opts.background) {
      var bg = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bg.setAttribute('x', vb[0]);
      bg.setAttribute('y', vb[1]);
      bg.setAttribute('width', vb[2]);
      bg.setAttribute('height', vb[3]);
      bg.setAttribute('fill', opts.background);
      bg.setAttribute('class', 'ge-export-bg');
      clone.insertBefore(bg, clone.firstChild);
    }
    // 선택 표시는 내보내기에서 뺀다
    Array.prototype.forEach.call(clone.querySelectorAll('.is-selected'), function (el) { el.classList.remove('is-selected'); });
    var xml = new XMLSerializer().serializeToString(clone);
    if (xml.indexOf('<?xml') !== 0) xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + xml;
    return xml;
  }

  var api = {
    THEME: THEME,
    FONT_STACK: FONT_STACK,
    GENOGRAM_THEME_CSS: GENOGRAM_THEME_CSS,
    ECOMAP_THEME_CSS: ECOMAP_THEME_CSS,
    buildGenogramDSL: buildGenogramDSL,
    buildEcomapDSL: buildEcomapDSL,
    renderGenogramRaw: renderGenogramRaw,
    renderEcomapRaw: renderEcomapRaw,
    renderTo: renderTo,
    applySelection: applySelection,
    serializeForExport: serializeForExport
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.GenogramRenderer = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
