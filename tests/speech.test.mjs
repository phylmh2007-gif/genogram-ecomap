// 말로 그리는 가계도 · 생태도 — 음성 입력 병합 헬퍼(speech.js) 테스트 (Node ESM)
// 실행: node tests/speech.test.mjs
// 안드로이드 크롬 Web Speech API가 onresult에서 누적·중복 결과를 보내는 상황을 시뮬레이션한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const S = require(path.join(__dirname, '..', 'speech.js'));

let passed = 0;
let failed = 0;
const results = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    results.push('  ✓ ' + name);
  } catch (err) {
    failed++;
    results.push('  ✗ ' + name + '\n      → ' + (err && err.message ? err.message.split('\n')[0] : err));
  }
}

// SpeechRecognitionEvent 모사: results[i][0].transcript, results[i].isFinal
function ev(items) {
  const arr = items.map((it) => {
    const r = [{ transcript: it.t, confidence: 0.9 }];
    r.isFinal = !!it.final;
    return r;
  });
  return { results: arr, resultIndex: 0 };
}

// 앱의 onresult와 같은 방식으로 이벤트 여러 개를 세션에 먹인다
function simulate(events, baseText) {
  let finalText = '';
  let text = baseText || '';
  for (const e of events) {
    const merged = S.mergeSession(finalText, e);
    finalText = merged.final;
    if (merged.text) text = S.composeWithBase(baseText || '', merged.text);
  }
  return { finalText, text };
}

function countOccurrences(hay, needle) {
  let n = 0, i = 0;
  while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; }
  return n;
}

/* 1. mergeChunks — 안드로이드 크롬의 누적·중복 청크를 하나로 */
test('01 mergeChunks: 누적 청크와 동일 청크 반복을 하나의 문장으로 합친다', () => {
  const chunks = ['부모', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼 외조모와', '부모 이혼 외조모와 생활'];
  assert.equal(S.mergeChunks(chunks), '부모 이혼 외조모와 생활');
  assert.equal(countOccurrences(S.mergeChunks(chunks), '부모'), 1);
});

/* 2. 스크린샷에 찍힌 실제 중복 문자열 재현 */
test('02 스크린샷 재현: "부모부모 이혼부모 이혼…" 결과가 "부모 이혼 외조모와 생활" 1회가 된다', () => {
  const repeated = ['부모', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼 외조모와', '부모 이혼 외조모와 생활'];
  // 예전 코드(finals += transcript)로는 아래처럼 붙어나갔다
  assert.equal(repeated.join(''), '부모부모 이혼부모 이혼부모 이혼부모 이혼부모 이혼부모 이혼 외조모와부모 이혼 외조모와 생활');
  const merged = S.parseEvent(ev(repeated.map((t) => ({ t, final: true }))));
  assert.equal(merged.text, '부모 이혼 외조모와 생활');
  assert.equal(merged.final, '부모 이혼 외조모와 생활');
  assert.equal(merged.gotFinal, true);
});

/* 3. 연속 onresult(isFinal) 이벤트 — 이벤트마다 누적 결과가 다시 온다 */
test('03 연속 isFinal 이벤트: 매 이벤트 누적 결과 → 최종 입력값 1회 정확', () => {
  const events = [
    ev([{ t: '부모', final: true }]),
    ev([{ t: '부모', final: true }, { t: '부모 이혼', final: true }]),
    ev([{ t: '부모', final: true }, { t: '부모 이혼', final: true }, { t: '부모 이혼', final: true }, { t: '부모 이혼', final: true }]),
    ev([{ t: '부모', final: true }, { t: '부모 이혼', final: true }, { t: '부모 이혼 외조모와', final: true }]),
    ev([{ t: '부모', final: true }, { t: '부모 이혼', final: true }, { t: '부모 이혼 외조모와', final: true }, { t: '부모 이혼 외조모와 생활', final: true }])
  ];
  const out = simulate(events);
  assert.equal(out.finalText, '부모 이혼 외조모와 생활');
  assert.equal(out.text, '부모 이혼 외조모와 생활');
});

/* 4. interim 혼합 이벤트 */
test('04 interim 혼합: 중간 결과가 최종 문장을 포함해도 중복이 생기지 않는다', () => {
  const events = [
    ev([{ t: '부모 이혼', final: false }]),
    ev([{ t: '부모 이혼', final: true }, { t: '부모 이혼 외조모와', final: false }]),
    ev([{ t: '부모 이혼', final: true }, { t: '부모 이혼 외조모와 생활', final: true }])
  ];
  const out = simulate(events);
  assert.equal(out.finalText, '부모 이혼 외조모와 생활');
  assert.equal(out.text, '부모 이혼 외조모와 생활');
  assert.equal(countOccurrences(out.text, '외조모와'), 1);
});

test('05 interim 누적 청크: "부모" + "부모 이혼" 중간 결과만 와도 한 문장', () => {
  const merged = S.parseEvent(ev([{ t: '부모', final: false }, { t: '부모 이혼', final: false }]));
  assert.equal(merged.text, '부모 이혼');
  assert.equal(merged.gotFinal, false);
});

/* 6. 정상 브라우저처럼 새 구간만 오는 경우 (겹치지 않는 두 문장) */
test('06 정상 incremental: 새 구간만 와도 이어 붙인다', () => {
  const events = [
    ev([{ t: '부모 이혼', final: true }]),
    ev([{ t: '외조모와 생활', final: true }])
  ];
  const out = simulate(events);
  assert.equal(out.text, '부모 이혼 외조모와 생활');
});

test('07 겹치는 새 구간: "부모 이혼" 다음 "이혼 외조모와 생활" → 중복 없이 이어 붙임', () => {
  const events = [
    ev([{ t: '부모 이혼', final: true }]),
    ev([{ t: '이혼 외조모와 생활', final: true }])
  ];
  assert.equal(simulate(events).text, '부모 이혼 외조모와 생활');
});

/* 8. 같은 이벤트가 여러 번 반복 발화돼도 결과가 변하지 않는다 */
test('08 같은 누적 이벤트가 여러 번 와도 입력값이 그대로다', () => {
  const same = ev([{ t: '부모', final: true }, { t: '부모 이혼', final: true }, { t: '부모 이혼 외조모와 생활', final: true }]);
  const out = simulate([same, same, same, same]);
  assert.equal(out.text, '부모 이혼 외조모와 생활');
  assert.equal(out.finalText, '부모 이혼 외조모와 생활');
});

/* 9. 기존 입력값(baseText) 고정 + 받아쓰기 앞에 한 번만 붙음 */
test('09 녹음 시작 시점 baseText 보존: 기존 메모 앞에 받아쓴 문장이 한 번 붙는다', () => {
  const base = '메모: 2026년 상담';
  const events = [
    ev([{ t: '부모 이혼', final: true }]),
    ev([{ t: '부모 이혼', final: true }, { t: '부모 이혼 외조모와 생활', final: true }]),
    ev([{ t: '부모 이혼', final: true }, { t: '부모 이혼 외조모와 생활', final: true }])
  ];
  const out = simulate(events, base);
  assert.equal(out.text, '메모: 2026년 상담 부모 이혼 외조모와 생활');
  assert.equal(S.composeWithBase(base, ''), base);
  assert.equal(S.composeWithBase('', '부모 이혼'), '부모 이혼');
});

/* 10. 빈 문자열·공백·잘못된 이벤트는 무시 */
test('10 빈 transcript·빈 이벤트는 무시하고 이전 문장을 유지한다', () => {
  const merged0 = S.parseEvent(ev([{ t: '   ', final: true }]));
  assert.equal(merged0.text, '');
  assert.equal(merged0.gotFinal, false);
  assert.equal(S.parseEvent(null).text, '');
  const events = [
    ev([{ t: '부모 이혼', final: true }]),
    ev([{ t: '  ', final: true }]),
    ev([])
  ];
  assert.equal(simulate(events).text, '부모 이혼');
});

console.log('\n한눈에 가족도 — speech.js 테스트');
console.log(results.join('\n'));
console.log('\n결과: ' + passed + '개 통과 / ' + failed + '개 실패 (전체 ' + (passed + failed) + '개)\n');
if (failed > 0) process.exit(1);
