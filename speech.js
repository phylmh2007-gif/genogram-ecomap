/*!
 * 한눈에 가족도 — 음성 입력(Web Speech API) 결과 병합 헬퍼 (speech.js)
 * 안드로이드 크롬은 onresult의 event.results에 누적된 전체 문장을 반복해서 담아 보낸다.
 * (예: ["부모", "부모 이혼", "부모 이혼", "부모 이혼 외조모와", "부모 이혼 외조모와 생활"])
 * 여기서는 결과를 매번 0번부터 새로 조립하고, 겹치는 청크를 하나의 문장으로 합친다.
 * 브라우저(전역 GenogramSpeech)와 Node(CommonJS module.exports)에서 모두 동작합니다.
 */
(function (root) {
  'use strict';

  var VERSION = '1.1.0';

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

  var api = {
    VERSION: VERSION,
    normalize: normalize,
    overlapLength: overlapLength,
    mergeChunks: mergeChunks,
    parseEvent: parseEvent,
    composeTranscript: composeTranscript,
    mergeSession: mergeSession,
    composeWithBase: composeWithBase
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.GenogramSpeech = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
