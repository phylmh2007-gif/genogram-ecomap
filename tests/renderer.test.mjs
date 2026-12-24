// 말로 그리는 가계도 · 생태도 — 렌더러(Schematex DSL 변환) 단위 테스트
// 실행: node tests/renderer.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const ROOT = path.join(__dirname, '..');
// Schematex 번들(전역 스키마텍스 엔진) 로드
require(path.join(ROOT, 'vendor', 'schematex.genogram.min.js'));
require(path.join(ROOT, 'vendor', 'schematex.ecomap.min.js'));
const P = require(path.join(ROOT, 'parser.js'));
const R = require(path.join(ROOT, 'renderer.js'));

let passed = 0;
let failed = 0;
const lines = [];
function test(name, fn) {
  try { fn(); passed++; lines.push('  ✓ ' + name); }
  catch (err) { failed++; lines.push('  ✗ ' + name + '\n      → ' + String(err && err.message ? err.message.split('\n')[0] : err)); }
}

test('01 대표 사례 가계도 DSL: 부부 이혼·자녀·정서선·한쪽 부모(phantom)', () => {
  const m = P.parse(P.SAMPLES[0].text, { nowYear: 2026 });
  const built = R.buildGenogramDSL(m);
  const dsl = built.dsl;
  assert.match(dsl, /^genogram\b/);
  assert.match(dsl, /p1 \[male, age:52, label:"부"\]/);
  assert.match(dsl, /p4 \[male, index, age:17, label:"본인 \(중심 인물\)"\]/);
  assert.match(dsl, /p3 \[female, age:76, label:"조모", note:"주양육"\]/);
  assert.match(dsl, /p1 ~x~ p2 "이혼 2019"\n\s+p4\n\s+p5/);
  assert.match(dsl, /p3 -- xu2\n\s+p1/);
  assert.deepEqual(built.phantomIds, ['xu2']);
  assert.match(dsl, /p4 -hostile- p1 "갈등"/);
  assert.match(dsl, /p4 -close- p3 "밀착"/);
});

test('02 대표 사례 생태도 DSL: 가운데 가구 + 자원 3 + 연결 강도', () => {
  const m = P.parse(P.SAMPLES[0].text, { nowYear: 2026 });
  const dsl = R.buildEcomapDSL(m).dsl;
  assert.match(dsl, /^ecomap\b/);
  assert.match(dsl, /center: family \[label:"본인 · 조모 가구"\]/);
  assert.match(dsl, /r1 \[label:"학교 상담실", category: education\]/);
  assert.match(dsl, /r2 \[label:"지역아동센터", category: community\]/);
  assert.match(dsl, /r3 \[label:"아르바이트", category: work\]/);
  assert.match(dsl, /family === r1 \[label:"도움"\]/);
  assert.match(dsl, /family == r2 \[label:"보통"\]/);
  assert.match(dsl, /family ~~~ r3 \[label:"스트레스"\]/);
});

test('03 Schematex 가계도 raw SVG: 인물·관계 데이터 속성 생성', () => {
  const m = P.parse(P.SAMPLES[0].text, { nowYear: 2026 });
  const raw = R.renderGenogramRaw(m);
  assert.ok(raw.svg.length > 5000, 'svg length');
  assert.match(raw.svg, /class="schematex-diagram schematex-genogram"/);
  assert.match(raw.svg, /data-individual-id="p1"/);
  assert.match(raw.svg, /data-individual-id="p4"/);
  assert.match(raw.svg, /data-from="p1" data-to="p2"/);
  assert.match(raw.svg, /class="schematex-genogram-emotional schematex-genogram-emotional-hostile"/);
  assert.match(raw.svg, /본인 \(중심 인물\)/);
  assert.match(raw.svg, /이혼 2019/);
});

test('04 Schematex 생태도 raw SVG: 자원·연결 데이터 속성 생성', () => {
  const m = P.parse(P.SAMPLES[0].text, { nowYear: 2026 });
  const raw = R.renderEcomapRaw(m);
  assert.match(raw.svg, /class="schematex-diagram schematex-ecomap"/);
  assert.match(raw.svg, /data-system-id="r1"/);
  assert.match(raw.svg, /data-system-id="r3"/);
  assert.match(raw.svg, /class="schematex-ecomap-connection schematex-ecomap-connection-strong"/);
  assert.match(raw.svg, /class="schematex-ecomap-connection schematex-ecomap-connection-stressful"/);
  assert.match(raw.svg, /본인 · 조모 가구/);
});

test('05 따옴표·줄바꿈이 든 이름도 DSL을 깨뜨리지 않는다', () => {
  const m = P.parse(P.SAMPLES[0].text, { nowYear: 2026 });
  m.people[0].name = '부 "아빠"\n별명';
  const built = R.buildGenogramDSL(m);
  assert.doesNotMatch(built.dsl, /\n\s+p1 \[.*\n.*"부/);
  const raw = R.renderGenogramRaw(m);
  assert.ok(raw.svg.includes('data-individual-id="p1"'));
});

test('06 내장 샘플 3종 모두 가계도·생태도 SVG가 만들어진다', () => {
  P.SAMPLES.forEach((s) => {
    const m = P.parse(s.text, { nowYear: 2026 });
    const g = R.renderGenogramRaw(m);
    const e = R.renderEcomapRaw(m);
    assert.ok(g.svg.length > 5000, s.id + ' genogram');
    assert.ok(e.svg.length > 3000, s.id + ' ecomap');
    assert.match(g.svg, /data-individual-id=/);
    assert.match(e.svg, /data-system-id=/);
  });
});

test('07 빈 모델은 빈 SVG를 돌려준다 (앱에서 빈 상태 안내)', () => {
  const empty = P.normalizeModel(null);
  assert.equal(R.renderGenogramRaw(empty).svg, '');
  assert.equal(R.renderEcomapRaw(empty).svg, '');
});

test('08 테마 CSS에 2026·2027 팔레트와 Pretendard가 들어 있다', () => {
  assert.match(R.GENOGRAM_THEME_CSS, /#0F6E6E/);
  assert.match(R.GENOGRAM_THEME_CSS, /#D96248/);
  assert.match(R.GENOGRAM_THEME_CSS, /Pretendard/);
  assert.match(R.ECOMAP_THEME_CSS, /#4B56B2/);
  assert.match(R.ECOMAP_THEME_CSS, /schematex-ecomap-connection-strong/);
});

test('09 실기기 문장(이혼 진행 중·부–본인 친밀·지지·월 1회 만남)이 가계도 DSL과 SVG로 그려진다', () => {
  const m = P.parse('이혼 과정으로 엄마와 함께 살고 있으며 아버지와는 한 달에 한 번씩 만나서 관계가 좋음', { nowYear: 2026 });
  const built = R.buildGenogramDSL(m);
  assert.match(built.dsl, /p2 -\/- p1 "이혼 진행 중"\n\s+p3/);
  assert.match(built.dsl, /p3 -close- p2 "관계 좋음 · 월 1회 만남"/);
  const raw = R.renderGenogramRaw(m);
  assert.ok(raw.svg.length > 5000, 'svg length');
  assert.match(raw.svg, /class="schematex-genogram-emotional schematex-genogram-emotional-close"/);
  assert.match(raw.svg, /data-from="p3" data-to="p2"/);
  assert.match(raw.svg, /관계 좋음 · 월 1회 만남/);
  assert.match(raw.svg, /이혼 진행 중/);
});

test('10 정서 관계선 5종(친밀·지지·갈등·단절·소원)이 모두 Schematex 정서선으로 그려진다', () => {
  const m = P.normalizeModel({
    people: [
      { name: '부', sex: 'male', age: 52 },
      { name: '모', sex: 'female', age: 48 },
      { name: '본인', index: true, sex: 'unknown', age: 16 }
    ],
    unions: [{ a: '부', b: '모', type: 'separated', label: '별거', children: ['본인'] }],
    bonds: [
      { from: '본인', to: '부', type: 'close', label: '관계 좋음 · 월 1회 만남' },
      { from: '본인', to: '모', type: 'support', label: '지지' },
      { from: '부', to: '모', type: 'conflict', label: '자주 다툼' },
      { from: '본인', to: '부', type: 'cutoff', label: '연락두절' },
      { from: '부', to: '본인', type: 'distant', label: '소원' }
    ]
  });
  const dsl = R.buildGenogramDSL(m).dsl;
  assert.match(dsl, /-close- .*"관계 좋음 · 월 1회 만남"/);
  assert.match(dsl, /-harmony- .*"지지"/);
  assert.match(dsl, /-hostile- .*"자주 다툼"/);
  assert.match(dsl, /-cutoff- .*"연락두절"/);
  assert.match(dsl, /-distant- .*"소원"/);
  const raw = R.renderGenogramRaw(m);
  assert.match(raw.svg, /schematex-genogram-emotional-close/);
  assert.match(raw.svg, /schematex-genogram-emotional-harmony/);
  assert.match(raw.svg, /schematex-genogram-emotional-hostile/);
  assert.match(raw.svg, /schematex-genogram-emotional-cutoff/);
  assert.match(raw.svg, /schematex-genogram-emotional-distant/);
  assert.match(raw.svg, /월 1회 만남/);
});

console.log('\n한눈에 가족도 — renderer.js 테스트');
console.log(lines.join('\n'));
console.log('\n결과: ' + passed + '개 통과 / ' + failed + '개 실패 (전체 ' + (passed + failed) + '개)\n');
if (failed > 0) process.exit(1);
