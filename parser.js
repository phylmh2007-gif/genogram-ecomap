/*!
 * 말로 그리는 가계도 · 생태도 — 한국어 규칙 파서 (parser.js)
 * 0원 · 브라우저(기기) 안에서만 실행 · 서버 전송 없음
 * 브라우저(전역 GenogramParser)와 Node(CommonJS module.exports)에서 모두 동작합니다.
 */
(function (root) {
  'use strict';

  var VERSION = '1.2.0';

  /* ------------------------------------------------------------------ *
   *  역할 사전
   * ------------------------------------------------------------------ */
  var ROLE_INFO = {
    '조부': { label: '조부', sex: 'male' },
    '조모': { label: '조모', sex: 'female' },
    '외조부': { label: '외조부', sex: 'male' },
    '외조모': { label: '외조모', sex: 'female' },
    '부': { label: '부', sex: 'male' },
    '모': { label: '모', sex: 'female' },
    '새어머니': { label: '새어머니', sex: 'female' },
    '새아버지': { label: '새아버지', sex: 'male' },
    '본인': { label: '본인', sex: 'unknown' },
    '형': { label: '형', sex: 'male' },
    '오빠': { label: '오빠', sex: 'male' },
    '누나': { label: '누나', sex: 'female' },
    '언니': { label: '언니', sex: 'female' },
    '남동생': { label: '남동생', sex: 'male' },
    '여동생': { label: '여동생', sex: 'female' },
    '동생': { label: '동생', sex: 'unknown' },
    '한부모': { label: '한부모', sex: 'unknown' },
    '배우자': { label: '배우자', sex: 'unknown' },
    '남편': { label: '남편', sex: 'male' },
    '아내': { label: '아내', sex: 'female' },
    '아들': { label: '아들', sex: 'male' },
    '딸': { label: '딸', sex: 'female' },
    '삼촌': { label: '삼촌', sex: 'male' },
    '이모': { label: '이모', sex: 'female' },
    '고모': { label: '고모', sex: 'female' },
    '손자': { label: '손자', sex: 'male' },
    '손녀': { label: '손녀', sex: 'female' },
    '며느리': { label: '며느리', sex: 'female' },
    '사위': { label: '사위', sex: 'male' },
    '미혼모': { label: '미혼모', sex: 'female' },
    '미혼부': { label: '미혼부', sex: 'male' },
    '위탁모': { label: '위탁모', sex: 'female' },
    '위탁부': { label: '위탁부', sex: 'male' }
  };

  // 긴 별칭이 앞에 와야 한다 (정규식 좌측 우선 매치)
  var ROLE_ALIASES = [
    ['외할아버지', '외조부'], ['외할머니', '외조모'],
    ['친할아버지', '조부'], ['친할머니', '조모'], ['할아버지', '조부'], ['할머니', '조모'],
    ['위탁어머니', '위탁모'], ['위탁모', '위탁모'], ['위탁아버지', '위탁부'], ['위탁부', '위탁부'],
    ['미혼모', '미혼모'], ['미혼부', '미혼부'],
    ['새어머니', '새어머니'], ['새엄마', '새어머니'], ['의붓어머니', '새어머니'], ['계모', '새어머니'],
    ['새아버지', '새아버지'], ['새아빠', '새아버지'], ['의붓아버지', '새아버지'], ['계부', '새아버지'],
    ['아버지', '부'], ['아버님', '부'], ['아빠', '부'], ['부친', '부'], ['친부', '부'],
    ['어머니', '모'], ['어머님', '모'], ['엄마', '모'], ['모친', '모'], ['친모', '모'],
    ['클라이언트', '본인'], ['사례아동', '본인'], ['내담자', '본인'], ['본인', '본인'], ['아동', '본인'],
    ['남동생', '남동생'], ['여동생', '여동생'],
    ['큰아버지', '삼촌'], ['작은아버지', '삼촌'], ['외삼촌', '삼촌'], ['삼촌', '삼촌'], ['숙부', '삼촌'],
    ['이모부', '이모'], ['이모', '이모'], ['고모부', '고모'], ['고모', '고모'],
    ['외손자', '손자'], ['외손녀', '손녀'], ['손자', '손자'], ['손녀', '손녀'],
    ['배우자', '배우자'], ['남편', '남편'], ['아내', '아내'], ['부인', '아내'],
    ['아들', '아들'], ['딸', '딸'],
    ['형님', '형'], ['올케', '올케_unused'], ['오빠', '오빠'], ['누나', '누나'], ['언니', '언니'], ['형', '형'], ['동생', '동생'],
    ['며느리', '며느리'], ['사위', '사위'],
    ['부모님', '부모'], ['친부모', '부모'], ['부모', '부모'], ['한부모', '한부모'],
    ['외조부', '외조부'], ['외조모', '외조모'], ['조부', '조부'], ['조모', '조모'],
    ['부', '부'], ['모', '모']
  ].filter(function (pair) { return pair[1] !== '올케_unused'; });

  var PARTICLE_RE = /^(?:께서는|께서|에서는|에게는|에게|한테는|한테|이랑|랑|하고|부터|까지|보다|처럼|같이|와의|과의|이라는|이라|이며|이고|이면|이지만|인|은|는|이|가|을|를|의|와|과|도|만|에|엔|로|으로|야|아)/;

  function isHangulSyllable(ch) {
    if (!ch) return false;
    var c = ch.charCodeAt(0);
    return c >= 0xAC00 && c <= 0xD7A3;
  }

  function boundaryOk(text, start, end) {
    // 앞 글자가 한글이면 다른 단어 안쪽으로 본다 (예: '정부', '외모')
    if (start > 0 && isHangulSyllable(text[start - 1])) return false;
    if (end >= text.length) return true;
    var next = text[end];
    if (!isHangulSyllable(next)) return true;
    // 조사로 이어지면 ok. 단, '아동보호'의 '보'처럼 일반 명사가 이어지면 거른다.
    return PARTICLE_RE.test(text.slice(end, end + 4));
  }

  var ROLE_RE = (function () {
    var escaped = ROLE_ALIASES.map(function (p) { return p[0]; })
      .sort(function (a, b) { return b.length - a.length; })
      .map(function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    return new RegExp(escaped.join('|'), 'g');
  })();
  var ROLE_ALIAS_MAP = (function () {
    var m = {};
    ROLE_ALIASES.forEach(function (p) { m[p[0]] = p[1]; });
    return m;
  })();

  /* ------------------------------------------------------------------ *
   *  생태도 자원 사전
   * ------------------------------------------------------------------ */
  var RESOURCE_DEFS = [
    { key: '아동보호전문기관', name: '아동보호전문기관', category: 'community' },
    { key: '정신건강복지센터', name: '정신건강복지센터', category: 'mental-health' },
    { key: '정신건강의학과', name: '정신건강의학과', category: 'mental-health' },
    { key: '청소년상담복지센터', name: '청소년 상담센터', category: 'mental-health' },
    { key: '청소년상담센터', name: '청소년 상담센터', category: 'mental-health' },
    { key: '심리상담센터', name: '상담센터', category: 'mental-health' },
    { key: '상담센터', name: '상담센터', category: 'mental-health' },
    { key: '드림스타트', name: '드림스타트', category: 'community' },
    { key: '종합사회복지관', name: '종합사회복지관', category: 'community' },
    { key: '사회복지관', name: '복지관', category: 'community' },
    { key: '복지관', name: '복지관', category: 'community' },
    { key: '지역아동센터', name: '지역아동센터', category: 'community' },
    { key: '학교상담실', name: '학교 상담실', category: 'education' },
    { key: '학교 상담실', name: '학교 상담실', category: 'education' },
    { key: '위클래스', name: '학교 상담실', category: 'education' },
    { key: 'Wee클래스', name: '학교 상담실', category: 'education' },
    { key: '담임선생님', name: '담임선생님', category: 'education' },
    { key: '담임 선생님', name: '담임선생님', category: 'education' },
    { key: '담임쌤', name: '담임선생님', category: 'education' },
    { key: '담임', name: '담임선생님', category: 'education' },
    { key: '상담실', name: '상담실', category: 'education' },
    { key: '방과후', name: '방과후 프로그램', category: 'education' },
    { key: '아르바이트', name: '아르바이트', category: 'work' },
    { key: '알바', name: '아르바이트', category: 'work' },
    { key: '주민센터', name: '주민센터', category: 'government' },
    { key: '행정복지센터', name: '행정복지센터', category: 'government' },
    { key: '지자체', name: '지자체', category: 'government' },
    { key: '시청', name: '지자체', category: 'government' },
    { key: '군청', name: '지자체', category: 'government' },
    { key: '구청', name: '지자체', category: 'government' },
    { key: '도청', name: '지자체', category: 'government' },
    { key: '보건소', name: '보건소', category: 'health' },
    { key: '보호관찰소', name: '보호관찰소', category: 'legal' },
    { key: '파출소', name: '파출소', category: 'legal' },
    { key: '경찰서', name: '경찰서', category: 'legal' },
    { key: '경찰', name: '경찰', category: 'legal' },
    { key: '법원', name: '법원', category: 'legal' },
    { key: '학교', name: '학교', category: 'education' },
    { key: '학원', name: '학원', category: 'education' },
    { key: '병원', name: '병원', category: 'health' },
    { key: '의원', name: '의원', category: 'health' },
    { key: '교회', name: '교회', category: 'religion' },
    { key: '성당', name: '성당', category: 'religion' },
    { key: '친구', name: '또래 친구', category: 'friends' },
    { key: '또래', name: '또래 친구', category: 'friends' },
    { key: '이웃', name: '이웃', category: 'friends' },
    { key: '친척', name: '친척', category: 'other' },
    { key: '직장', name: '직장', category: 'work' },
    { key: '회사', name: '직장', category: 'work' }
  ];
  var RESOURCE_RE = (function () {
    var escaped = RESOURCE_DEFS.map(function (d) { return d.key; })
      .filter(function (v, i, a) { return a.indexOf(v) === i; })
      .sort(function (a, b) { return b.length - a.length; })
      .map(function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    return new RegExp(escaped.join('|'), 'g');
  })();
  var RESOURCE_MAP = (function () {
    var m = {};
    RESOURCE_DEFS.forEach(function (d) { if (!m[d.key]) m[d.key] = d; });
    return m;
  })();

  var RESOURCE_CATEGORIES = ['education', 'community', 'health', 'mental-health', 'legal', 'government', 'work', 'religion', 'friends', 'other'];
  var RESOURCE_CATEGORY_KO = {
    'education': '교육', 'community': '지역·복지', 'health': '의료', 'mental-health': '정신건강',
    'legal': '사법·보호', 'government': '행정', 'work': '일·경제', 'religion': '종교', 'friends': '친구·이웃', 'other': '기타'
  };
  var TIE_KO = {
    'strong': '강한 지지', 'moderate': '보통', 'normal': '연계', 'weak': '약함',
    'stressful': '스트레스', 'conflictual': '갈등', 'broken': '단절'
  };
  var TIE_ALIASES = {
    '강함': 'strong', '강한': 'strong', '강한 지지': 'strong', '지지': 'strong', '도움': 'strong', '든든': 'strong', '높음': 'strong',
    '보통': 'moderate', '연계': 'normal', '연결': 'normal', '이용': 'moderate', '참여': 'moderate',
    '약함': 'weak', '약한': 'weak', '느슨': 'weak', '소수': 'weak', '드묾': 'weak',
    '스트레스': 'stressful', '부담': 'stressful', '힘듦': 'stressful',
    '갈등': 'conflictual', '대립': 'conflictual', '충돌': 'conflictual',
    '단절': 'broken', '끊김': 'broken', '연락두절': 'broken', '없음': 'broken'
  };
  var UNION_TYPES = ['married', 'divorced', 'separated', 'cohabiting'];
  var UNION_TYPE_KO = { 'married': '혼인', 'divorced': '이혼', 'separated': '별거', 'cohabiting': '동거' };
  var UNION_TYPE_ALIASES = {
    '혼인': 'married', '결혼': 'married', '부부': 'married', '재혼': 'married', 'married': 'married', 'marriage': 'married',
    '이혼': 'divorced', 'divorced': 'divorced', '이혼 후': 'divorced',
    '별거': 'separated', '별거 중': 'separated', 'separated': 'separated',
    '동거': 'cohabiting', 'cohabiting': 'cohabiting', '사실혼': 'cohabiting'
  };
  var BOND_TYPES = ['close', 'support', 'conflict', 'cutoff', 'distant'];
  var BOND_TYPE_KO = { 'close': '친밀', 'support': '지지', 'conflict': '갈등', 'cutoff': '단절', 'distant': '소원' };
  var BOND_TYPE_ALIASES = {
    '친밀': 'close', '밀착': 'close', '가까움': 'close', '친함': 'close', 'close': 'close', 'harmony': 'support',
    '지지': 'support', '도움': 'support', 'support': 'support',
    '갈등': 'conflict', '대립': 'conflict', 'hostile': 'conflict', 'conflict': 'conflict', '폭력': 'conflict', '학대': 'conflict',
    '단절': 'cutoff', '연락두절': 'cutoff', '끊김': 'cutoff', 'cutoff': 'cutoff',
    '소원': 'distant', '서먹': 'distant', '거리감': 'distant', 'distant': 'distant'
  };

  /* ------------------------------------------------------------------ *
   *  공통 유틸
   * ------------------------------------------------------------------ */
  function emptyModel() {
    return {
      version: 1,
      title: '',
      householdName: '',
      people: [],
      unions: [],
      bonds: [],
      resources: [],
      warnings: []
    };
  }

  function nextId(prefix, existing, startAt) {
    var max = startAt || 0;
    (existing || []).forEach(function (item) {
      var m = String(item.id || '').match(new RegExp('^' + prefix + '(\\d+)$'));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return prefix + (max + 1);
  }

  function pushUnique(arr, value) {
    if (arr.indexOf(value) === -1) arr.push(value);
  }

  function splitSentences(text) {
    // 마침표·줄바꿈·세미콜론·물음표·느낌표 기준. 괄호 안의 구분자는 자르지 않는다.
    var out = [];
    var buf = '';
    var depth = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '(' || ch === '（') depth++;
      if (ch === ')' || ch === '）') depth = Math.max(0, depth - 1);
      if (depth === 0 && /[.\n;。!?]/.test(ch)) {
        // '2019.' 같은 숫자 뒤 마침표는 문장 구분으로 봐도 무방
        if (buf.trim()) out.push({ text: buf.trim(), start: i - buf.length });
        buf = '';
      } else {
        buf += ch;
      }
    }
    if (buf.trim()) out.push({ text: buf.trim(), start: text.length - buf.length });
    return out;
  }

  function findRoleMentions(text) {
    var mentions = [];
    ROLE_RE.lastIndex = 0;
    var m;
    while ((m = ROLE_RE.exec(text))) {
      var alias = m[0];
      var start = m.index;
      var end = start + alias.length;
      var key = ROLE_ALIAS_MAP[alias];
      if (!key) continue;
      if (!boundaryOk(text, start, end)) continue;
      if (key === '부모') {
        // '부모'는 부·모 두 사람을 함께 가리킨다
        mentions.push({ key: '부', alias: alias, start: start, end: end, expandedFrom: '부모' });
        mentions.push({ key: '모', alias: alias, start: start, end: end, expandedFrom: '부모' });
      } else {
        mentions.push({ key: key, alias: alias, start: start, end: end });
      }
    }
    mentions.sort(function (a, b) { return a.start - b.start; });
    return mentions;
  }

  function parseSexToken(token) {
    var t = String(token).trim().toLowerCase();
    if (/^(남|남성|남자|남아|male|m|boy)$/.test(t)) return 'male';
    if (/^(여|여성|여자|여아|female|f|girl)$/.test(t)) return 'female';
    return null;
  }

  var FLAG_WORDS = {
    deceased: /^(사망|별세|고인|작고|돌아가심|돌아가셨음|숨짐|사별|deceased)$/,
    caregiver: /^(주양육|주양육자|양육|양육자|보호자|친권자|양육중|돌봄|주돌봄)$/,
    index: /^(중심|중심인물|중심 아동|인덱스|index|본인|주인공)$/,
    cohabit: /^(동거|동거중|함께\s*거주|같이\s*삶)$/
  };

  function applyDescriptor(person, token, nowYear) {
    var t = String(token || '').trim();
    if (!t) return;
    if (/^만?\s*\d{1,3}\s*(세|살)?$/.test(t)) {
      var mm = t.match(/(\d{1,3})/);
      var age = parseInt(mm[1], 10);
      if (age >= 0 && age <= 115) person.age = age;
      return;
    }
    if (/^(?:(?:19|20)\d{2})\s*(?:년생|년\s*출생|생|년생임)$/.test(t)) {
      var by = parseInt(t.match(/(\d{4})/)[1], 10);
      person.age = Math.max(0, nowYear - by);
      person.birthYear = by;
      return;
    }
    var sex = parseSexToken(t);
    if (sex) { person.sex = sex; return; }
    for (var flag in FLAG_WORDS) {
      if (FLAG_WORDS[flag].test(t)) { person[flag] = true; return; }
    }
    // 상태·관계 단어가 괄호에 들어온 경우
    if (/^(이혼|별거|재혼|연락두절|갈등|친밀|소원|단절)$/.test(t)) {
      person._tags = person._tags || [];
      pushUnique(person._tags, t);
      return;
    }
    // 그 밖의 서술(예: '독립', '중학생')은 메모로
    person.note = person.note ? (person.note + ' · ' + t) : t;
  }

  function readDescriptorAndAge(text, mention, person, nowYear) {
    var pos = mention.end;
    // 바로 뒤 괄호
    var rest = text.slice(pos);
    var pm = rest.match(/^\s*[\(（]([^)）]{0,60})[\)）]/);
    if (pm) {
      var inner = pm[1];
      var parts = inner.split(/[,，/·|]/);
      if (parts.length === 1 && /\s/.test(inner.trim())) {
        // '남 17'처럼 공백 구분 가능
        var spaced = inner.trim().split(/\s+/);
        if (spaced.length > 1 && spaced.every(function (s) { return /^\d{1,3}$/.test(s) || parseSexToken(s) || FLAG_WORDS.deceased.test(s) || FLAG_WORDS.caregiver.test(s) || FLAG_WORDS.index.test(s); })) {
          parts = spaced;
        }
      }
      parts.forEach(function (part) { applyDescriptor(person, part, nowYear); });
      pos += pm[0].length;
    }
    // 괄호가 없으면 바로 뒤 '52세' / '2009년생'
    rest = text.slice(pos);
    var am = rest.match(/^\s*(?:만\s*)?(\d{1,3})\s*(?:세|살)/);
    if (am && person.age == null) {
      person.age = parseInt(am[1], 10);
      pos += am[0].length;
    } else {
      var bm = rest.match(/^\s*((?:19|20)\d{2})\s*(?:년생|년\s*출생|생)/);
      if (bm && person.age == null) {
        var yr = parseInt(bm[1], 10);
        person.birthYear = yr;
        person.age = Math.max(0, nowYear - yr);
        pos += bm[0].length;
      }
    }
    return pos;
  }

  /* ------------------------------------------------------------------ *
   *  자연어 파싱
   * ------------------------------------------------------------------ */
  // '이혼 과정/진행/절차/중'을 일반 '이혼'보다 먼저 잡아 별거(진행 중)로 구분한다.
  var COUPLE_KEYWORD_RE = /(이혼\s*(?:과정|진행\s*중?|진행|절차|중)|이혼|별거|재혼|결혼|혼인|동거|사별|사실혼)/g;

  function isDivorceInProgressKw(kw) {
    return /^이혼\s*(?:과정|진행|절차|중)/.test(kw);
  }

  function keywordToUnionType(kw) {
    if (isDivorceInProgressKw(kw)) return 'separated';
    if (/^이혼/.test(kw)) return 'divorced';
    if (/^별거/.test(kw)) return 'separated';
    if (/^재혼/.test(kw)) return 'married';
    if (/^사실혼/.test(kw)) return 'cohabiting';
    if (/^동거/.test(kw)) return 'cohabiting';
    if (/^사별/.test(kw)) return 'married';
    if (/결혼|혼인/.test(kw)) return 'married';
    return null;
  }

  function findTopicMarker(text, mention, limit) {
    var tail = text.slice(mention.end, Math.min(limit, mention.end + 50));
    // 괄호 설명(예: '(52)', '(남, 17, 중심)')을 건너뛰고 조사를 본다
    var m = tail.match(/^\s*(?:[\(（][^\)）]{0,60}[\)）])?\s*(?:[\)）])?\s*(께서는|께서|은|는|이|가|도|와|과|랑|이랑|하고|을|를|의|에게|한테)/);
    return m ? m[1] : '';
  }

  // 최상위 쉼표·세미콜론 기준으로 현재 절의 [시작, 끝] 위치를 찾는다 (괄호 안 쉼표는 무시)
  function clauseRange(text, pos) {
    var depth = 0;
    var start = 0;
    for (var i = 0; i < pos && i < text.length; i++) {
      var ch = text[i];
      if (ch === '(' || ch === '（') depth++;
      else if (ch === ')' || ch === '）') depth = Math.max(0, depth - 1);
      else if (depth === 0 && (ch === ',' || ch === '，' || ch === ';')) start = i + 1;
    }
    depth = 0;
    var end = text.length;
    for (var j = pos; j < text.length; j++) {
      var c2 = text[j];
      if (c2 === '(' || c2 === '（') depth++;
      else if (c2 === ')' || c2 === '）') depth = Math.max(0, depth - 1);
      else if (depth === 0 && (c2 === ',' || c2 === '，' || c2 === ';')) { end = j; break; }
    }
    return [start, end];
  }

  function isObjectParticle(p) { return p === '을' || p === '를'; }
  function isSubjectParticle(p) { return p === '이' || p === '가' || p === '께서' || p === '께서는'; }
  function isTopicParticle(p) { return p === '은' || p === '는' || p === '도'; }
  function stripParens(s) { return String(s || '').replace(/[\(（][^\)）]*[\)）]/g, ''); }
  // 두 언급 사이에 조사·구두점만 있는지 (예: '와 ', '· ', ', ')
  function gapConnector(gap) {
    var g = stripParens(gap).trim();
    if (!g) return '';
    var m = g.match(/^(?:과|와|랑|이랑|하고|[·,/])$/);
    return m ? m[0] : '';
  }
  function gapHasWordConnector(gap) {
    var g = stripParens(gap).trim();
    return /^(?:과|와|랑|이랑|하고)$/.test(g);
  }
  // 두 위치 사이에 다른 절을 끝내는 연결 어미가 있으면 다른 절로 본다 (예: '별거 중이며', '돌아가셨고')
  function gapClauseBreak(textStr, fromEnd, toStart) {
    var g = stripParens(textStr.slice(fromEnd, toStart)).trim();
    var toks = g.split(/\s+/).filter(Boolean);
    for (var i = 1; i < toks.length; i++) {
      var tk = toks[i];
      if (/(?:며|지만|는데|면서|어서|아서|이고|했고|었고|였고)$/.test(tk)) return true;
      if (/[^하]고$/.test(tk)) return true;
    }
    return false;
  }

  function parseNatural(text, nowYear) {
    var model = emptyModel();
    var warnings = model.warnings;

    // 1) 인물 추출 ------------------------------------------------------
    var rawMentions = findRoleMentions(text);
    // '한부모 가정' 문구는 실제 부모(부/모·엄마/아빠·부친/모친 등)가 함께 언급되면
    // 가구 유형 설명일 뿐이므로 임시 '한부모' 인물을 만들지 않는다. (실제 부모를 주양육으로 표시)
    var hasSingleParentWord = rawMentions.some(function (mt) { return mt.key === '한부모'; });
    var hasRealParentMention = rawMentions.some(function (mt) { return mt.key === '부' || mt.key === '모'; });
    var suppressSingleParentNode = hasSingleParentWord && hasRealParentMention;
    // 미혼모/미혼부도 실제 부모(모·부)가 함께 언급되면 임시 노드를 만들지 않고 그 부모의 메모로만 남긴다.
    var suppressKeys = {};
    if (suppressSingleParentNode) suppressKeys['한부모'] = true;
    if (rawMentions.some(function (mt) { return mt.key === '미혼모'; }) && rawMentions.some(function (mt) { return mt.key === '모'; })) suppressKeys['미혼모'] = true;
    if (rawMentions.some(function (mt) { return mt.key === '미혼부'; }) && rawMentions.some(function (mt) { return mt.key === '부'; })) suppressKeys['미혼부'] = true;
    var mentions = rawMentions.filter(function (mt) { return !suppressKeys[mt.key]; });
    var peopleByKey = {};
    var people = [];
    var expandedRead = {};
    function ensurePerson(key) {
      var person = peopleByKey[key];
      if (person) return person;
      var info = ROLE_INFO[key] || { label: key, sex: 'unknown' };
      person = {
        id: 'p' + (people.length + 1),
        name: info.label,
        role: info.label,
        sex: info.sex,
        age: null,
        deceased: false,
        caregiver: false,
        index: false,
        cohabit: false,
        note: '',
        _key: key,
        _mentions: []
      };
      peopleByKey[key] = person;
      people.push(person);
      return person;
    }

    mentions.forEach(function (mt) {
      var key = mt.key;
      var person = ensurePerson(key);
      if (!mt.expandedFrom) {
        readDescriptorAndAge(text, mt, person, nowYear);
      } else {
        // '부모'는 부·모 두 사람을 만들지만 꾸러미 설명은 한 번만 읽는다
        var exKey = mt.expandedFrom + '@' + mt.start;
        if (!expandedRead[exKey]) {
          expandedRead[exKey] = true;
          readDescriptorAndAge(text, mt, person, nowYear);
        }
      }
      person._mentions.push(mt);
    });

    // 짧은 구어체 가구 유형: "조손가정" 처럼 역할 이름이 없어도 기본 구조를 만든다
    if (/조손\s*(?:가정|세대|가구|양육|집안)?/.test(text)) {
      var mentionedGrandparents = ['조부', '조모', '외조부', '외조모']
        .map(function (k) { return peopleByKey[k]; })
        .filter(Boolean);
      if (mentionedGrandparents.length) {
        // 외할머니·조모 등 구체적인 조부모가 이미 있으면 임시 조모 노드를 만들지 않고
        // 그 조부모를 주양육·동거로 표시한다.
        mentionedGrandparents.forEach(function (gp) {
          gp.caregiver = true;
          gp.cohabit = true;
          if (!gp.note) gp.note = '조손가정';
        });
      } else if (!peopleByKey['부'] && !peopleByKey['모']) {
        var gmPerson = ensurePerson('조모');
        gmPerson.caregiver = true;
        gmPerson.cohabit = true;
        if (!gmPerson.note) gmPerson.note = '조손가정';
      }
    }
    if (peopleByKey['한부모']) {
      peopleByKey['한부모'].caregiver = true;
      peopleByKey['한부모'].cohabit = true;
    }
    ['미혼모', '미혼부', '위탁모', '위탁부'].forEach(function (k) {
      if (peopleByKey[k]) {
        peopleByKey[k].caregiver = true;
        peopleByKey[k].cohabit = true;
      }
    });

    function addNote(p, noteText) {
      if (!p || !noteText) return;
      if (!p.note) p.note = noteText;
      else if (p.note.indexOf(noteText) === -1) p.note = p.note + ' · ' + noteText;
    }
    if (suppressKeys['미혼모'] && peopleByKey['모']) addNote(peopleByKey['모'], '미혼모');
    if (suppressKeys['미혼부'] && peopleByKey['부']) addNote(peopleByKey['부'], '미혼부');

    // 가구 유형 키워드 (임시 인물을 만들지 않고 중심 인물의 메모로 보존)
    var HOUSEHOLD_RE = {
      foster: /위탁\s*(?:가정|세대|가구|양육|중)/,
      groupHome: /공동생활가정|그룹홈|생활공동체/,
      facility: /(?:양육시설|보호시설|생활시설)|시설(?:에서|에)\s*(?:생활|지냄|지내|입소|거주)/,
      multicultural: /다문화/,
      onlyChild: /외동/,
      singleHousehold: /1인\s*가구|일인\s*가구|혼자\s*(?:살|삼|지냄|지내|생활|거주|산다|사는)/
    };
    function hasHouseholdKeyword(t) {
      return Object.keys(HOUSEHOLD_RE).some(function (k) { return HOUSEHOLD_RE[k].test(t); });
    }

    // 중심 인물(본인)이 빠진 짧은 문장: 부모·조부모·형제만 언급됐으면 '본인'을 자동 생성한다.
    // (아들·딸·손자·손녀가 직접 언급된 경우는 그 아이를 중심 인물로 두므로 만들지 않는다)
    if (people.length && !peopleByKey['본인'] && !people.some(function (p) { return p.index; })) {
      var hasFocalChild = ['아들', '딸', '손자', '손녀'].some(function (k) { return !!peopleByKey[k]; });
      if (!hasFocalChild) {
        var selfPerson = ensurePerson('본인');
        selfPerson.index = true;
      }
    }
    // 가구 유형만 적힌 문장(예: "1인 가구", "위탁가정")도 본인을 중심으로 기본 구조를 만든다
    if (!people.length && hasHouseholdKeyword(text)) {
      var soloSelf = ensurePerson('본인');
      soloSelf.index = true;
    }
    if (peopleByKey['본인']) {
      var selfForNote = peopleByKey['본인'];
      if (HOUSEHOLD_RE.foster.test(text)) addNote(selfForNote, '위탁가정');
      if (HOUSEHOLD_RE.groupHome.test(text)) addNote(selfForNote, '공동생활가정');
      if (HOUSEHOLD_RE.facility.test(text)) addNote(selfForNote, '생활시설');
      if (HOUSEHOLD_RE.multicultural.test(text)) addNote(selfForNote, '다문화 가정');
      if (HOUSEHOLD_RE.onlyChild.test(text)) addNote(selfForNote, '외동');
      if (HOUSEHOLD_RE.singleHousehold.test(text)) addNote(selfForNote, '1인 가구');
    }

    // 복수 형제자매 수량: "형 두 명", "여동생 둘" → 추가 노드 생성 (같은 역할 1명은 중복 생성하지 않음)
    var extraSiblings = [];
    (function () {
      var KOR_NUM = { '한': 1, '두': 2, '세': 3, '네': 4, '다섯': 5, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '둘': 2, '셋': 3, '넷': 4 };
      var cntRe = /(형|오빠|누나|언니|남동생|여동생|동생)\s*(?:이|가|은|는)?\s*(한|두|세|네|다섯|1|2|3|4|5)\s*(?:명|사람)|(형|오빠|누나|언니|남동생|여동생|동생)\s*(?:이|가|은|는)?\s*(둘|셋|넷)(?![가-힣])/g;
      var cm2;
      while ((cm2 = cntRe.exec(text))) {
        var alias = cm2[1] || cm2[3];
        var nWord = cm2[2] || cm2[4];
        var key = alias;
        var base = peopleByKey[key];
        var n = KOR_NUM[nWord] || 1;
        if (!base || n < 2) continue;
        for (var ei = 2; ei <= n; ei++) {
          var info = ROLE_INFO[key] || { label: alias, sex: 'unknown' };
          var ex = {
            id: 'p' + (people.length + 1), name: info.label + ' ' + ei, role: info.label, sex: info.sex,
            age: null, deceased: false, caregiver: false, index: false, cohabit: false, note: '',
            _key: key, _mentions: [], _extraOf: key
          };
          people.push(ex);
          extraSiblings.push(ex);
        }
      }
    })();

    if (!people.length) {
      // 가족 언급이 없어도 자원만 있을 수 있다 → 아래 자원 추출로 넘어간다
    }

    function mentionedIn(sentenceText, key) {
      // 문장 안에서 해당 역할 언급 찾기 (가벼운 검색)
      var re = new RegExp(Object.keys(ROLE_ALIAS_MAP).filter(function (a) { return ROLE_ALIAS_MAP[a] === key; })
        .sort(function (a, b) { return b.length - a.length; })
        .map(function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|'));
      return re.test(sentenceText);
    }

    // 2) 문장별 분석 -----------------------------------------------------
    var sentences = splitSentences(text);
    var sentenceMeta = sentences.map(function (s) {
      var sMentions = findRoleMentions(s.text);
      sMentions = sMentions.filter(function (mt) { return !suppressKeys[mt.key]; });
      // 같은 사람의 중복 언급(부모 확장 포함)을 하나로
      var uniq = [];
      sMentions.forEach(function (mt) {
        var exists = uniq.some(function (u) { return u.key === mt.key && Math.abs(u.start - mt.start) < 2; });
        if (!exists) uniq.push({ key: mt.key, alias: mt.alias, start: mt.start, end: mt.end, expandedFrom: mt.expandedFrom });
      });
      uniq.sort(function (a, b) { return a.start - b.start; });
      return { text: s.text, mentions: uniq };
    });

    // 3) 부부 관계(구조선) ----------------------------------------------
    function ensureUnion(personA, personB, type, label) {
      if (!personA || !personB || personA.id === personB.id) return null;
      // 부–모 관계는 항상 부를 앞에 둔다 (표시 순서·요약문 일관성)
      if (personA._key === '모' && personB._key === '부') { var swapP = personA; personA = personB; personB = swapP; }
      var found = null;
      for (var i = 0; i < model.unions.length; i++) {
        var u = model.unions[i];
        if (!u.b) continue;
        if ((u.a === personA.id && u.b === personB.id) || (u.a === personB.id && u.b === personA.id)) { found = u; break; }
      }
      if (!found) {
        found = { id: 'u' + (model.unions.length + 1), a: personA.id, b: personB.id, type: type || 'married', label: label || '', children: [] };
        model.unions.push(found);
      } else {
        if (type) found.type = type;
        if (label) found.label = label;
      }
      return found;
    }

    function ensureSingleUnion(parentPerson) {
      if (!parentPerson) return null;
      var found = null;
      for (var i = 0; i < model.unions.length; i++) {
        var u = model.unions[i];
        if (u.b === null && u.a === parentPerson.id) { found = u; break; }
      }
      if (!found) {
        found = { id: 'u' + (model.unions.length + 1), a: parentPerson.id, b: null, type: 'married', label: '', children: [] };
        model.unions.push(found);
      }
      return found;
    }

    function addChild(union, child) {
      if (!union || !child) return;
      if (child.id === union.a || (union.b && child.id === union.b)) return;
      if (union.children.indexOf(child.id) === -1) union.children.push(child.id);
    }

    function pickPairForKeyword(meta, kwStart, kwEnd) {
      var cr = clauseRange(meta.text, kwStart);
      var ms = meta.mentions.filter(function (m) { return m.start >= cr[0] && m.end <= cr[1]; });
      if (!ms.length) ms = meta.mentions;
      if (!ms.length) return null;
      // '부모는 이혼'처럼 부모가 함께 언급된 경우
      var expanded = ms.filter(function (m) { return m.expandedFrom === '부모'; });
      if (expanded.length && peopleByKey['부'] && peopleByKey['모']) {
        return [peopleByKey['부'], peopleByKey['모']];
      }
      var before = ms.filter(function (m) { return m.end <= kwStart; });
      var after = ms.filter(function (m) { return m.start >= kwEnd; });
      var b = before.length ? before[before.length - 1] : null;
      if (!b) {
        // 키워드가 먼저 나온 경우('이혼한 부와 모')
        if (after.length >= 2) return [peopleByKey[after[0].key], peopleByKey[after[1].key]];
        if (after.length === 1) b = after[0];
        else return null;
      }
      var personB = peopleByKey[b.key];
      var a = null;
      // B 앞쪽에서 주제 표지(은/는/이/가)가 붙은 가장 가까운 언급을 주어로 본다
      for (var i = before.length - 2; i >= 0; i--) {
        var cand = before[i];
        if (cand.key === b.key && Math.abs(cand.start - b.start) < 2) continue;
        var p = findTopicMarker(meta.text, cand, b.start);
        if (isTopicParticle(p) || isSubjectParticle(p)) { a = cand; break; }
      }
      if (!a) {
        for (var j = before.length - 2; j >= 0; j--) {
          if (before[j].key !== b.key) { a = before[j]; break; }
        }
      }
      if (!a && after.length) a = after[0];
      var personA = a ? peopleByKey[a.key] : null;
      if (!personA || personA.id === personB.id) {
        // 한 사람만 언급된 경우: 부↔모, 배우자↔본인 등 배우자 짝으로 보완
        if (personB._key === '부' && peopleByKey['모']) personA = peopleByKey['모'];
        else if (personB._key === '모' && peopleByKey['부']) personA = peopleByKey['부'];
        else if ((personB._key === '배우자' || personB._key === '남편' || personB._key === '아내') && peopleByKey['본인']) personA = peopleByKey['본인'];
        else if (personB._key === '새어머니' && peopleByKey['부']) personA = peopleByKey['부'];
        else if (personB._key === '새아버지' && peopleByKey['모']) personA = peopleByKey['모'];
      }
      if (!personA || personA.id === personB.id) return null;
      return [personA, personB];
    }

    function lastYearMatch(sentenceText, pos, yNow) {
      var cr = clauseRange(sentenceText, pos);
      var slice = sentenceText.slice(cr[0], pos);
      var re = /((?:19|20)\d{2})\s*(?:년(?:도)?)?|(재작년|작년)\s*(?:에|년)?/g;
      var m, last = null;
      while ((m = re.exec(slice))) {
        if (m[1]) {
          var after = slice.slice(m.index + m[0].length);
          if (/^\s*(?:생|출생)/.test(after)) continue; // '1974년생'은 생년이지 사건 연도가 아니다
        }
        last = m;
      }
      if (!last) return null;
      var baseY = (typeof yNow === 'number') ? yNow : (new Date().getFullYear());
      var yr = last[1] ? last[1] : String(baseY - (last[2] === '재작년' ? 2 : 1));
      return { year: yr, index: last.index };
    }
    function findYearBefore(sentenceText, pos, yNow) {
      var y = lastYearMatch(sentenceText, pos, yNow);
      return y ? y.year : '';
    }

    // '5세 때 부친과 이혼', '어릴 때 아빠와 이혼', '초등학생 때 부모 이혼'처럼 이혼 시점 표현을 관계 메모로 남긴다.
    function lastAgeCue(sentenceText, pos) {
      var cr = clauseRange(sentenceText, pos);
      var slice = sentenceText.slice(cr[0], pos);
      var cueRe = /(\d{1,3})\s*(?:세|살)\s*(?:때|무렵|즈음)|(?:어릴|어렸을)\s*때|어린\s*시절|어릴\s*적|(?:초등학교|초등학생)\s*때|(?:중학교|중학생)\s*때|(?:고등학교|고등학생)\s*때/g;
      var m, last = null;
      while ((m = cueRe.exec(slice))) last = m;
      if (!last) return null;
      var text = '';
      if (last[1]) text = last[1] + '세 때';
      else {
        var raw = last[0].replace(/\s+/g, ' ').trim();
        if (/초등/.test(raw)) text = '초등학생 때';
        else if (/중학/.test(raw)) text = '중학생 때';
        else if (/고등/.test(raw)) text = '고등학생 때';
        else if (/어릴|어렸을|어린|시절|적/.test(raw)) text = '어릴 때';
        else text = raw;
      }
      return { text: text, index: last.index };
    }
    function findAgeCueBefore(sentenceText, pos) {
      var a = lastAgeCue(sentenceText, pos);
      return a ? a.text : '';
    }

    // 시점 메모는 키워드에 가장 가까운 것(나이 시점 vs 연도)을 고른다
    function findTimeCueBefore(sentenceText, pos, yNow) {
      var a = lastAgeCue(sentenceText, pos);
      var y = lastYearMatch(sentenceText, pos, yNow);
      if (a && y) return (a.index >= y.index) ? a.text : (y.year + '년');
      if (a) return a.text;
      if (y) return y.year + '년';
      return '';
    }

    sentenceMeta.forEach(function (meta) {
      var re = new RegExp(COUPLE_KEYWORD_RE.source, 'g');
      var m;
      while ((m = re.exec(meta.text))) {
        var kw = m[0];
        var type = keywordToUnionType(kw);
        if (!type) continue;
        // '거리' 같은 단어 안의 '결혼' 오인 방지: 앞 글자가 한글이면 건너뜀
        if (m.index > 0 && isHangulSyllable(meta.text[m.index - 1]) && kw === '동거') {
          var beforeCh = meta.text[m.index - 1];
          if (beforeCh !== ' ' && !/[과와는은이가도,.]/.test(beforeCh)) continue;
        }
        var pair = pickPairForKeyword(meta, m.index, m.index + kw.length);
        if (!pair) continue;
        if (kw === '동거') {
          // '외조모와 동거'처럼 함께 사는 상대가 조부모·자녀 세대면 부부 관계선이 아니라 동거(가구)로만 본다
          var parentKeys = ['부', '모', '새어머니', '새아버지', '조부', '조모', '외조부', '외조모'];
          var childKeys = ['본인', '형', '오빠', '누나', '언니', '남동생', '여동생', '동생', '아들', '딸', '손자', '손녀'];
          var pairKeys = [pair[0]._key, pair[1]._key];
          var isCrossGeneration = (parentKeys.indexOf(pairKeys[0]) !== -1 && childKeys.indexOf(pairKeys[1]) !== -1) ||
            (childKeys.indexOf(pairKeys[0]) !== -1 && parentKeys.indexOf(pairKeys[1]) !== -1);
          if (isCrossGeneration) continue;
          // '외조모와 동거'의 '와' 뒤에 바로 동거가 오면 가구 표현으로 보고, 직계 조부모·형제는 부부쌍에서 제외
          var beforeKw = meta.text.slice(0, m.index);
          var attachedKey = '';
          for (var bi = meta.mentions.length - 1; bi >= 0; bi--) {
            var am = meta.mentions[bi];
            if (am.end > m.index) continue;
            var agap = meta.text.slice(am.end, m.index);
            if (/^[)）]?\s*(?:과|와|랑|이랑|하고)\s*$/.test(agap)) { attachedKey = am.key; break; }
            if (agap.trim() !== '' && !/^[)）]?\s*$/.test(agap)) break;
          }
          if (attachedKey && ['조부', '조모', '외조부', '외조모', '형', '오빠', '누나', '언니', '남동생', '여동생', '동생', '손자', '손녀'].indexOf(attachedKey) !== -1) continue;
        }
        var year = findYearBefore(meta.text, m.index, nowYear);
        var baseLabel = '결혼';
        if (isDivorceInProgressKw(kw)) baseLabel = '이혼 진행 중';
        else if (/^이혼/.test(kw)) baseLabel = '이혼';
        else if (/^별거/.test(kw)) baseLabel = '별거';
        else if (/^사별/.test(kw)) baseLabel = '사별';
        else if (/^재혼/.test(kw)) baseLabel = '재혼';
        else if (/^사실혼/.test(kw)) baseLabel = '사실혼';
        else if (/^동거/.test(kw)) baseLabel = '동거';
        else if (/결혼|혼인/.test(kw)) baseLabel = '결혼';
        var ageCue = /이혼|별거|사별|재혼/.test(kw) ? findAgeCueBefore(meta.text, m.index) : '';
        var label = '';
        if (/^(?:동거|사실혼)/.test(kw)) label = baseLabel;
        else if (ageCue) label = ageCue + ' ' + baseLabel;
        else if (year) label = baseLabel + ' ' + year;
        else label = baseLabel;
        ensureUnion(pair[0], pair[1], type, label);
        if (type === 'cohabiting' && /^(?:동거|사실혼)/.test(kw)) {
          // 동거·사실혼 부부는 함께 사는 것으로 표시
          pair[0].cohabit = true;
          pair[1].cohabit = true;
        }
        if (/^사별/.test(kw)) {
          // 사별 = 배우자가 먼저 세상을 떠남
          var idxNow = getIndexPerson();
          if (idxNow) {
            var otherP = (pair[0].id === idxNow.id) ? pair[1] : (pair[1].id === idxNow.id ? pair[0] : null);
            if (otherP) otherP.deceased = true;
          }
        }
      }
    });

    // 4) 사망·돌봄·메모·동거 --------------------------------------------
    function nearestMentionBefore(meta, pos, preferParticles) {
      var ms = meta.mentions.filter(function (m) { return m.end <= pos; });
      if (!ms.length) return null;
      // 주어 표지(이/가/께서) 우선
      if (preferParticles) {
        for (var i = ms.length - 1; i >= 0; i--) {
          var p = findTopicMarker(meta.text, ms[i], pos);
          if (preferParticles(p)) return ms[i];
        }
      }
      return ms[ms.length - 1];
    }

    function caregiversInClause(meta, verbStart) {
      // '조부와 조모가 본인과 여동생을 키우고' → 목적어(을/를) 묶음 앞까지가 주어
      var cr = clauseRange(meta.text, verbStart);
      var before = meta.mentions.filter(function (m) { return m.end <= verbStart && m.start >= cr[0]; });
      if (!before.length) return [];
      var objIdx = -1;
      for (var i = before.length - 1; i >= 0; i--) {
        var p = findTopicMarker(meta.text, before[i], verbStart);
        if (isObjectParticle(p)) { objIdx = i; break; }
      }
      if (objIdx > 0) {
        // 목적어 묶음의 시작을 찾는다: 앞쪽으로 과/와/랑/이랑/하고로 이어진 언급들
        var objStart = objIdx;
        for (var k = objIdx - 1; k >= 0; k--) {
          var pk = findTopicMarker(meta.text, before[k], before[objStart].start);
          if (pk === '과' || pk === '와' || pk === '랑' || pk === '이랑' || pk === '하고') objStart = k;
          else break;
        }
        var subjects = before.slice(0, objStart).filter(function (s) { return !gapClauseBreak(meta.text, s.end, verbStart); });
        if (subjects.length) return subjects;
      }
      // 목적어 표지가 없으면 이/가/께서 → 은/는 → 바로 앞 언급 순
      var subj = nearestMentionBefore(meta, verbStart, isSubjectParticle);
      if (subj && !gapClauseBreak(meta.text, subj.end, verbStart)) return [subj];
      var topic = nearestMentionBefore(meta, verbStart, function (p) { return isTopicParticle(p) || isSubjectParticle(p); });
      if (topic && !gapClauseBreak(meta.text, topic.end, verbStart)) return [topic];
      return [before[before.length - 1]];
    }

    // 조사 뒤에 한글이 바로 이어지면 조사가 아니다 (예: '부모 이혼'의 '이'를 주격 조사로 오인하지 않게)
    function strictTopicMarker(sentenceText, mention, limit) {
      var tail = sentenceText.slice(mention.end, Math.min(limit, mention.end + 60));
      tail = tail.replace(/^\s*(?:[\(（][^\)）]{0,60}[\)）])?\s*(?:[\)）])?\s*/, '');
      var m = tail.match(/^(께서는|께서|에서는|에게는|에게|한테는|한테|이랑|랑|하고|은|는|이|가|을|를|의|와|과|도|만|에|로|으로)(?=\s|$|[,.)·/])/);
      return m ? m[1] : '';
    }

    // '조모와 생활', '아버지·새어머니와 함께 살고'처럼 함께 사는 상대를 고른다.
    // 절 전체를 칠하지 않고 키워드 앞의 연결된 사람(과/와/랑/하고/·/,)과 절 주어만 표시한다.
    function pickCohabitMentions(meta, kwStart) {
      var cr = clauseRange(meta.text, kwStart);
      var ms = meta.mentions.filter(function (m) { return m.start >= cr[0] && m.end <= cr[1]; });
      if (!ms.length) ms = meta.mentions;
      var before = ms.filter(function (m) { return m.end <= kwStart; });
      if (!before.length) return [];
      var picked = [before[before.length - 1]];
      var li = before.length - 1;
      for (var i = li - 1; i >= 0; i--) {
        var prev = before[i], next = before[i + 1];
        if (prev.key === next.key && Math.abs(prev.start - next.start) < 2) continue;
        var gap = meta.text.slice(prev.end, next.start);
        if (gapConnector(gap)) {
          if (!picked.some(function (p) { return p.key === prev.key; })) picked.push(prev);
        } else break;
      }
      // 절의 주어(은/는/이/가)도 함께 사는 사람이다 (예: '본인은 아버지·새어머니와 함께 살고')
      ms.forEach(function (m) {
        if (m.end > kwStart) return;
        if (picked.some(function (p) { return p.key === m.key; })) return;
        if (gapClauseBreak(meta.text, m.end, kwStart)) return;
        var mk = strictTopicMarker(meta.text, m, kwStart);
        if (isTopicParticle(mk) || isSubjectParticle(mk)) picked.push(m);
      });
      // 주어가 '조부와 조모가'처럼 나열되면 앞쪽 조부도 함께 사는 사람이다
      picked.slice().forEach(function (pm) {
        var idx = before.indexOf(pm);
        for (var k = idx - 1; k >= 0; k--) {
          var prev = before[k], next = before[k + 1];
          if (prev.key === next.key && Math.abs(prev.start - next.start) < 2) continue;
          var gap = meta.text.slice(prev.end, next.start);
          if (gapConnector(gap)) {
            if (!picked.some(function (p) { return p.key === prev.key; })) picked.push(prev);
            continue;
          }
          break;
        }
      });
      return picked;
    }

    sentenceMeta.forEach(function (meta) {
      var st = meta.text;
      if (!meta.mentions.length) return;

      // 사망
      var deadRe = /(사망|별세|고인|작고|돌아가|세상을\s*떠|숨졌|숨짐|죽었|죽음)/g;
      var dm;
      while ((dm = deadRe.exec(st))) {
        var dcr = clauseRange(st, dm.index);
        var dmeta = { text: st, mentions: meta.mentions.filter(function (m) { return m.start >= dcr[0] && m.end <= dcr[1]; }) };
        var cand = nearestMentionBefore(dmeta, dm.index, function (p) { return isSubjectParticle(p) || isTopicParticle(p); });
        var deadCue = findTimeCueBefore(st, dm.index, nowYear);
        if (cand && peopleByKey[cand.key]) {
          peopleByKey[cand.key].deceased = true;
          if (deadCue) addNote(peopleByKey[cand.key], deadCue + ' 별세');
        }
        if (cand && cand.expandedFrom === '부모') {
          ['부', '모'].forEach(function (pk) {
            if (peopleByKey[pk]) {
              peopleByKey[pk].deceased = true;
              if (deadCue) addNote(peopleByKey[pk], deadCue + ' 별세');
            }
          });
        }
      }

      // 주양육·돌봄
      var careRe = /(돌보|키우|양육|보호하|보살피|부양|맡아|맡고|주양육)/g;
      var cm;
      while ((cm = careRe.exec(st))) {
        var subs = caregiversInClause(meta, cm.index);
        subs.forEach(function (s) {
          var p = peopleByKey[s.key];
          if (p && p._key !== '본인') p.caregiver = true;
        });
      }
      // '주양육'이라고 단독으로 적힌 경우(예: 조모(76, 주양육))는 위 괄호 파서가 처리

      // 동거·생활 (짧은 구어체: '외조모와 생활', '할머니랑 삼', '조모와 거주', '함께 살고', '같이 지냄')
      var coRe = /(?:함께|같이)\s*(?:살|사는|산다|삼|생활|거주|지냄|지낸|지내는|지내|머물)|(?:랑|이랑|와|과|하고)\s*(?:살|사는|산다|삼|생활|거주|지냄|지낸|지내는|지내)|동거|거주/g;
      var co;
      while ((co = coRe.exec(st))) {
        // '비동거'의 '동거'를 동거로 오인하지 않는다
        if (/^동거$/.test(co[0]) && co.index > 0 && st[co.index - 1] === '비') continue;
        var coMentions = pickCohabitMentions(meta, co.index);
        if (!coMentions.length) continue;
        coMentions.forEach(function (mt) {
          var p = peopleByKey[mt.key];
          if (!p) return;
          p.cohabit = true;
          if (p._key !== '본인' && p.note.indexOf('동거') === -1) {
            p.note = p.note ? (p.note + ' · 동거') : '동거';
          }
        });
        // 함께 사는 사람이 있으면 중심 인물(본인)도 같은 가구로 본다
        if (peopleByKey['본인']) peopleByKey['본인'].cohabit = true;
      }

      // 비동거: '따로 삶', '떨어져 살고', '비동거' → 동거 아님 + 메모
      var sepRe = /(?:따로|떨어져|별도로|분리되어)\s*(?:살|사는|산다|삼|생활|거주|지냄|지내|삶)|비동거/g;
      var sm;
      while ((sm = sepRe.exec(st))) {
        var scr = clauseRange(st, sm.index);
        var smeta = { text: st, mentions: meta.mentions.filter(function (m) { return m.start >= scr[0] && m.end <= scr[1]; }) };
        var sc = nearestMentionBefore(smeta, sm.index, function (p) { return isSubjectParticle(p) || isTopicParticle(p); });
        if (sc && peopleByKey[sc.key]) {
          var sp = peopleByKey[sc.key];
          sp.cohabit = false;
          addNote(sp, /비동거/.test(sm[0]) ? '비동거' : '따로 삶');
        }
      }

      // 메모 키워드 (시점 표현이 앞에 있으면 함께 붙인다: '초등학생 때 가출', '2025년 입원')
      var noteRe = /(독립|분가|군복무|군\s*입대|입대|재학\s*중|학업\s*중단|휴학|가출|입원|시설\s*입소|중학생|고등학생|초등학생|대학생)/g;
      var nm;
      while ((nm = noteRe.exec(st))) {
        // '초등학생 때'처럼 시점 표현으로 쓰인 단어는 메모가 아니다
        if (/^(?:중학생|고등학생|초등학생|대학생)$/.test(nm[0]) && /^\s*(?:때|시절|무렵|년)/.test(st.slice(nm.index + nm[0].length))) continue;
        var ncr = clauseRange(st, nm.index);
        var nmeta = { text: st, mentions: meta.mentions.filter(function (m) { return m.start >= ncr[0] && m.end <= ncr[1]; }) };
        var nc = nearestMentionBefore(nmeta, nm.index, null);
        if (nc && peopleByKey[nc.key]) {
          var np = peopleByKey[nc.key];
          var noteText = nm[0].replace(/\s+/g, ' ').trim();
          var noteCue = findTimeCueBefore(st, nm.index, nowYear);
          if (noteCue) noteText = noteCue + ' ' + noteText;
          if (np.note.indexOf(noteText) === -1) np.note = np.note ? (np.note + ' · ' + noteText) : noteText;
        }
      }
    });

    // '한부모 가정' + 실제 부모가 함께 언급된 경우: 임시 '한부모' 노드 대신
    // 그 부모를 주양육·동거로 표시한다. 부·모가 둘 다 있으면 동거 중인 쪽 → '한부모' 뒤에 먼저 나온 쪽 순.
    if (suppressSingleParentNode) {
      var parentCandidates = ['부', '모'].map(function (k) { return peopleByKey[k]; }).filter(Boolean);
      if (parentCandidates.length) {
        var chosenParent = null;
        if (parentCandidates.length === 1) {
          chosenParent = parentCandidates[0];
        } else {
          var cohabParents = parentCandidates.filter(function (p) { return p.cohabit; });
          if (cohabParents.length === 1) chosenParent = cohabParents[0];
          if (!chosenParent) {
            var spKeyword = rawMentions.filter(function (mt) { return mt.key === '한부모'; })[0];
            if (spKeyword) {
              var parentsAfter = rawMentions.filter(function (mt) {
                return (mt.key === '부' || mt.key === '모') && mt.start >= spKeyword.end;
              });
              if (parentsAfter.length) chosenParent = peopleByKey[parentsAfter[0].key];
            }
          }
          if (!chosenParent) chosenParent = cohabParents[0] || parentCandidates[0];
        }
        if (chosenParent) {
          chosenParent.caregiver = true;
          chosenParent.cohabit = true;
        }
      }
    }

    // 함께 사는 부모가 한 명뿐이면 그 부모를 주양육으로 본다 (예: '이혼 과정으로 엄마와 함께 살고')
    (function () {
      var cohParents = ['부', '모'].map(function (k) { return peopleByKey[k]; }).filter(function (p) { return p && p.cohabit && !p.deceased; });
      if (cohParents.length === 1) {
        var onlyP = cohParents[0];
        var otherP = onlyP._key === '부' ? peopleByKey['모'] : peopleByKey['부'];
        if (!otherP || !otherP.cohabit) onlyP.caregiver = true;
      }
    })();

    // 5) 정서 관계선(비구조선) ------------------------------------------
    function bondLabelFor(type, raw) {
      var s = String(raw || '').replace(/\s+/g, ' ').trim();
      if (type === 'cutoff') {
        if (/두절/.test(s)) return '연락두절';
        if (/절연/.test(s)) return '절연';
        if (/인연|연\s*(?:을|이)?\s*끊/.test(s)) return '연 끊음';
        if (/왕래/.test(s)) return '왕래 없음';
        if (/연락/.test(s)) return '연락 끊김';
        if (/소식/.test(s)) return '소식 없음';
        return '단절';
      }
      if (type === 'conflict') {
        if (/사이/.test(s)) return '사이 안 좋음';
        if (/관계/.test(s)) return '관계 안 좋음';
        if (/다투|다툼|다퉈|다툰/.test(s)) return /자주/.test(s) ? '자주 다툼' : '다툼';
        if (/싸움|싸우|싸운|싸워/.test(s)) return /자주/.test(s) ? '자주 싸움' : '싸움';
        if (/불화/.test(s)) return '불화';
        if (/험악/.test(s)) return '험악';
        if (/폭력|학대/.test(s)) return s;
        return '갈등';
      }
      if (type === 'distant') {
        if (/소원/.test(s)) return '소원';
        if (/서먹/.test(s)) return '서먹';
        if (/어색/.test(s)) return '어색';
        if (/거리감|멀어/.test(s)) return '거리감';
        if (/냉랭/.test(s)) return '냉랭';
        if (/소홀/.test(s)) return '소홀';
        return '소원';
      }
      if (type === 'close') {
        if (/관계/.test(s)) return '관계 좋음';
        if (/사이/.test(s)) return '사이 좋음';
        if (/잘\s*지내|잘\s*지냄|잘\s*지낸/.test(s)) return '잘 지냄';
        if (/통화/.test(s)) return s;
        if (/자주\s*연락/.test(s)) return '자주 연락';
        if (/친함|친한/.test(s)) return '친함';
        if (/의지/.test(s)) return '의지함';
        if (/가깝|가까움/.test(s)) return '가까움';
        if (/밀착/.test(s)) return '밀착';
        if (/친밀/.test(s)) return '친밀';
        if (/신뢰/.test(s)) return '신뢰';
        if (/애정/.test(s)) return '애정';
        if (/다정/.test(s)) return '다정';
        return '친밀';
      }
      if (type === 'support') {
        if (/지지/.test(s)) return '지지';
        if (/버팀목|힘이\s*되어/.test(s)) return '버팀목';
        if (/의지할/.test(s)) return '의지';
        return '지지';
      }
      return s;
    }

    var BOND_PATTERNS = [
      { type: 'cutoff', re: /(연락\s*(?:이|은|도)?\s*(?:두절|끊|안\s*됨|없|되지|어렵)|연락\s*두절|인연을?\s*끊|연\s*(?:을|이)?\s*끊|절연|왕래가?\s*(?:없|끊)|왕래\s*없음|소식이?\s*없|미접촉|단절|끊겨|끊긴|끊김)/g, label: '단절' },
      { type: 'conflict', re: /(사이가?\s*(?:안\s*좋|나쁘|나쁨|최악)|관계가?\s*(?:안\s*좋|나쁘|나쁨)|자주\s*다투|다툼|다퉈|다툰|싸움|싸우|싸운|싸워|불화|험악|갈등|대립|충돌|폭력|학대|원망|미워|증오|부딪|소송)/g, label: '갈등' },
      { type: 'distant', re: /(소원|서먹|어색|멀어|거리감|냉랭|소홀)/g, label: '소원' },
      { type: 'close', re: /(밀착|친밀|가깝|가까움|친함|친한|신뢰|애정|다정|의지하|의지함|의지해|의지한다|관계가?\s*(?:좋|원만|양호)|사이가?\s*좋|잘\s*지냄|잘\s*지내|잘\s*지낸다|자주\s*통화|자주\s*연락)/g, label: '친밀' },
      { type: 'support', re: /(지지해|지지함|지지가|지지를|지지하는|지지\s*관계|지지적|버팀목|힘이\s*되어|의지할)/g, label: '지지' }
    ];

    function pickBondPair(meta, kwStart) {
      var cr = clauseRange(meta.text, kwStart);
      var ms = meta.mentions.filter(function (m) { return m.start >= cr[0] && m.end <= cr[1]; });
      if (!ms.length) ms = meta.mentions;
      if (!ms.length) return null;
      var before = ms.filter(function (m) { return m.end <= kwStart; });
      if (!before.length) return null;
      var selfP = getIndexPerson();
      var b = before[before.length - 1];
      var personB = peopleByKey[b.key];
      if (!personB) return null;
      var bMarker = findTopicMarker(meta.text, b, kwStart);
      var isConnector = bMarker === '와' || bMarker === '과' || bMarker === '랑' || bMarker === '이랑' || bMarker === '하고' || bMarker === '의';
      // 1) '부와 모는'처럼 앞 언급과 주격 조사(과·와·랑·하고)로 이어진 경우 → 두 사람 사이의 관계
      function attachedPrev() {
        for (var i = before.length - 2; i >= 0; i--) {
          var cand = before[i];
          if (cand.key === b.key && Math.abs(cand.start - b.start) < 2) continue;
          var gap = meta.text.slice(cand.end, b.start);
          if (gapHasWordConnector(gap)) return cand;
          break;
        }
        return null;
      }
      if (isConnector || isTopicParticle(bMarker) || isSubjectParticle(bMarker)) {
        var prevAtt = attachedPrev();
        if (prevAtt) {
          var pPrev = peopleByKey[prevAtt.key];
          if (pPrev && pPrev.id !== personB.id) return [pPrev, personB];
        }
      }
      if (isConnector) {
        // '아버지와는 ... 관계가 좋음' → 절의 주어(은/는/이/가)가 있으면 그 사람, 없으면 중심 인물
        var subj = null;
        for (var i2 = before.length - 1; i2 >= 0; i2--) {
          var cand2 = before[i2];
          if (cand2 === b) continue;
          if (cand2.key === b.key && Math.abs(cand2.start - b.start) < 2) continue;
          if (gapClauseBreak(meta.text, cand2.end, b.start)) continue;
          var p2 = findTopicMarker(meta.text, cand2, b.start);
          if (isTopicParticle(p2) || isSubjectParticle(p2)) { subj = cand2; break; }
        }
        var personA = subj ? peopleByKey[subj.key] : selfP;
        if (!personA || personA.id === personB.id) personA = selfP;
        if (personA && personA.id !== personB.id) return [personA, personB];
        return null;
      }
      if (isTopicParticle(bMarker) || isSubjectParticle(bMarker) || isObjectParticle(bMarker)) {
        // '아버지는 연락두절', '아버지를 일주일에 한 번 만남' → 중심 인물과의 관계
        if (selfP && selfP.id !== personB.id) return [selfP, personB];
        return null;
      }
      var a = null;
      for (var j = before.length - 2; j >= 0; j--) {
        if (before[j].key !== b.key) { a = before[j]; break; }
      }
      var personA2 = a ? peopleByKey[a.key] : null;
      if (!personA2 || personA2.id === personB.id) {
        if (selfP && selfP.id !== personB.id) personA2 = selfP;
      }
      if (!personA2 || personA2.id === personB.id) return null;
      return [personA2, personB];
    }

    function getIndexPerson() {
      for (var i = 0; i < people.length; i++) if (people[i].index) return people[i];
      var self = peopleByKey['본인'];
      return self || null;
    }

    sentenceMeta.forEach(function (meta) {
      BOND_PATTERNS.forEach(function (bp) {
        bp.re.lastIndex = 0;
        var m;
        while ((m = bp.re.exec(meta.text))) {
          // 생태도 자원 괄호 안의 단어(예: '(갈등)')는 관계선으로 보지 않는다
          var before = meta.text.slice(0, m.index);
          var open = before.lastIndexOf('(');
          var close = before.lastIndexOf(')');
          if (open > close && open > -1) {
            var resSpan = RESOURCE_RE.source && new RegExp('(?:' + RESOURCE_RE.source + ')\\s*\\([^)]*$').test(before);
            if (resSpan) continue;
          }
          var pair = pickBondPair(meta, m.index);
          if (!pair) continue;
          // '아들·딸과 지지 관계'처럼 나열된 상대에게 모두 연결
          var partners = [pair[1]];
          var cr2 = clauseRange(meta.text, m.index);
          var inClause = meta.mentions.filter(function (mm) { return mm.start >= cr2[0] && mm.end <= cr2[1]; });
          var idxB = inClause.indexOf(pair[1]);
          // pair[1]은 people 참조이므로 원래 mention에서 찾는다
          var mentionB = null;
          for (var q = inClause.length - 1; q >= 0; q--) {
            if (peopleByKey[inClause[q].key] && peopleByKey[inClause[q].key].id === pair[1].id) { mentionB = inClause[q]; break; }
          }
          if (mentionB) {
            for (var w = inClause.indexOf(mentionB) - 1; w >= 0; w--) {
              var prevM = inClause[w];
              var nextM = inClause[w + 1];
              var gap = meta.text.slice(prevM.end, nextM.start);
              if (gapConnector(gap)) {
                var pObj = peopleByKey[prevM.key];
                if (pObj && pObj.id !== pair[0].id && !partners.some(function (pp) { return pp.id === pObj.id; })) partners.push(pObj);
              } else break;
            }
          }
          partners.forEach(function (partner) {
            // 이미 같은 타입의 관계가 있으면 중복 추가하지 않는다
            var dup = model.bonds.some(function (bd) {
              return bd.type === bp.type && ((bd.from === pair[0].id && bd.to === partner.id) || (bd.from === partner.id && bd.to === pair[0].id));
            });
            if (dup) return;
            var label = bondLabelFor(bp.type, m[0]);
            model.bonds.push({ id: 'b' + (model.bonds.length + 1), from: pair[0].id, to: partner.id, type: bp.type, label: label });
          });
        }
      });
    });

    // 5-2) 만남·연락 빈도 메모: '한 달에 한 번씩 만나서' → '월 1회 만남', '주 2회 통화' 등
    var KOR_N2 = { '한': 1, '두': 2, '세': 3, '네': 4, '1': 1, '2': 2, '3': 3, '4': 4 };
    function freqVerbKo(v) {
      if (/만나|만남|만났|만난|봄|본다|보고/.test(v)) return '만남';
      if (/통화|전화/.test(v)) return '통화';
      if (/연락|문자/.test(v)) return '연락';
      if (/방문|찾아/.test(v)) return '방문';
      if (/왕래/.test(v)) return '왕래';
      return '';
    }
    function freqVerbAfter(textStr, endPos) {
      var tail = textStr.slice(endPos, endPos + 12);
      var vm = tail.match(/^\s*(?:씩|에|는|도|을|를|와|과|랑|이랑|만|나)?\s*(만나|만남|만났|만난|통화|전화|연락|문자|방문|찾아|봄|본다|보고|왕래)/);
      return vm ? freqVerbKo(vm[1]) : '';
    }
    var FREQ_RULES = [
      { re: /(?:(?:한|매)\s*달에|매달|매월)\s*(?:한|1)\s*(?:번|차례)(?:씩)?|월\s*1\s*회/g, base: function () { return '월 1회'; } },
      { re: /(?:(?:한|매)\s*달에|매달|매월)\s*(?:두|세|2|3)\s*(?:번|차례)(?:씩)?|월\s*([2-3])\s*회/g, base: function (fm) { return '월 ' + (KOR_N2[fm[1]] || fm[1]) + '회'; } },
      { re: /(?:일주일에|한\s*주일에?|주\s*)\s*(?:한\s*번|1\s*번|한\s*차례|1\s*차례|1\s*회)/g, base: function () { return '주 1회'; } },
      { re: /(?:일주일에|한\s*주일에?)\s*(두|세|네|2|3|4)\s*(?:번|차례)(?:씩)?|주\s*([2-4])\s*회/g, base: function (fm) { return '주 ' + (KOR_N2[fm[1]] || fm[2] || fm[1]) + '회'; } },
      { re: /(?:일\s*년에|1\s*년에|한\s*해에)\s*한\s*두\s*번|연\s*1\s*[~\-]\s*2\s*회/g, base: function () { return '연 1~2회'; } },
      { re: /(?:일\s*년에|1\s*년에|한\s*해에)\s*(?:한|1)\s*(?:번|차례)/g, base: function () { return '연 1회'; } },
      { re: /명절에만|명절\s*때(?:만)?|명절\s*날(?:만)?/g, base: function () { return '명절에만'; } },
      { re: /자주\s*(?:통화|연락|만나|만남|봄|본다)/g, base: function () { return '자주'; }, keepVerb: true },
      { re: /가끔(?:씩)?/g, base: function () { return '가끔'; }, needsVerb: true }
    ];
    sentenceMeta.forEach(function (meta) {
      var found = [];
      FREQ_RULES.forEach(function (rule) {
        rule.re.lastIndex = 0;
        var fm;
        while ((fm = rule.re.exec(meta.text))) {
          var start = fm.index, end = fm.index + fm[0].length;
          if (found.some(function (f) { return start < f.end && end > f.start; })) continue;
          var label;
          if (rule.keepVerb) {
            label = fm[0].replace(/\s+/g, ' ').trim();
          } else {
            var base = rule.base(fm);
            var verb = freqVerbAfter(meta.text, end);
            if (rule.needsVerb && !verb) continue;
            label = base;
            if (verb && base.indexOf(verb) === -1) label = base + ' ' + verb;
          }
          found.push({ start: start, end: end, label: label });
        }
      });
      found.sort(function (a, b) { return a.start - b.start; });
      found.forEach(function (f) {
        var pair = pickBondPair(meta, f.start);
        if (!pair) {
          // 빈도 표현이 먼저 나온 경우('일주일에 한 번 아버지를 만남') → 뒤의 첫 언급
          var afterMs = meta.mentions.filter(function (m) { return m.start >= f.end; });
          if (afterMs.length && peopleByKey[afterMs[0].key]) {
            var selfP2 = getIndexPerson();
            if (selfP2 && selfP2.id !== peopleByKey[afterMs[0].key].id) pair = [selfP2, peopleByKey[afterMs[0].key]];
          }
        }
        if (!pair) return;
        var bond = null;
        model.bonds.forEach(function (bd) {
          if ((bd.from === pair[0].id && bd.to === pair[1].id) || (bd.from === pair[1].id && bd.to === pair[0].id)) bond = bd;
        });
        if (bond) {
          if (bond.label.indexOf(f.label) === -1) bond.label = (bond.label ? bond.label + ' · ' : '') + f.label;
          return;
        }
        // 정서 관계선이 없으면 상대 인물의 메모로 보존
        var idxP = getIndexPerson();
        var target = (idxP && pair[1].id === idxP.id) ? pair[0] : pair[1];
        if (target && target._key !== '본인') addNote(target, f.label);
      });
    });

    // 6) 중심 인물 정하기 ------------------------------------------------
    if (people.length) {
      var hasIndex = people.some(function (p) { return p.index; });
      if (!hasIndex) {
        var self = peopleByKey['본인'];
        if (self) self.index = true;
        else {
          var minor = people.filter(function (p) { return p.age != null && p.age <= 19; })
            .sort(function (a, b) { return a.age - b.age; });
          if (minor.length) minor[0].index = true;
          else {
            var withAge = people.filter(function (p) { return p.age != null; }).sort(function (a, b) { return a.age - b.age; });
            if (withAge.length) withAge[0].index = true;
            else people[0].index = true;
          }
        }
      }
    }

    var indexPerson = getIndexPerson();

    // 7) 기본 가족 구조 추론 --------------------------------------------
    var byKey = peopleByKey;

    function addSibling(child, ref) {
      if (child && ref && child.id !== ref.id) child.siblingOf = ref.id;
    }

    // 조부·조모 → 부 / 외조부·외조모 → 모
    function attachGrandparents(gpA, gpB, parentPerson) {
      if (!parentPerson) return;
      if (gpA && gpB) {
        var u = ensureUnion(gpA, gpB, null, '');
        addChild(u, parentPerson);
      } else if (gpA) {
        addChild(ensureSingleUnion(gpA), parentPerson);
      } else if (gpB) {
        addChild(ensureSingleUnion(gpB), parentPerson);
      }
    }
    attachGrandparents(byKey['조부'], byKey['조모'], byKey['부']);
    attachGrandparents(byKey['외조부'], byKey['외조모'], byKey['모']);

    // 부·모 → 본인·형제자매
    var siblingKeys = ['형', '오빠', '누나', '언니', '남동생', '여동생', '동생'];
    var children = [];
    if (indexPerson) children.push(indexPerson);
    siblingKeys.forEach(function (k) { if (byKey[k] && children.indexOf(byKey[k]) === -1) children.push(byKey[k]); });
    extraSiblings.forEach(function (p) { if (children.indexOf(p) === -1) children.push(p); });

    var father = byKey['부'], mother = byKey['모'];
    var singleParent = byKey['한부모'] || byKey['미혼모'] || byKey['미혼부'] || byKey['위탁모'] || byKey['위탁부'];
    if (children.length) {
      if (father && mother) {
        var uf = ensureUnion(father, mother, null, '');
        children.forEach(function (c) { addChild(uf, c); });
      } else if (father || mother) {
        var single = ensureSingleUnion(father || mother);
        children.forEach(function (c) { addChild(single, c); });
      } else if (singleParent) {
        var usp = ensureSingleUnion(singleParent);
        children.forEach(function (c) { addChild(usp, c); });
      } else {
        // 부모 없이 조부모만 언급된 경우(예: '할머니랑 삼', '외조모와 생활'): 본인을 조부모 아래에 연결
        var gpPairs = [[byKey['조부'], byKey['조모']], [byKey['외조부'], byKey['외조모']]];
        var linkedGp = false;
        for (var gi = 0; gi < gpPairs.length; gi++) {
          var gA = gpPairs[gi][0], gB = gpPairs[gi][1];
          if (!gA && !gB) continue;
          var gu = (gA && gB) ? ensureUnion(gA, gB, null, '') : ensureSingleUnion(gA || gB);
          children.forEach(function (c) { addChild(gu, c); });
          linkedGp = true;
          break;
        }
        if (!linkedGp && indexPerson) {
          siblingKeys.forEach(function (k) { if (byKey[k]) addSibling(byKey[k], indexPerson); });
          extraSiblings.forEach(function (p) { addSibling(p, indexPerson); });
        }
      }
    }

    // 삼촌·고모는 부의 형제, 이모는 모의 형제
    if (byKey['부']) {
      if (byKey['삼촌']) addSibling(byKey['삼촌'], byKey['부']);
      if (byKey['고모']) addSibling(byKey['고모'], byKey['부']);
    }
    if (byKey['모'] && byKey['이모']) addSibling(byKey['이모'], byKey['모']);

    // 배우자·새어머니·새아버지
    if (indexPerson && (byKey['배우자'] || byKey['남편'] || byKey['아내'])) {
      var spouse = byKey['배우자'] || byKey['남편'] || byKey['아내'];
      ensureUnion(indexPerson, spouse, null, '');
    }
    if (byKey['새어머니']) {
      if (byKey['부']) ensureUnion(byKey['부'], byKey['새어머니'], 'married', '재혼');
    }
    if (byKey['새아버지']) {
      if (byKey['모']) ensureUnion(byKey['모'], byKey['새아버지'], 'married', '재혼');
    }

    // 아들·딸 → 본인(과 배우자)의 자녀
    var ownChildren = [];
    if (byKey['아들']) ownChildren.push(byKey['아들']);
    if (byKey['딸']) ownChildren.push(byKey['딸']);
    if (ownChildren.length && indexPerson) {
      var spouseP = byKey['배우자'] || byKey['남편'] || byKey['아내'];
      var u0 = spouseP ? ensureUnion(indexPerson, spouseP, null, '') : ensureSingleUnion(indexPerson);
      ownChildren.forEach(function (c) { addChild(u0, c); });
    }

    // 손자·손녀 → 아들·딸이 있으면 그 밑에, 없으면 조부모·본인 밑에(메모로 보완)
    var grandChildren = [];
    if (byKey['손자']) grandChildren.push(byKey['손자']);
    if (byKey['손녀']) grandChildren.push(byKey['손녀']);
    if (grandChildren.length) {
      var viaChild = ownChildren.length ? ownChildren[0] : null;
      var gpA = byKey['조부'], gpB = byKey['조모'], gpEA = byKey['외조부'], gpEB = byKey['외조모'];
      grandChildren.forEach(function (c) {
        var gp = peopleByKey[c._key];
        if (gp && !gp.note) gp.note = '손자녀';
        if (c.id === (indexPerson && indexPerson.id)) {
          // 손자·손녀가 중심 인물이면 조부모 밑에 놓는다 (부모 미입력)
          if (gpA && gpB) addChild(ensureUnion(gpA, gpB, null, ''), c);
          else if (gpA) addChild(ensureSingleUnion(gpA), c);
          else if (gpB) addChild(ensureSingleUnion(gpB), c);
          else if (gpEA && gpEB) addChild(ensureUnion(gpEA, gpEB, null, ''), c);
          else if (gpEA) addChild(ensureSingleUnion(gpEA), c);
          else if (gpEB) addChild(ensureSingleUnion(gpEB), c);
          return;
        }
        if (viaChild) addChild(ensureSingleUnion(viaChild), c);
        else if (indexPerson) addChild(ensureSingleUnion(indexPerson), c);
      });
    }

    // 8) 생태도 자원 추출 ------------------------------------------------
    var resourceMap = {};
    RESOURCE_RE.lastIndex = 0;
    var rm;
    while ((rm = RESOURCE_RE.exec(text))) {
      var matched = rm[0];
      var def = RESOURCE_MAP[matched];
      if (!def) continue;
      var after = text.slice(rm.index + matched.length);
      var cueText = '';
      var tie = '';
      var pm = after.match(/^\s*[\(（]([^)）]{1,24})[\)）]/);
      if (pm) {
        cueText = pm[1].trim();
      } else {
        // 괄호가 없으면 같은 절 안쪽(최대 40자)에서 강도 단서 찾기
        var tail = after.slice(0, 40);
        var cut = tail.search(/[,.\n;。!?]/);
        if (cut > -1) tail = tail.slice(0, cut);
        cueText = tail.trim();
      }
      // 강도 판정
      var probe = cueText;
      if (/갈등|대립|충돌|불화/.test(probe)) tie = 'conflictual';
      else if (/스트레스|부담|힘듦|힘들|압박|불만|긴장|괴롭/.test(probe)) tie = 'stressful';
      else if (/약함|약한|소수|느슨|가끔|드묾|드물|적음|거의|조금/.test(probe)) tie = 'weak';
      else if (/단절|끊김|연락두절|없음|없다|미이용|안\s*감/.test(probe)) tie = 'broken';
      else if (/도움|지지|강함|강한|든든|의지|신뢰|정기|활발|좋음|친밀|지원|힘이\s*되어|털어놓|챙겨|보살|후원|따뜻/.test(probe)) tie = 'strong';
      else if (/보통|연계|이용|참여|다님|다니|방문|연결|연계됨|상담|출석|참석|등록/.test(probe)) tie = 'moderate';
      else {
        // 괄호 안이 '도움'·'보통'처럼 짧은 단어면 사전 조회
        var alias = TIE_ALIASES[cueText.replace(/\s+/g, '')];
        tie = alias || 'normal';
      }

      var label = '';
      if (pm && cueText && cueText.length <= 12) label = cueText;
      else label = TIE_KO[tie];

      var key = def.name;
      if (resourceMap[key]) {
        // 같은 자원이 다시 나오면 더 강한 근거(명시적 괄호)가 있을 때만 갱신
        if (pm && tie !== 'normal') { resourceMap[key].tie = tie; resourceMap[key].label = label; }
        continue;
      }
      var res = {
        id: 'r' + (model.resources.length + 1),
        name: def.name,
        category: def.category,
        tie: tie,
        label: label,
        note: ''
      };
      resourceMap[key] = res;
      model.resources.push(res);
    }

    // 9) 마무리 정리 ------------------------------------------------------
    // 고인은 주양육·동거로 표시하지 않는다
    people.forEach(function (p) { if (p.deceased) { p.caregiver = false; p.cohabit = false; } });
    // index 인물이 '본인'이 아닌 경우 '중심' 표시는 유지하되 이름은 그대로 둔다.
    model.people = people.map(finalizePerson);
    model.unions = model.unions.filter(function (u) {
      return u.a && (!u.b || u.b !== u.a);
    });
    model.unions.forEach(function (u, i) { u.id = 'u' + (i + 1); });
    model.bonds.forEach(function (b, i) { b.id = 'b' + (i + 1); });
    model.resources.forEach(function (r, i) { r.id = 'r' + (i + 1); });

    if (!model.people.length) warnings.push('가족 역할을 찾지 못했어요. 예: 부(52), 모(48), 본인(남, 17)처럼 역할과 나이를 적어 보세요.');
    model.householdName = computeHouseholdName(model);
    return model;
  }

  function finalizePerson(p) {
    return {
      id: p.id,
      name: p.name,
      role: p.role || p.name,
      sex: p.sex === 'male' || p.sex === 'female' ? p.sex : 'unknown',
      age: typeof p.age === 'number' ? p.age : null,
      deceased: !!p.deceased,
      caregiver: !!p.caregiver,
      index: !!p.index,
      cohabit: !!p.cohabit,
      note: p.note || '',
      siblingOf: p.siblingOf || null
    };
  }

  function computeHouseholdName(model) {
    var idx = null;
    model.people.forEach(function (p) { if (p.index) idx = p; });
    if (!idx) return '동거 가구';
    var members = [idx.name];
    model.people.forEach(function (p) {
      if (p.id === idx.id) return;
      if (p.cohabit || p.caregiver) {
        if (members.indexOf(p.name) === -1) members.push(p.name);
      }
    });
    if (members.length > 1) return members.join(' · ') + ' 가구';
    if (idx.note && idx.note.indexOf('1인 가구') !== -1) return idx.name + ' · 1인 가구';
    return idx.name + ' · 동거 가구';
  }

  /* ------------------------------------------------------------------ *
   *  AI JSON 브리지 파싱
   * ------------------------------------------------------------------ */
  function extractJson(text) {
    if (!text) return null;
    var s = String(text).trim();
    // 코드블록 제거
    s = s.replace(/^```[a-zA-Z]*\s*/m, '').replace(/```\s*$/m, '').trim();
    var first = s.indexOf('{');
    var last = s.lastIndexOf('}');
    if (first === -1 || last === -1 || last <= first) return null;
    var candidate = s.slice(first, last + 1);
    try { return JSON.parse(candidate); } catch (e) { return null; }
  }

  function normalizeSex(v) {
    if (v == null) return 'unknown';
    var t = String(v).trim().toLowerCase();
    if (/^(male|m|남|남자|남성|boy|man)$/.test(t)) return 'male';
    if (/^(female|f|여|여자|여성|girl|woman)$/.test(t)) return 'female';
    return 'unknown';
  }

  function toAge(v, nowYear) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && isFinite(v)) return Math.max(0, Math.min(115, Math.round(v)));
    var t = String(v).trim();
    var m4 = t.match(/^((?:19|20)\d{2})\s*(?:년생|년\s*출생|생)?$/);
    if (m4 && t.replace(/\D/g, '').length === 4) return Math.max(0, nowYear - parseInt(m4[1], 10));
    var m = t.match(/(\d{1,3})/);
    return m ? parseInt(m[1], 10) : null;
  }

  function normalizeUnionType(v) {
    if (v == null) return 'married';
    var t = String(v).trim();
    return UNION_TYPE_ALIASES[t] || UNION_TYPE_ALIASES[t.toLowerCase()] || 'married';
  }

  function normalizeBondType(v) {
    if (v == null) return 'conflict';
    var t = String(v).trim();
    return BOND_TYPE_ALIASES[t] || BOND_TYPE_ALIASES[t.toLowerCase()] || 'conflict';
  }

  function normalizeTie(v) {
    if (v == null) return 'normal';
    var t = String(v).trim();
    var a = TIE_ALIASES[t] || TIE_ALIASES[t.toLowerCase()];
    if (a) return a;
    if (TIE_KO[t]) return t;
    var low = t.toLowerCase();
    if (['strong', 'moderate', 'normal', 'weak', 'stressful', 'conflictual', 'broken'].indexOf(low) !== -1) return low;
    return 'normal';
  }

  var CATEGORY_ALIASES = {
    '교육': 'education', '학교': 'education', 'education': 'education',
    '지역': 'community', '복지': 'community', '지역·복지': 'community', 'community': 'community',
    '의료': 'health', '건강': 'health', 'health': 'health',
    '정신건강': 'mental-health', 'mental-health': 'mental-health', 'mentalhealth': 'mental-health',
    '사법': 'legal', '법': 'legal', '보호': 'legal', '사법·보호': 'legal', 'legal': 'legal',
    '행정': 'government', '정부': 'government', 'government': 'government',
    '일': 'work', '경제': 'work', '직장': 'work', '일·경제': 'work', 'work': 'work', 'financial': 'work',
    '종교': 'religion', 'religion': 'religion',
    '친구': 'friends', '이웃': 'friends', '친구·이웃': 'friends', 'friends': 'friends',
    '기타': 'other', 'other': 'other'
  };
  function normalizeCategory(v) {
    if (v == null) return 'other';
    var t = String(v).trim();
    return CATEGORY_ALIASES[t] || CATEGORY_ALIASES[t.toLowerCase()] || 'other';
  }

  function inferCategory(name) {
    var n = String(name || '');
    for (var i = 0; i < RESOURCE_DEFS.length; i++) {
      if (n.indexOf(RESOURCE_DEFS[i].key) !== -1 || RESOURCE_DEFS[i].name === n) return RESOURCE_DEFS[i].category;
    }
    if (/학교|학원|상담|교사|교수/.test(n)) return 'education';
    if (/복지|센터|기관|아동|주민/.test(n)) return 'community';
    if (/병원|의원|보건|치료|재활/.test(n)) return 'health';
    if (/정신|심리/.test(n)) return 'mental-health';
    if (/경찰|법원|소망|보호|검찰|법률/.test(n)) return 'legal';
    if (/교회|성당|사찰|절|종교/.test(n)) return 'religion';
    if (/친구|또래|이웃|동호회/.test(n)) return 'friends';
    if (/직장|회사|아르바이트|알바|일자리/.test(n)) return 'work';
    return 'other';
  }

  function normalizeJsonModel(obj, nowYear) {
    var model = emptyModel();
    var warnings = model.warnings;
    if (Array.isArray(obj)) obj = { people: obj };
    if (!obj || typeof obj !== 'object') return model;

    var rawPeople = Array.isArray(obj.people) ? obj.people : (Array.isArray(obj.members) ? obj.members : []);
    var nameToId = {};

    rawPeople.forEach(function (rp, i) {
      if (rp == null) return;
      if (typeof rp === 'string') rp = { name: rp };
      var name = String(rp.name || rp.label || rp.role || rp.이름 || ('인물' + (i + 1))).trim();
      if (!name) name = '인물' + (i + 1);
      // 중복 이름은 합친다
      if (nameToId[name]) return;
      var id = 'p' + (model.people.length + 1);
      var person = {
        id: id,
        name: name,
        role: String(rp.role || rp.역할 || name),
        sex: normalizeSex(rp.sex != null ? rp.sex : rp.성별),
        age: toAge(rp.age != null ? rp.age : rp.나이, nowYear),
        deceased: !!(rp.deceased || rp.사망),
        caregiver: !!(rp.caregiver || rp.주양육 || rp.주양육자),
        index: !!(rp.index || rp.중심 || rp.중심인물),
        cohabit: !!(rp.cohabit || rp.동거),
        note: String(rp.note || rp.메모 || '').trim(),
        siblingOf: null
      };
      model.people.push(person);
      nameToId[name] = id;
    });

    function resolveRef(ref) {
      if (ref == null) return null;
      var t = String(ref).trim();
      if (nameToId[t]) return nameToId[t];
      for (var i = 0; i < model.people.length; i++) {
        if (model.people[i].id === t) return t;
        if (model.people[i].name === t) return model.people[i].id;
      }
      // 부분 일치 (예: '아버지' → '부')
      var aliasMap = { '아버지': '부', '어머니': '모', '할머니': '조모', '할아버지': '조부', '아동': '본인', '내담자': '본인' };
      if (aliasMap[t] && nameToId[aliasMap[t]]) return nameToId[aliasMap[t]];
      return null;
    }

    var rawUnions = Array.isArray(obj.unions) ? obj.unions : (Array.isArray(obj.couples) ? obj.couples : []);
    rawUnions.forEach(function (ru) {
      if (!ru) return;
      var a = resolveRef(ru.a != null ? ru.a : (ru.from != null ? ru.from : ru.첫번째));
      var bRaw = ru.b != null ? ru.b : (ru.to != null ? ru.to : ru.두번째);
      var b = bRaw == null || bRaw === '' ? null : resolveRef(bRaw);
      if (!a) { warnings.push('관계의 한쪽 인물을 찾지 못해 건너뛰었어요: ' + JSON.stringify(ru)); return; }
      if (bRaw != null && bRaw !== '' && !b) warnings.push('짝으로 적힌 인물(' + bRaw + ')을(를) 찾지 못해 한쪽만 있는 관계로 처리했어요.');
      var u = { id: 'u' + (model.unions.length + 1), a: a, b: b, type: normalizeUnionType(ru.type || ru.관계 || ru.status), label: String(ru.label || ru.메모 || '').trim(), children: [] };
      var ch = Array.isArray(ru.children) ? ru.children : [];
      ch.forEach(function (c) {
        var cid = resolveRef(c);
        if (cid && cid !== u.a && cid !== u.b && u.children.indexOf(cid) === -1) u.children.push(cid);
      });
      model.unions.push(u);
    });

    var rawBonds = Array.isArray(obj.bonds) ? obj.bonds : (Array.isArray(obj.relations) ? obj.relations : []);
    rawBonds.forEach(function (rb) {
      if (!rb) return;
      var from = resolveRef(rb.from != null ? rb.from : rb.a);
      var to = resolveRef(rb.to != null ? rb.to : rb.b);
      if (!from || !to || from === to) { warnings.push('정서 관계의 인물을 찾지 못해 건너뛰었어요: ' + JSON.stringify(rb)); return; }
      var btype = normalizeBondType(rb.type || rb.유형);
      model.bonds.push({
        id: 'b' + (model.bonds.length + 1),
        from: from,
        to: to,
        type: btype,
        label: String(rb.label || rb.메모 || '').trim() || BOND_TYPE_KO[btype]
      });
    });

    var rawResources = Array.isArray(obj.resources) ? obj.resources : (Array.isArray(obj.systems) ? obj.systems : []);
    var seen = {};
    rawResources.forEach(function (rr) {
      if (rr == null) return;
      if (typeof rr === 'string') rr = { name: rr };
      var name = String(rr.name || rr.label || rr.이름 || '').trim();
      if (!name) return;
      if (seen[name]) return;
      seen[name] = true;
      var tie = normalizeTie(rr.tie != null ? rr.tie : (rr.strength != null ? rr.strength : (rr.관계 || rr.강도)));
      var cat = rr.category || rr.분류 || rr.유형;
      model.resources.push({
        id: 'r' + (model.resources.length + 1),
        name: name,
        category: cat ? normalizeCategory(cat) : inferCategory(name),
        tie: tie,
        label: String(rr.label || rr.메모 || '').trim() || TIE_KO[tie],
        note: String(rr.note || '').trim()
      });
    });

    if (!model.people.length && !model.resources.length) {
      warnings.push('JSON에서 인물이나 자원을 찾지 못했어요.');
    } else if (!model.people.some(function (p) { return p.index; })) {
      var self = null;
      model.people.forEach(function (p) { if (p.name === '본인' || p.role === '본인') self = p; });
      if (self) self.index = true;
      else if (model.people.length) model.people[0].index = true;
    }

    // siblingOf
    if (Array.isArray(obj.siblings) || Array.isArray(obj.siblingOf)) {
      // 선택 사항: {siblingOf: {person: ref, sibling: ref}} 또는 people[].siblingOf 처리
    }
    rawPeople.forEach(function (rp, i) {
      if (rp && rp.siblingOf) {
        var p = model.people[i];
        var ref = resolveRef(rp.siblingOf);
        if (p && ref && p.id !== ref) p.siblingOf = ref;
      }
    });

    model.title = String(obj.title || obj.제목 || '').trim();
    model.householdName = String(obj.householdName || '').trim() || computeHouseholdName(model);
    return model;
  }

  /* ------------------------------------------------------------------ *
   *  공개 API
   * ------------------------------------------------------------------ */
  function parse(text, opts) {
    opts = opts || {};
    var nowYear = opts.nowYear || new Date().getFullYear();
    var trimmed = String(text == null ? '' : text).trim();
    if (!trimmed) return emptyModel();
    if (trimmed[0] === '{' || trimmed[0] === '[' || /```/.test(trimmed)) {
      var json = extractJson(trimmed);
      if (json) return normalizeJsonModel(json, nowYear);
    }
    // 문장 중간에 JSON이 섞여 들어온 경우도 시도
    if (trimmed.indexOf('{') !== -1 && trimmed.lastIndexOf('}') > trimmed.indexOf('{')) {
      var maybe = extractJson(trimmed);
      if (maybe && (Array.isArray(maybe.people) || Array.isArray(maybe.resources) || Array.isArray(maybe.people))) {
        return normalizeJsonModel(maybe, nowYear);
      }
    }
    return parseNatural(trimmed, nowYear);
  }

  function parseJsonBridge(text, opts) {
    opts = opts || {};
    var nowYear = opts.nowYear || new Date().getFullYear();
    var json = extractJson(text);
    if (!json) return { ok: false, error: 'JSON 형식을 찾지 못했어요. AI가 준 결과에서 { … } 부분을 그대로 붙여넣어 주세요.', model: emptyModel() };
    try {
      var model = normalizeJsonModel(json, nowYear);
      return { ok: true, model: model };
    } catch (e) {
      return { ok: false, error: 'JSON을 읽는 중 문제가 생겼어요: ' + e.message, model: emptyModel() };
    }
  }

  // 사용자가 저장해 둔 모델·불러온 JSON 파일을 안전하게 정리
  function normalizeModel(raw, opts) {
    opts = opts || {};
    var nowYear = opts.nowYear || new Date().getFullYear();
    if (!raw || typeof raw !== 'object') return emptyModel();
    var m = normalizeJsonModel(raw, nowYear);
    if (raw.title) m.title = String(raw.title);
    if (raw.householdName) m.householdName = String(raw.householdName);
    // siblingOf 유지
    if (Array.isArray(raw.people)) {
      var byId = {};
      m.people.forEach(function (p) { byId[p.id] = p; });
      m.people.forEach(function (p, i) {
        var src = raw.people[i];
        if (src && src.siblingOf && byId[src.siblingOf]) p.siblingOf = src.siblingOf;
      });
    }
    return m;
  }

  function stats(model) {
    if (!model) return { people: 0, resources: 0, unions: 0, bonds: 0, relations: 0 };
    var u = (model.unions || []).length;
    var b = (model.bonds || []).length;
    return {
      people: (model.people || []).length,
      resources: (model.resources || []).length,
      unions: u,
      bonds: b,
      relations: u + b
    };
  }

  function personName(model, id) {
    var found = null;
    (model.people || []).forEach(function (p) { if (p.id === id) found = p; });
    return found ? found.name : '';
  }

  function bondLabel(model, bond) {
    if (bond.label) return bond.label;
    return BOND_TYPE_KO[bond.type] || bond.type;
  }

  // AI 행정실·문서 붙여넣기용 텍스트 요약
  function describe(model) {
    var lines = [];
    var st = stats(model);
    lines.push('[가계도 · 생태도 요약]');
    lines.push('· 인물 ' + st.people + '명 · 가족 관계 ' + st.unions + '개 · 정서 관계 ' + st.bonds + '개 · 주변 자원 ' + st.resources + '개');
    if (model.title) lines.push('· 제목: ' + model.title);
    if (model.people && model.people.length) {
      lines.push('');
      lines.push('■ 가족 (' + model.people.length + '명)');
      model.people.forEach(function (p) {
        var bits = [];
        bits.push(p.name);
        bits.push(p.sex === 'male' ? '남' : p.sex === 'female' ? '여' : '성별 미상');
        if (p.age != null) bits.push(p.age + '세');
        if (p.deceased) bits.push('사망');
        if (p.index) bits.push('중심 인물');
        if (p.caregiver) bits.push('주양육');
        if (p.cohabit) bits.push('동거');
        if (p.note) bits.push('메모: ' + p.note);
        lines.push('- ' + bits.join(', '));
      });
    }
    if (model.unions && model.unions.length) {
      lines.push('');
      lines.push('■ 가족 구조');
      model.unions.forEach(function (u) {
        var a = personName(model, u.a) || '?';
        var b = u.b ? (personName(model, u.b) || '?') : '';
        var line = '';
        if (b) {
          line = '- ' + a + ' – ' + b + ': ' + (UNION_TYPE_KO[u.type] || u.type) + (u.label && u.label !== (UNION_TYPE_KO[u.type] || u.type) ? ' (' + u.label + ')' : '');
        } else {
          line = '- ' + a + (u.label ? ' (' + u.label + ')' : '');
        }
        var kids = (u.children || []).filter(function (id) { return id !== u.a && id !== u.b; });
        if (kids.length) {
          line += ' → 자녀: ' + kids.map(function (id) { return personName(model, id) || id; }).join(', ');
        }
        lines.push(line);
      });
    }
    if (model.bonds && model.bonds.length) {
      lines.push('');
      lines.push('■ 정서 관계');
      model.bonds.forEach(function (b) {
        lines.push('- ' + personName(model, b.from) + ' – ' + personName(model, b.to) + ': ' + (BOND_TYPE_KO[b.type] || b.type) + (b.label && b.label !== BOND_TYPE_KO[b.type] ? ' (' + b.label + ')' : ''));
      });
    }
    if (model.resources && model.resources.length) {
      lines.push('');
      lines.push('■ 주변 자원 (' + model.resources.length + '개)');
      model.resources.forEach(function (r) {
        lines.push('- ' + r.name + ' [' + (RESOURCE_CATEGORY_KO[r.category] || r.category) + ']: ' + (TIE_KO[r.tie] || r.tie) + (r.label && r.label !== TIE_KO[r.tie] ? ' (' + r.label + ')' : '') + (r.note ? ' · ' + r.note : ''));
      });
    }
    lines.push('');
    lines.push('※ 위 내용은 가명·관계만 담은 요약이며, 원본은 사용자의 기기 안에서만 처리되었습니다.');
    return lines.join('\n');
  }

  function buildPrompt(recordPlaceholder) {
    var ph = recordPlaceholder || '(여기에 상담 기록을 붙여넣으세요)';
    return [
      '당신은 사회복지 상담 기록을 가계도·생태도 데이터로 정리하는 도우미입니다.',
      '아래 상담 기록에서 실명·전화번호·주민등록번호·주소·학교명 등 개인정보는 모두 빼고, 가명(부, 모, 조모, 본인, 형 등)과 관계만 사용하세요.',
      '설명 문장이나 코드블록 표시 없이, 아래 형식의 JSON 객체 하나만 출력하세요.',
      '',
      '{',
      '  "title": "사례 제목(가명)",',
      '  "people": [',
      '    {"name": "본인", "sex": "male | female | unknown", "age": 17, "deceased": false, "caregiver": false, "index": true, "note": "중심 인물"}',
      '  ],',
      '  "unions": [',
      '    {"a": "부", "b": "모", "type": "married | divorced | separated | cohabiting", "label": "이혼 2019", "children": ["본인", "형"]}',
      '  ],',
      '  "bonds": [',
      '    {"from": "본인", "to": "부", "type": "close | support | conflict | cutoff | distant", "label": "갈등"}',
      '  ],',
      '  "resources": [',
      '    {"name": "학교 상담실", "category": "education | community | health | mental-health | legal | government | work | religion | friends | other", "tie": "strong | moderate | normal | weak | stressful | conflictual | broken", "label": "강한 지지"}',
      '  ]',
      '}',
      '',
      '규칙:',
      '1) people의 name은 기록에 나온 가명·역할을 그대로 쓰고, unions/bonds의 a·b·from·to·children은 그 name과 똑같이 적으세요.',
      '2) 한쪽 부모만 언급되면 unions에 그 부모를 a로, b는 null, children에 자녀를 적으세요.',
      '3) 이혼·별거처럼 구조적인 관계는 unions에, 감정·갈등·단절·친밀은 bonds에 적으세요.',
      '4) 추측하지 말고 기록에 있는 내용만 적으세요. 모르는 나이는 null로 두세요.',
      '5) 출력은 JSON만. 앞뒤에 인사말이나 설명을 붙이지 마세요.',
      '',
      '--- 상담 기록 시작 ---',
      ph,
      '--- 상담 기록 끝 ---'
    ].join('\n');
  }

  var SAMPLES = [
    {
      id: 'sample-1',
      title: '가상 사례 1 · 이혼 가정과 조모 양육',
      text: '부(52)와 모(48)는 2019년 이혼했고, 현재 조모(76)가 본인(남, 17, 중심)을 돌보고 있음. 형(남, 20)은 독립. 본인은 부와 갈등, 조모와 밀착 관계. 주변 자원은 학교 상담실(도움), 지역아동센터(보통), 아르바이트(스트레스).'
    },
    {
      id: 'sample-2',
      title: '가상 사례 2 · 조손가정',
      text: '조부(78)와 조모(75)가 본인(남, 14)과 여동생(12)을 키우고 있음. 부(45)와 모(43)는 별거 중이고 아버지는 연락두절. 본인은 조모와 친밀하고 학교와 지역아동센터를 다니며, 또래 친구는 거의 없음.'
    },
    {
      id: 'sample-3',
      title: '가상 사례 3 · 재혼 가정',
      text: '아버지(55)는 어머니(50)와 이혼한 뒤 새어머니(47)와 재혼했고, 본인(남, 16)은 아버지·새어머니와 함께 살고 있음. 어머니는 연락두절. 본인은 새어머니와 갈등이 있고, 학교 상담실과 교회가 도움이 됨. 아르바이트로 스트레스를 받음.'
    }
  ];

  var api = {
    VERSION: VERSION,
    parse: parse,
    parseJsonBridge: parseJsonBridge,
    normalizeModel: normalizeModel,
    extractJson: extractJson,
    stats: stats,
    describe: describe,
    buildPrompt: buildPrompt,
    computeHouseholdName: computeHouseholdName,
    normalizeTie: normalizeTie,
    normalizeUnionType: normalizeUnionType,
    normalizeBondType: normalizeBondType,
    normalizeSex: normalizeSex,
    normalizeCategory: normalizeCategory,
    inferCategory: inferCategory,
    SAMPLES: SAMPLES,
    ROLE_INFO: ROLE_INFO,
    RESOURCE_CATEGORY_KO: RESOURCE_CATEGORY_KO,
    TIE_KO: TIE_KO,
    UNION_TYPE_KO: UNION_TYPE_KO,
    BOND_TYPE_KO: BOND_TYPE_KO,
    RESOURCE_CATEGORIES: RESOURCE_CATEGORIES,
    UNION_TYPES: UNION_TYPES,
    BOND_TYPES: BOND_TYPES
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.GenogramParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
