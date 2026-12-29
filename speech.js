/*!
 * 한눈에 가족도 — 음성 입력(Web Speech API) 연속 녹음 · 중복 병합 헬퍼 (speech.js) v1.2.3
 *
 * ① 연속 녹음(createSession)
 *   - 마이크 버튼을 한 번 누르면 녹음 시작 → 사용자가 다시 눌러 중지할 때까지 끊기지 않는다.
 *   - 무음·시간 초과 등으로 브라우저가 onend를 불러도 userStopped === false 이면
 *     짧은 지연(기본 160ms) 뒤 새 SpeechRecognition으로 자동 재연결한다.
 *   - no-speech·aborted 같은 일시 오류는 듣기를 끄지 않는다. 권한 거부(not-allowed·service-not-allowed)나
 *     인터넷 끊김(network), 마이크 없음(audio-capture), 한국어 미지원(language-not-supported)일 때만
 *     깔끔하게 종료하고 안내한다.
 *   - 중지 버튼을 누르면 userStopped = true 로 멈추고, 마지막 final이 최대 1.8초 늦게 도착할 수 있어
 *     onend 또는 stopFallback(1800ms)까지 기다렸다가 그때까지의 확정(final)·진행 중(interim) 문장을
 *     중복 없이 합쳐 한 번만 반영한다.
 *
 * ② 중복 병합(appendUniqueTranscript / collapseSegments / joinSegments)
 *   - 안드로이드 크롬은 onresult의 event.results에 누적된 전체 문장을 반복해서 담아 보낸다.
 *     (예: ["부모", "부모 이혼", "부모 이혼", "부모 이혼 외조모와", "부모 이혼 외조모와 생활"])
 *   - 들어온 문장이 이미 붙어 있는 글의 끝부분과 같으면(또는 같은 말의 반복이면) 건너뛰고,
 *     앞 글의 끝과 새 글의 앞이 2글자 이상 겹치면 겹친 만큼만 한 번 남긴다.
 *   - 말로 보육일지(voice-care-log)에서 실기기로 검증한 병합 규칙과 같은 방식입니다.
 *
 * 브라우저(전역 GenogramSpeech)와 Node(CommonJS module.exports)에서 모두 동작합니다.
 */
(function (root) {
  'use strict';

  var VERSION = '1.2.3';

  // 자동 재연결까지 기다리는 시간(ms) — 무음으로 onend가 온 뒤 이만큼 뒤에 다시 듣는다
  var RESTART_DELAY = 160;
  // 중지를 누른 뒤 마지막 final·onend를 기다리는 안전 시간(ms) — 안드로이드 크롬은 최대 1.8초 늦게 온다
  var STOP_FALLBACK = 1800;

  /* ── 기존(v1.1) 병합 헬퍼 — 이전 테스트·호출부와 호환 유지 ───────────── */

  function normalize(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  // a의 끝과 b의 앞이 겹치는 가장 긴 길이 (2글자 이상일 때만 의미 있게 사용)
  function overlapLength(a, b) {
    var max = Math.min(a.length, b.length);
    for (var k = max; k >= 2; k--) {
      if (a.slice(a.length - k) === b.slice(0, k)) return k;
    }
    return 0;
  }

  /**
   * 청크 배열을 중복 없이 하나의 문장으로 합친다.
   * - 직전 누적과 같은 청크 → 건너뜀
   * - 현재 청크가 직전 누적 문자열로 시작(startsWith) → 누적 전체로 교체 (안드로이드 크롬)
   * - 현재 청크가 직전 누적의 앞부분(더 짧은 이전 값) → 건너뜀
   * - 그 밖에는 겹치는 글자(예: '이혼' / '이혼 외조모와')만 이어 붙인다
   */
  function mergeChunks(chunks) {
    var acc = '';
    var list = chunks || [];
    for (var i = 0; i < list.length; i++) {
      var c = normalize(list[i]);
      if (!c) continue;
      if (!acc) { acc = c; continue; }
      if (c === acc) continue;
      if (c.indexOf(acc) === 0) { acc = c; continue; } // 누적 전체가 다시 온 경우 → 교체
      if (acc.indexOf(c) === 0) continue; // 더 짧은 이전 값이 다시 온 경우 → 무시
      if (acc.length > c.length && acc.slice(-c.length - 1) === ' ' + c) continue; // 꼬리 중복
      var ov = overlapLength(acc, c);
      if (ov >= 2) acc = acc + c.slice(ov);
      else acc = acc + ' ' + c;
    }
    return acc;
  }

  /**
   * SpeechRecognitionEvent에서 최종(final)/중간(interim) 문장을 뽑는다.
   * event.results는 항상 0번부터 끝까지 순회한다 (resultIndex에 의존하지 않는다).
   */
  function parseEvent(event) {
    var finalChunks = [];
    var interimChunks = [];
    var results = event && event.results ? event.results : [];
    for (var i = 0; i < results.length; i++) {
      var res = results[i];
      if (!res) continue;
      var alt = res[0] || {};
      var transcript = alt.transcript != null ? alt.transcript : (res.transcript != null ? res.transcript : '');
      var t = normalize(transcript);
      if (!t) continue;
      if (res.isFinal) finalChunks.push(t);
      else interimChunks.push(t);
    }
    var finalText = mergeChunks(finalChunks);
    var interimText = mergeChunks(interimChunks);
    return {
      final: finalText,
      interim: interimText,
      text: composeTranscript(finalText, interimText),
      gotFinal: finalText.length > 0
    };
  }

  // 최종 문장과 중간 문장을 하나의 표시용 문장으로 합친다
  function composeTranscript(finalText, interimText) {
    var f = normalize(finalText);
    var it = normalize(interimText);
    if (!f) return it;
    if (!it) return f;
    if (it === f) return f;
    if (it.indexOf(f) === 0) return it; // 중간 결과가 최종 문장까지 포함한 경우
    if (f.indexOf(it) === 0) return f; // 낡은 중간 결과
    var ov = overlapLength(f, it);
    if (ov >= 2) return f + it.slice(ov);
    return f + ' ' + it;
  }

  /**
   * 세션 전체에서 onresult 이벤트 하나를 처리한다.
   * prevFinal: 이전 이벤트까지 확정된 문장, event: SpeechRecognitionEvent
   * → { final, interim, text }
   */
  function mergeSession(prevFinal, event) {
    var parsed = parseEvent(event);
    var prev = normalize(prevFinal);
    var finalText = parsed.final ? mergeChunks([prev, parsed.final]) : prev;
    return {
      final: finalText,
      interim: parsed.interim,
      text: composeTranscript(finalText, parsed.interim),
      gotFinal: finalText.length > 0
    };
  }

  // 녹음 시작 시점의 기존 입력값(baseText) 앞에 받아쓴 문장을 붙인다
  function composeWithBase(baseText, spoken) {
    var base = normalize(baseText);
    var s = normalize(spoken);
    if (!s) return base;
    return base ? base + ' ' + s : s;
  }

  /* ── 연속 녹음: 중복 방지 병합 (말로 보육일지 검증 규칙) ─────────────── */

  function compactSpeech(s) {
    return normalize(s).replace(/\s+|-/g, '');
  }

  // 들어온 문장이 이미 붙어 있는 글의 끝부분과 같은 말(또는 같은 말의 반복)이면 중복으로 본다.
  function isRepeatOfTail(existing, incoming) {
    var ec = compactSpeech(existing);
    var ic = compactSpeech(incoming);
    if (!ic) return true;
    if (!ec) return false;
    if (ec.length >= ic.length && ec.slice(ec.length - ic.length) === ic) return true;
    var L = ic.length;
    for (var len = 1; len * 2 <= L; len++) {
      if (L % len !== 0) continue;
      var unit = ic.slice(0, len);
      var allSame = true;
      for (var i = len; i < L; i += len) {
        if (ic.slice(i, i + len) !== unit) { allSame = false; break; }
      }
      if (allSame && ec.length >= len && ec.slice(ec.length - len) === unit) return true;
    }
    return false;
  }

  // 앞에 붙은 글의 끝부분과 들어온 글의 앞부분이 2글자 이상 겹치면 겹친 만큼은 한 번만 남긴다.
  function suffixPrefixOverlap(existing, incoming) {
    var ec = compactSpeech(existing);
    var ic = compactSpeech(incoming);
    var max = Math.min(ec.length, ic.length);
    for (var k = max; k >= 2; k--) {
      if (ec.slice(ec.length - k) === ic.slice(0, k)) return k;
    }
    return 0;
  }

  /**
   * 기존 글 끝에 새로 들어온 말을 중복 없이 이어 붙인다.
   * - 이미 끝에 있는 말이 다시 오면 그대로 둔다
   * - 앞 글 끝과 새 글 앞이 2글자 이상 겹치면 겹친 부분을 빼고 이어 붙인다
   */
  function appendUniqueTranscript(existing, incoming) {
    var base = String(existing == null ? '' : existing);
    var t = normalize(incoming);
    if (!t) return base;
    if (!base.trim()) return t;
    if (isRepeatOfTail(base, t)) return base;
    var k = suffixPrefixOverlap(base, t);
    if (k > 0) {
      var seen = 0, i = 0;
      while (i < t.length && seen < k) {
        if (t.charAt(i) !== ' ') seen += 1;
        i += 1;
      }
      while (i < t.length && t.charAt(i) === ' ') i += 1;
      var rest = t.slice(i);
      if (!rest) return base;
      return base.replace(/\s+$/, '') + ' ' + rest;
    }
    return base.replace(/\s+$/, '') + ' ' + t;
  }

  // 조각 배열을 순서대로 중복 없이 합친다
  function collapseSegments(segments) {
    var out = '';
    var list = segments || [];
    for (var i = 0; i < list.length; i++) out = appendUniqueTranscript(out, list[i]);
    return out;
  }

  // 기존 글에 새 조각을 중복 없이 잇는다 (appendUniqueTranscript 의 별칭)
  function joinSegments(existing, incoming) {
    return appendUniqueTranscript(existing, incoming);
  }

  /* ── 연속 녹음 상태 ────────────────────────────────────────────────── */

  // 이 오류들만 녹음을 끝내고 안내한다. 나머지(no-speech·aborted 등)는 자동 재연결로 이어 간다.
  var FATAL_ERRORS = {
    'not-allowed': '마이크 권한이 꺼져 있어요. 주소창 옆의 마이크 권한을 허용해 주세요.',
    'service-not-allowed': '마이크 권한이 꺼져 있어요. 브라우저 설정에서 마이크를 허용해 주세요.',
    'network': '음성 인식에 인터넷 연결이 필요해요. 연결을 확인한 뒤 마이크를 다시 눌러 주세요.',
    'audio-capture': '마이크를 찾을 수 없어요. 다른 앱이 쓰고 있지 않은지 확인해 주세요.',
    'language-not-supported': '이 기기는 한국어 받아쓰기를 지원하지 않아요.'
  };

  function isFatalError(err) {
    return !!(err && FATAL_ERRORS[err]);
  }

  // 지금 계속 들어야 하는 상태인가 (사용자가 멈추지 않았고, 치명 오류도 아님)
  function shouldKeepListening(s, err) {
    if (!s) return false;
    if (s.userStopped || s.finalized) return false;
    if (err && FATAL_ERRORS[err]) return false;
    return true;
  }

  // 지금까지의 초안: 확정 문장 + 재연결 사이에 남은 중간 문장 + 지금 들어오는 중간 문장
  function composeDraft(s) {
    var t = s && s.text ? s.text : '';
    if (s && s.pendingInterim) t = appendUniqueTranscript(t, s.pendingInterim);
    if (s && s.interim) t = appendUniqueTranscript(t, s.interim);
    return normalize(t);
  }

  /**
   * 끊기지 않는 연속 녹음 세션을 만든다.
   *
   * opts = {
   *   SR:            SpeechRecognition 생성자 (window.SpeechRecognition || webkitSpeechRecognition)
   *   lang:          'ko-KR' (기본)
   *   baseText:      녹음 시작 시점에 입력칸에 있던 글 (이 앞에 받아쓴 문장을 붙인다)
   *   restartDelay:  자동 재연결 지연(ms, 기본 160)
   *   stopFallback:  중지 후 마지막 final·onend를 기다리는 시간(ms, 기본 1800)
   *   onListening:   function (isListening, session) — 녹음 중 UI on/off
   *   onUpdate:      function (text, session) — 입력칸에 보여 줄 초안(중복 없음)
   *   onTransientError: function (err, session) — no-speech 외 일시 오류 안내용(선택)
   *   onFinish:      function (result, session) — 딱 한 번 호출
   *                  result = { text, baseText, reason: 'user' | 'error', message, error, gotFinal, changed }
   * }
   */
  function createSession(opts) {
    opts = opts || {};
    var SR = opts.SR;
    var lang = opts.lang || 'ko-KR';
    var restartBase = typeof opts.restartDelay === 'number' ? opts.restartDelay : RESTART_DELAY;
    var stopFallback = typeof opts.stopFallback === 'number' ? opts.stopFallback : STOP_FALLBACK;
    var base = normalize(opts.baseText || '');

    var s = {
      baseText: base,
      text: base,
      pendingInterim: '',
      interim: '',
      userStopped: false,
      restarting: false,
      errorCount: 0,
      startErrors: 0,
      gotFinal: false,
      finalized: false,
      listening: false,
      rec: null,
      timer: null,
      stopTimer: null,
      startedAt: 0
    };

    var api = null;

    function snapshot() {
      return {
        text: composeDraft(s),
        finalText: s.text,
        pendingInterim: s.pendingInterim,
        interim: s.interim,
        userStopped: s.userStopped,
        finalized: s.finalized,
        listening: s.listening,
        errorCount: s.errorCount,
        gotFinal: s.gotFinal,
        startedAt: s.startedAt
      };
    }

    function clearTimer() {
      if (s.timer) { clearTimeout(s.timer); s.timer = null; }
    }
    function clearStopTimer() {
      if (s.stopTimer) { clearTimeout(s.stopTimer); s.stopTimer = null; }
    }
    function setListening(on) {
      on = !!on;
      if (s.listening === on) return;
      s.listening = on;
      if (opts.onListening) opts.onListening(on, api);
    }
    function emitUpdate() {
      if (opts.onUpdate) opts.onUpdate(composeDraft(s), api);
    }

    function scheduleRestart() {
      clearTimer();
      // 일시 오류(network 등)가 겹치면 조금씩 늦춰 너무 빠른 재시도가 반복되지 않게 한다
      var delay = restartBase + Math.min(4, s.errorCount) * 60;
      s.restarting = true;
      s.timer = setTimeout(function () {
        s.timer = null;
        if (s.finalized || s.userStopped) return;
        s.restarting = false;
        spawn();
      }, delay);
    }

    function spawn() {
      if (s.finalized || s.userStopped || !SR) return;
      var rec;
      try {
        rec = new SR();
      } catch (e) {
        finalize('error', '마이크를 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 'start-failed');
        return;
      }
      rec.lang = lang;
      // 안드로이드 크롬은 continuous=true에서 결과가 쌓이거나 멈추는 버그가 있어 false로 두고,
      // 무음으로 onend가 오면 아래 handleEnd가 스스로 다시 연결한다.
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      s.rec = rec;

      rec.onstart = function () {
        if (s.finalized || s.rec !== rec) return;
        s.restarting = false;
        s.startErrors = 0;
        setListening(true);
      };
      rec.onresult = function (ev) {
        if (s.finalized || s.rec !== rec) return;
        handleResult(ev);
      };
      rec.onerror = function (ev) {
        if (s.finalized || s.rec !== rec) return;
        handleError(ev);
      };
      rec.onend = function () {
        if (s.finalized || s.rec !== rec) return;
        s.rec = null;
        handleEnd();
      };

      try {
        rec.start();
        s.restarting = false;
      } catch (e) {
        s.restarting = false;
        s.startErrors += 1;
        if (s.startErrors >= 3) {
          finalize('error', '마이크를 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 'start-failed');
          return;
        }
        scheduleRestart();
      }
    }

    function commitFinal(t) {
      // 재연결 직전에 남아 있던 중간 문장이 이번 최종 문장과 이어지면 중복을 정리한다
      if (s.pendingInterim) {
        var pi = compactSpeech(s.pendingInterim);
        var tc = compactSpeech(t);
        if (pi && (tc.indexOf(pi) === 0 || pi.indexOf(tc) === 0)) {
          s.pendingInterim = '';
        } else if (pi) {
          s.text = appendUniqueTranscript(s.text, s.pendingInterim);
          s.pendingInterim = '';
        }
      }
      s.text = appendUniqueTranscript(s.text, t);
      s.interim = '';
      s.errorCount = 0;
      s.gotFinal = true;
    }

    function handleResult(ev) {
      var results = (ev && ev.results) ? ev.results : [];
      var start = (ev && typeof ev.resultIndex === 'number') ? ev.resultIndex : 0;
      if (start < 0) start = 0;
      var interim = '';
      for (var i = start; i < results.length; i++) {
        var r = results[i];
        if (!r) continue;
        var alt = r[0] || {};
        var t = normalize(alt.transcript != null ? alt.transcript : r.transcript);
        if (!t) continue;
        if (r.isFinal) commitFinal(t);
        else interim = t;
      }
      s.interim = interim;
      emitUpdate();
    }

    function handleError(ev) {
      var err = (ev && ev.error) ? String(ev.error) : '';
      if (err === 'aborted') return; // 사용자가 멈췄거나 브라우저가 정리 — 뒤따르는 onend가 마무리한다
      if (FATAL_ERRORS[err]) { finalize('error', FATAL_ERRORS[err], err); return; }
      if (err === 'no-speech') return; // 일시 오류 — 끄지 않고 onend에서 자동 재연결한다
      s.errorCount += 1; // 그 밖의 일시 오류도 끄지 않고 조금 늦춰 다시 듣는다
      if (opts.onTransientError) opts.onTransientError(err, api);
    }

    function handleEnd() {
      if (s.finalized) return;
      if (s.userStopped) { finalize('user'); return; }
      if (s.restarting) return;
      // 재연결 사이에 사라지지 않도록 진행 중이던 중간 문장을 보관해 둔다
      // (앞선 재연결에서 남은 pendingInterim 이 있으면 중복 없이 이어 붙인다)
      if (s.interim) {
        s.pendingInterim = s.pendingInterim
          ? appendUniqueTranscript(s.pendingInterim, s.interim)
          : s.interim;
        s.interim = '';
      }
      scheduleRestart();
    }

    function finalize(reason, message, errCode) {
      if (s.finalized) return;
      s.finalized = true;
      clearTimer();
      clearStopTimer();
      var text = composeDraft(s).replace(/^\s+|\s+$/g, '');
      s.text = text;
      s.pendingInterim = '';
      s.interim = '';
      var rec = s.rec;
      s.rec = null;
      if (rec) {
        try { if (rec.abort) rec.abort(); else if (rec.stop) rec.stop(); } catch (e) {}
      }
      setListening(false);
      if (opts.onFinish) {
        var cleanBase = s.baseText.replace(/^\s+|\s+$/g, '');
        opts.onFinish({
          text: text,
          baseText: s.baseText,
          reason: reason || 'user',
          message: message || '',
          error: errCode || '',
          gotFinal: s.gotFinal,
          changed: text !== cleanBase
        }, api);
      }
    }

    function start() {
      if (s.finalized) return false;
      if (!SR) {
        finalize('error', '이 브라우저에서는 음성 입력을 지원하지 않아요.', 'unsupported');
        return false;
      }
      s.startedAt = Date.now();
      setListening(true);
      spawn();
      return true;
    }

    // 사용자가 중지 버튼을 눌렀을 때 — 그때까지의 문장을 합쳐 한 번 반영하고 끝낸다
    function stop() {
      if (s.finalized) return;
      s.userStopped = true;
      clearTimer();
      var rec = s.rec;
      if (!rec) { finalize('user'); return; }
      clearStopTimer();
      s.stopTimer = setTimeout(function () {
        s.stopTimer = null;
        if (!s.finalized) finalize('user');
      }, stopFallback);
      try {
        if (rec.stop) rec.stop();
        else finalize('user');
      } catch (e) {
        finalize('user');
      }
    }

    // 반영·저장 없이 조용히 버린다 (예시 불러오기, 초기화, 다른 입력 모드로 전환 등)
    function cancel() {
      if (s.finalized) return;
      s.userStopped = true;
      s.finalized = true;
      clearTimer();
      clearStopTimer();
      var rec = s.rec;
      s.rec = null;
      if (rec) {
        try { if (rec.abort) rec.abort(); else if (rec.stop) rec.stop(); } catch (e) {}
      }
      setListening(false);
    }

    api = {
      start: start,
      stop: stop,
      cancel: cancel,
      isActive: function () { return !s.finalized && !s.userStopped; },
      isFinalized: function () { return s.finalized; },
      isListening: function () { return s.listening; },
      isUserStopped: function () { return s.userStopped; },
      getText: function () { return composeDraft(s); },
      getFinal: function () { return s.text; },
      getInterim: function () { return s.interim; },
      getPendingInterim: function () { return s.pendingInterim; },
      getErrorCount: function () { return s.errorCount; },
      getStartedAt: function () { return s.startedAt; },
      snapshot: snapshot
    };
    return api;
  }

  var api = {
    VERSION: VERSION,
    RESTART_DELAY: RESTART_DELAY,
    STOP_FALLBACK: STOP_FALLBACK,
    FATAL_ERRORS: FATAL_ERRORS,
    normalize: normalize,
    overlapLength: overlapLength,
    mergeChunks: mergeChunks,
    parseEvent: parseEvent,
    composeTranscript: composeTranscript,
    mergeSession: mergeSession,
    composeWithBase: composeWithBase,
    compactSpeech: compactSpeech,
    isRepeatOfTail: isRepeatOfTail,
    suffixPrefixOverlap: suffixPrefixOverlap,
    appendUniqueTranscript: appendUniqueTranscript,
    collapseSegments: collapseSegments,
    joinSegments: joinSegments,
    isFatalError: isFatalError,
    shouldKeepListening: shouldKeepListening,
    composeDraft: composeDraft,
    createSession: createSession
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.GenogramSpeech = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
