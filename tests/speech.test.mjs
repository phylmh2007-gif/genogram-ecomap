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

async function test(name, fn) {
  try {
    await fn();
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
await test('01 mergeChunks: 누적 청크와 동일 청크 반복을 하나의 문장으로 합친다', () => {
  const chunks = ['부모', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼 외조모와', '부모 이혼 외조모와 생활'];
  assert.equal(S.mergeChunks(chunks), '부모 이혼 외조모와 생활');
  assert.equal(countOccurrences(S.mergeChunks(chunks), '부모'), 1);
});

/* 2. 스크린샷에 찍힌 실제 중복 문자열 재현 */
await test('02 스크린샷 재현: "부모부모 이혼부모 이혼…" 결과가 "부모 이혼 외조모와 생활" 1회가 된다', () => {
  const repeated = ['부모', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼', '부모 이혼 외조모와', '부모 이혼 외조모와 생활'];
  // 예전 코드(finals += transcript)로는 아래처럼 붙어나갔다
  assert.equal(repeated.join(''), '부모부모 이혼부모 이혼부모 이혼부모 이혼부모 이혼부모 이혼 외조모와부모 이혼 외조모와 생활');
  const merged = S.parseEvent(ev(repeated.map((t) => ({ t, final: true }))));
  assert.equal(merged.text, '부모 이혼 외조모와 생활');
  assert.equal(merged.final, '부모 이혼 외조모와 생활');
  assert.equal(merged.gotFinal, true);
});

/* 3. 연속 onresult(isFinal) 이벤트 — 이벤트마다 누적 결과가 다시 온다 */
await test('03 연속 isFinal 이벤트: 매 이벤트 누적 결과 → 최종 입력값 1회 정확', () => {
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
await test('04 interim 혼합: 중간 결과가 최종 문장을 포함해도 중복이 생기지 않는다', () => {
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

await test('05 interim 누적 청크: "부모" + "부모 이혼" 중간 결과만 와도 한 문장', () => {
  const merged = S.parseEvent(ev([{ t: '부모', final: false }, { t: '부모 이혼', final: false }]));
  assert.equal(merged.text, '부모 이혼');
  assert.equal(merged.gotFinal, false);
});

/* 6. 정상 브라우저처럼 새 구간만 오는 경우 (겹치지 않는 두 문장) */
await test('06 정상 incremental: 새 구간만 와도 이어 붙인다', () => {
  const events = [
    ev([{ t: '부모 이혼', final: true }]),
    ev([{ t: '외조모와 생활', final: true }])
  ];
  const out = simulate(events);
  assert.equal(out.text, '부모 이혼 외조모와 생활');
});

await test('07 겹치는 새 구간: "부모 이혼" 다음 "이혼 외조모와 생활" → 중복 없이 이어 붙임', () => {
  const events = [
    ev([{ t: '부모 이혼', final: true }]),
    ev([{ t: '이혼 외조모와 생활', final: true }])
  ];
  assert.equal(simulate(events).text, '부모 이혼 외조모와 생활');
});

/* 8. 같은 이벤트가 여러 번 반복 발화돼도 결과가 변하지 않는다 */
await test('08 같은 누적 이벤트가 여러 번 와도 입력값이 그대로다', () => {
  const same = ev([{ t: '부모', final: true }, { t: '부모 이혼', final: true }, { t: '부모 이혼 외조모와 생활', final: true }]);
  const out = simulate([same, same, same, same]);
  assert.equal(out.text, '부모 이혼 외조모와 생활');
  assert.equal(out.finalText, '부모 이혼 외조모와 생활');
});

/* 9. 기존 입력값(baseText) 고정 + 받아쓰기 앞에 한 번만 붙음 */
await test('09 녹음 시작 시점 baseText 보존: 기존 메모 앞에 받아쓴 문장이 한 번 붙는다', () => {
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
await test('10 빈 transcript·빈 이벤트는 무시하고 이전 문장을 유지한다', () => {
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


/* ────────────────────────────────────────────────────────────────
 * v1.2.1 — 끊기지 않는 연속 녹음(자동 재연결 · 중복 방지) 테스트
 * ──────────────────────────────────────────────────────────────── */
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// SpeechRecognition 모사: start/stop/abort 때 실제 브라우저처럼 onstart/onend 를 부른다
function makeMockSR() {
  const created = [];
  function MockSR() {
    this.lang = '';
    this.continuous = null;
    this.interimResults = false;
    this.maxAlternatives = 1;
    this.started = 0;
    this.stopCalls = 0;
    this.abortCalls = 0;
    this.onstart = null; this.onresult = null; this.onerror = null; this.onend = null;
    created.push(this);
  }
  MockSR.prototype.start = function () { this.started += 1; if (this.onstart) this.onstart(); };
  MockSR.prototype.stop = function () { this.stopCalls += 1; if (this.onend) this.onend(); };
  MockSR.prototype.abort = function () {
    this.abortCalls += 1;
    if (this.onerror) this.onerror({ error: 'aborted' });
    if (this.onend) this.onend();
  };
  return { MockSR, created };
}

function emitResult(rec, items, resultIndex = 0) {
  const results = items.map((it) => {
    const r = [{ transcript: it.t, confidence: 0.95 }];
    r.isFinal = !!it.final;
    return r;
  });
  rec.onresult({ results, resultIndex });
}

test('11 appendUniqueTranscript: 겹치는 문장은 한 번만, 새 문장은 이어 붙인다', () => {
  assert.equal(S.appendUniqueTranscript('부모 이혼', '이혼 외조모와 생활'), '부모 이혼 외조모와 생활');
  assert.equal(S.appendUniqueTranscript('부모 이혼', '부모 이혼'), '부모 이혼');
  assert.equal(S.appendUniqueTranscript('부모 이혼', '외조모와 생활'), '부모 이혼 외조모와 생활');
  assert.equal(S.appendUniqueTranscript('', '부모 이혼'), '부모 이혼');
  assert.equal(S.appendUniqueTranscript('부모 이혼', '   '), '부모 이혼');
  assert.equal(S.joinSegments('학교 상담실', '상담실 도움'), '학교 상담실 도움');
});

test('12 isRepeatOfTail: 끝에 이미 붙은 같은 말·같은 말의 반복은 중복으로 본다', () => {
  assert.equal(S.isRepeatOfTail('부모 이혼', '이혼'), true);
  assert.equal(S.isRepeatOfTail('부모 이혼', '이혼 이혼'), true);
  assert.equal(S.isRepeatOfTail('부모 이혼', '별거'), false);
  assert.equal(S.isRepeatOfTail('', '이혼'), false);
});

test('13 collapseSegments: 누적·반복 조각 배열을 중복 없이 한 문장으로', () => {
  const out = S.collapseSegments(['부모', '부모 이혼', '부모 이혼', '부모 이혼 외조모와', '부모 이혼 외조모와 생활']);
  assert.equal(out, '부모 이혼 외조모와 생활');
  assert.equal(countOccurrences(out, '부모'), 1);
  assert.equal(countOccurrences(out, '외조모와'), 1);
});

test('14 shouldKeepListening: 사용자가 멈추지 않았고 치명 오류가 아니면 계속 듣는다', () => {
  const active = { userStopped: false, finalized: false };
  assert.equal(S.shouldKeepListening(active), true);
  assert.equal(S.shouldKeepListening(active, 'no-speech'), true);
  assert.equal(S.shouldKeepListening(active, 'network'), false);
  assert.equal(S.shouldKeepListening(active, 'not-allowed'), false);
  assert.equal(S.shouldKeepListening(active, 'service-not-allowed'), false);
  assert.equal(S.shouldKeepListening(active, 'audio-capture'), false);
  assert.equal(S.shouldKeepListening(active, 'language-not-supported'), false);
  assert.equal(S.shouldKeepListening({ userStopped: true, finalized: false }, 'no-speech'), false);
  assert.equal(S.shouldKeepListening({ userStopped: false, finalized: true }, 'no-speech'), false);
  assert.equal(S.shouldKeepListening(null), false);
  assert.equal(S.isFatalError('not-allowed'), true);
  assert.equal(S.isFatalError('audio-capture'), true);
  assert.equal(S.isFatalError('network'), true);
  assert.equal(S.isFatalError('no-speech'), false);
  assert.equal(S.isFatalError('aborted'), false);
});

test('15 composeDraft: 확정 + 재연결 사이 중간 + 지금 중간 문장을 중복 없이 합친다', () => {
  assert.equal(S.composeDraft({ text: '부모 이혼', pendingInterim: '외조모와', interim: '외조모와 생활' }), '부모 이혼 외조모와 생활');
  assert.equal(S.composeDraft({ text: '부모 이혼', pendingInterim: '', interim: '외조모와' }), '부모 이혼 외조모와');
  assert.equal(S.composeDraft({ text: '부모 이혼', pendingInterim: '', interim: '' }), '부모 이혼');
});

await test('16 createSession: 1회 시작 → 무음 onend 여러 번 자동 재연결 → 중복 없이 이어 붙기 → 다시 탭 중지', async () => {
  const { MockSR, created } = makeMockSR();
  const updates = [], finish = [], listening = [];
  const session = S.createSession({
    SR: MockSR, lang: 'ko-KR', baseText: '', restartDelay: 5, stopFallback: 30,
    onUpdate: (t) => updates.push(t),
    onListening: (on) => listening.push(on),
    onFinish: (res) => finish.push(res)
  });
  assert.equal(session.start(), true);
  assert.equal(created.length, 1);
  assert.equal(created[0].lang, 'ko-KR');
  assert.equal(created[0].continuous, false);
  assert.equal(created[0].interimResults, true);
  assert.equal(session.isListening(), true);
  assert.equal(session.isUserStopped(), false);

  // 진행 중(interim) 문장
  emitResult(created[0], [{ t: '부모 이혼', final: false }]);
  assert.equal(updates[updates.length - 1], '부모 이혼');

  // 무음으로 onend → 사용자가 멈추지 않았으니 저절로 재연결
  created[0].onend();
  assert.equal(finish.length, 0);
  assert.equal(session.isListening(), true);
  assert.equal(session.isUserStopped(), false);
  await sleep(25);
  assert.equal(created.length, 2);

  // 2번째 인식기: 재연결 직전 interim('부모 이혼')에 이어서 새 문장
  emitResult(created[1], [{ t: '외조모와', final: false }]);
  assert.equal(session.getText(), '부모 이혼 외조모와');
  created[1].onend(); // 또 무음 종료 → 3번째 연결
  await sleep(25);
  assert.equal(created.length, 3);

  // 3번째 인식기: 안드로이드 크롬처럼 누적 결과가 반복해서 와도 중복 없이
  emitResult(created[2], [
    { t: '외조모와', final: true },
    { t: '외조모와', final: true },
    { t: '외조모와 생활', final: true }
  ]);
  assert.equal(session.getText(), '부모 이혼 외조모와 생활');
  assert.equal(countOccurrences(session.getText(), '외조모와'), 1);
  assert.equal(session.getFinal(), '부모 이혼 외조모와 생활');

  // 무음 종료 3번 더 → 계속 저절로 재연결 (끊기지 않음)
  const before = created.length;
  for (let i = 0; i < 3; i++) {
    created[created.length - 1].onend();
    await sleep(25);
  }
  assert.equal(created.length, before + 3);
  assert.equal(session.isListening(), true);
  assert.equal(finish.length, 0);
  assert.equal(session.getText(), '부모 이혼 외조모와 생활');

  // 사용자가 다시 탭 → 중지·저장
  session.stop();
  assert.equal(finish.length, 1);
  assert.equal(finish[0].reason, 'user');
  assert.equal(finish[0].text, '부모 이혼 외조모와 생활');
  assert.equal(finish[0].changed, true);
  assert.equal(finish[0].gotFinal, true);
  assert.equal(session.isListening(), false);
  assert.equal(session.isUserStopped(), true);
  const n = created.length;
  await sleep(40);
  assert.equal(created.length, n); // 중지 뒤에는 다시 연결하지 않는다
  assert.equal(listening[0], true);
  assert.equal(listening[listening.length - 1], false);
});

await test('17 createSession: no-speech 일시 오류에는 녹음을 끄지 않고 계속 이어 듣는다', async () => {
  const { MockSR, created } = makeMockSR();
  const finish = [];
  const session = S.createSession({
    SR: MockSR, baseText: '', restartDelay: 5, stopFallback: 30,
    onFinish: (res) => finish.push(res)
  });
  session.start();
  for (let i = 0; i < 4; i++) {
    const rec = created[created.length - 1];
    rec.onerror({ error: 'no-speech' });
    rec.onend();
    await sleep(25);
  }
  assert.equal(created.length, 5);
  assert.equal(finish.length, 0);
  assert.equal(session.isListening(), true);
  assert.equal(session.errorCount, undefined);
  assert.equal(session.getErrorCount(), 0);
  // 계속 듣는 중에 말하면 그대로 받아쓴다
  emitResult(created[created.length - 1], [{ t: '조모와 생활', final: true }]);
  assert.equal(session.getText(), '조모와 생활');
  session.stop();
  assert.equal(finish.length, 1);
  assert.equal(finish[0].text, '조모와 생활');
});

await test('18 createSession: not-allowed(권한 거부)는 깔끔하게 종료하고 안내 문구를 남긴다', async () => {
  const { MockSR, created } = makeMockSR();
  const finish = [], listening = [];
  const session = S.createSession({
    SR: MockSR, baseText: '', restartDelay: 5, stopFallback: 30,
    onListening: (on) => listening.push(on),
    onFinish: (res) => finish.push(res)
  });
  session.start();
  emitResult(created[0], [{ t: '부모 이혼', final: true }]);
  created[0].onerror({ error: 'not-allowed' });
  created[0].onend(); // 브라우저는 error 뒤 onend를 보낸다
  assert.equal(finish.length, 1);
  assert.equal(finish[0].reason, 'error');
  assert.equal(finish[0].error, 'not-allowed');
  assert.ok(finish[0].message.includes('권한'), '권한 안내가 있어야 한다: ' + finish[0].message);
  assert.equal(finish[0].text, '부모 이혼'); // 그때까지 들은 말은 보존
  assert.equal(session.isListening(), false);
  await sleep(40);
  assert.equal(created.length, 1); // 치명 오류 뒤에는 재연결하지 않는다
  assert.equal(listening[listening.length - 1], false);
});

await test('19 createSession: audio-capture·language-not-supported 도 종료, aborted 는 무시', async () => {
  for (const code of ['audio-capture', 'language-not-supported']) {
    const { MockSR, created } = makeMockSR();
    const finish = [];
    const session = S.createSession({ SR: MockSR, baseText: '', restartDelay: 5, stopFallback: 30, onFinish: (r) => finish.push(r) });
    session.start();
    created[0].onerror({ error: code });
    assert.equal(finish.length, 1);
    assert.equal(finish[0].error, code);
    assert.equal(finish[0].reason, 'error');
    assert.ok(finish[0].message.length > 0);
    assert.equal(session.isListening(), false);
    await sleep(20);
    assert.equal(created.length, 1);
  }
  // aborted 는 사용자 중지·브라우저 정리 때 오는 정상 흐름 — 종료하지 않는다
  const m = makeMockSR();
  const finish2 = [];
  const s2 = S.createSession({ SR: m.MockSR, baseText: '', restartDelay: 5, stopFallback: 30, onFinish: (r) => finish2.push(r) });
  s2.start();
  m.created[0].onerror({ error: 'aborted' });
  m.created[0].onend(); // 사용자 중지가 아니므로 자동 재연결
  await sleep(25);
  assert.equal(finish2.length, 0);
  assert.equal(m.created.length, 2);
  assert.equal(s2.isListening(), true);
  s2.stop();
  assert.equal(finish2.length, 1);
});

await test('20 createSession: 녹음 시작 시점의 기존 입력(baseText) 앞에 받아쓴 문장이 한 번 붙는다', async () => {
  const { MockSR, created } = makeMockSR();
  const finish = [], updates = [];
  const session = S.createSession({
    SR: MockSR, baseText: '메모: 2026년 상담', restartDelay: 5, stopFallback: 30,
    onUpdate: (t) => updates.push(t),
    onFinish: (res) => finish.push(res)
  });
  session.start();
  emitResult(created[0], [{ t: '부모 이혼', final: true }]);
  assert.equal(session.getText(), '메모: 2026년 상담 부모 이혼');
  created[0].onend();
  await sleep(25);
  emitResult(created[1], [{ t: '부모 이혼', final: true }, { t: '부모 이혼 외조모와 생활', final: true }]);
  assert.equal(session.getText(), '메모: 2026년 상담 부모 이혼 외조모와 생활');
  assert.equal(updates[updates.length - 1], '메모: 2026년 상담 부모 이혼 외조모와 생활');
  session.stop();
  assert.equal(finish[0].text, '메모: 2026년 상담 부모 이혼 외조모와 생활');
  assert.equal(finish[0].baseText, '메모: 2026년 상담');
  assert.equal(finish[0].changed, true);
});

await test('21 createSession: 중지 시점의 진행 중(interim) 문장까지 반영하고, 들은 말이 없으면 changed=false', async () => {
  const { MockSR, created } = makeMockSR();
  const finish = [];
  const session = S.createSession({ SR: MockSR, baseText: '', restartDelay: 5, stopFallback: 30, onFinish: (r) => finish.push(r) });
  session.start();
  emitResult(created[0], [{ t: '조모와', final: false }]); // 아직 최종이 아닌 중간 문장만
  assert.equal(session.getText(), '조모와');
  session.stop(); // 탭 중지
  assert.equal(finish.length, 1);
  assert.equal(finish[0].reason, 'user');
  assert.equal(finish[0].text, '조모와');
  assert.equal(finish[0].gotFinal, false);
  assert.equal(finish[0].changed, true);

  const m2 = makeMockSR();
  const finish2 = [];
  const s2 = S.createSession({ SR: m2.MockSR, baseText: '', restartDelay: 5, stopFallback: 30, onFinish: (r) => finish2.push(r) });
  s2.start();
  s2.stop();
  assert.equal(finish2.length, 1);
  assert.equal(finish2[0].text, '');
  assert.equal(finish2[0].changed, false);
});

await test('22 createSession: 재연결 뒤 onend 가 안 와도(stopFallback) 중지하면 그때까지 문장으로 마무리', async () => {
  const { MockSR, created } = makeMockSR();
  const finish = [];
  const session = S.createSession({ SR: MockSR, baseText: '', restartDelay: 5, stopFallback: 15, onFinish: (r) => finish.push(r) });
  session.start();
  emitResult(created[0], [{ t: '부모 이혼', final: false }]);
  created[0].onend(); // 재연결 대기 중(rec 없음)
  session.stop(); // rec 가 없을 때 중지 → 즉시 마무리
  assert.equal(finish.length, 1);
  assert.equal(finish[0].text, '부모 이혼');
  await sleep(30);
  assert.equal(created.length, 1); // 중지 뒤 새 인식기 없음

  // rec 가 살아 있는데 stop() 뒤 onend 가 오지 않는 경우 → stopFallback 뒤 마무리
  const m2 = makeMockSR();
  const finish2 = [];
  const s2 = S.createSession({ SR: m2.MockSR, baseText: '', restartDelay: 5, stopFallback: 15, onFinish: (r) => finish2.push(r) });
  s2.start();
  m2.created[0].stop = function () { /* onend 를 보내지 않는 브라우저 모사 */ };
  emitResult(m2.created[0], [{ t: '외조모와 생활', final: true }]);
  s2.stop();
  assert.equal(finish2.length, 0);
  await sleep(40);
  assert.equal(finish2.length, 1);
  assert.equal(finish2[0].reason, 'user');
  assert.equal(finish2[0].text, '외조모와 생활');
});

await test('23 createSession: cancel 은 반영·콜백 없이 조용히 버리고, resultIndex 중간부터 와도 중복이 없다', async () => {
  const { MockSR, created } = makeMockSR();
  const finish = [], listening = [];
  const session = S.createSession({
    SR: MockSR, baseText: '', restartDelay: 5, stopFallback: 30,
    onListening: (on) => listening.push(on),
    onFinish: (r) => finish.push(r)
  });
  session.start();
  emitResult(created[0], [{ t: '부모 이혼', final: true }]);
  session.cancel();
  assert.equal(finish.length, 0);
  assert.equal(session.isListening(), false);
  assert.equal(listening[listening.length - 1], false);
  await sleep(30);
  assert.equal(created.length, 1);

  // resultIndex 기반 incremental 결과
  const m2 = makeMockSR();
  const s2 = S.createSession({ SR: m2.MockSR, baseText: '', restartDelay: 5, stopFallback: 30, onFinish: (r) => finish.push(r) });
  s2.start();
  emitResult(m2.created[0], [{ t: '부모 이혼', final: true }], 0);
  emitResult(m2.created[0], [{ t: '부모 이혼', final: true }, { t: '외조모와', final: false }], 1);
  assert.equal(s2.getText(), '부모 이혼 외조모와');
  emitResult(m2.created[0], [{ t: '부모 이혼', final: true }, { t: '외조모와 생활', final: true }], 1);
  assert.equal(s2.getText(), '부모 이혼 외조모와 생활');
  s2.stop();
  assert.equal(finish.length, 1);
  assert.equal(finish[0].text, '부모 이혼 외조모와 생활');
});

console.log('\n한눈에 가족도 — speech.js 테스트');
console.log(results.join('\n'));
console.log('\n결과: ' + passed + '개 통과 / ' + failed + '개 실패 (전체 ' + (passed + failed) + '개)\n');
if (failed > 0) process.exit(1);
