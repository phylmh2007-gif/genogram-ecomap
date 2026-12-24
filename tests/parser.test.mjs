// 말로 그리는 가계도 · 생태도 — 파서 단위 테스트 (Node ESM)
// 실행: node tests/parser.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const P = require(path.join(__dirname, '..', 'parser.js'));

const NOW = { nowYear: 2026 };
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

function byName(model, name) {
  return model.people.find((p) => p.name === name);
}
function unionBetween(model, nameA, nameB) {
  const a = byName(model, nameA);
  const b = byName(model, nameB);
  if (!a || !b) return null;
  return model.unions.find((u) => (u.a === a.id && u.b === b.id) || (u.a === b.id && u.b === a.id)) || null;
}
function childrenNames(model, union) {
  return union.children.map((id) => model.people.find((p) => p.id === id).name);
}
function bondBetween(model, nameA, nameB) {
  const a = byName(model, nameA);
  const b = byName(model, nameB);
  if (!a || !b) return null;
  return model.bonds.find((x) => (x.from === a.id && x.to === b.id) || (x.from === b.id && x.to === a.id)) || null;
}
function res(model, name) {
  return model.resources.find((r) => r.name === name) || null;
}

/* 1. 대표 사례 (시안 예시) — 이혼·조모 양육·갈등/밀착·자원 3종 */
test('01 대표 사례: 부모 이혼(2019), 조모 주양육, 갈등·밀착, 자원 3종', () => {
  const m = P.parse(P.SAMPLES[0].text, NOW);
  assert.equal(m.people.length, 5);
  const self = byName(m, '본인');
  assert.equal(self.age, 17);
  assert.equal(self.sex, 'male');
  assert.equal(self.index, true);
  assert.equal(byName(m, '부').age, 52);
  assert.equal(byName(m, '모').age, 48);
  assert.equal(byName(m, '조모').caregiver, true);
  assert.equal(byName(m, '형').note, '독립');

  const u = unionBetween(m, '부', '모');
  assert.ok(u, '부-모 부부 관계가 있어야 한다');
  assert.equal(u.type, 'divorced');
  assert.equal(u.label, '이혼 2019');
  assert.deepEqual(childrenNames(m, u).sort(), ['본인', '형'].sort());

  // 조모 → 부 (한쪽 부모만 있는 구조)
  const ug = m.unions.find((x) => x.a === byName(m, '조모').id && x.b === null);
  assert.ok(ug, '조모 단독 양육선이 있어야 한다');
  assert.deepEqual(childrenNames(m, ug), ['부']);

  const bConflict = bondBetween(m, '본인', '부');
  assert.equal(bConflict.type, 'conflict');
  assert.equal(bConflict.label, '갈등');
  const bClose = bondBetween(m, '본인', '조모');
  assert.equal(bClose.type, 'close');
  assert.equal(bClose.label, '밀착');

  assert.equal(res(m, '학교 상담실').tie, 'strong');
  assert.equal(res(m, '지역아동센터').tie, 'moderate');
  assert.equal(res(m, '아르바이트').tie, 'stressful');
  assert.equal(res(m, '아르바이트').category, 'work');
  assert.equal(m.householdName, '본인 · 조모 가구');
});

/* 2. 조손가정 — 조부모 양육, 별거, 연락두절, 약한 친구 관계 */
test('02 조손가정: 조부·조모 공동 양육 / 부모 별거 / 아버지 연락두절', () => {
  const m = P.parse(P.SAMPLES[1].text, NOW);
  assert.equal(m.people.length, 6);
  assert.equal(byName(m, '조부').caregiver, true);
  assert.equal(byName(m, '조모').caregiver, true);
  assert.equal(byName(m, '여동생').caregiver, false);
  const u = unionBetween(m, '부', '모');
  assert.equal(u.type, 'separated');
  assert.deepEqual(childrenNames(m, u).sort(), ['본인', '여동생'].sort());
  const ug = unionBetween(m, '조부', '조모');
  assert.equal(ug.type, 'married');
  assert.deepEqual(childrenNames(m, ug), ['부']);
  const cut = bondBetween(m, '본인', '부');
  assert.equal(cut.type, 'cutoff');
  assert.equal(cut.label, '연락두절');
  assert.equal(bondBetween(m, '본인', '조모').type, 'close');
  assert.equal(res(m, '또래 친구').tie, 'weak');
});

/* 3. 재혼 가정 — 이혼 후 재혼, 새어머니와 갈등, 어머니와 단절 */
test('03 재혼 가정: 부-모 이혼, 부-새어머니 재혼, 어머니 연락두절', () => {
  const m = P.parse(P.SAMPLES[2].text, NOW);
  const u1 = unionBetween(m, '부', '모');
  assert.equal(u1.type, 'divorced');
  const u2 = unionBetween(m, '부', '새어머니');
  assert.ok(u2, '부-새어머니 재혼 관계');
  assert.equal(u2.type, 'married');
  assert.equal(u2.label, '재혼');
  assert.equal(m.unions.length, 2, '모-새어머니 같은 없는 관계가 생기면 안 된다');
  assert.deepEqual(childrenNames(m, u1), ['본인']);
  assert.equal(bondBetween(m, '본인', '새어머니').type, 'conflict');
  assert.equal(bondBetween(m, '본인', '모').type, 'cutoff');
  assert.ok(byName(m, '본인').cohabit && byName(m, '부').cohabit && byName(m, '새어머니').cohabit);
  assert.equal(byName(m, '모').cohabit, false);
  assert.equal(res(m, '학교 상담실').tie, 'strong');
  assert.equal(res(m, '교회').tie, 'strong');
  assert.equal(res(m, '아르바이트').tie, 'stressful');
});

/* 4. 한부모 가정 — 어머니 혼자 양육, 아버지 별거 + 연락 끊김 */
test('04 한부모 가정: 어머니 양육 / 부모 별거 / 아버지와 단절', () => {
  const m = P.parse('어머니(43)는 본인(여, 15)과 남동생(11)을 혼자 키우고 있음. 아버지(46)는 별거 중이며 연락이 끊김.', NOW);
  assert.equal(byName(m, '모').caregiver, true);
  assert.equal(byName(m, '본인').sex, 'female');
  assert.equal(byName(m, '본인').age, 15);
  assert.equal(byName(m, '본인').index, true);
  assert.equal(byName(m, '남동생').age, 11);
  const u = unionBetween(m, '부', '모');
  assert.equal(u.type, 'separated');
  assert.deepEqual(childrenNames(m, u).sort(), ['남동생', '본인'].sort());
  const b = bondBetween(m, '본인', '부');
  assert.equal(b.type, 'cutoff');
});

/* 5. 사망 표기 — 괄호 안 '사망'과 문장 '돌아가셨고' */
test('05 사망: 조부(82, 사망)와 문장 속 사망 표현', () => {
  const m = P.parse('조부(82, 사망)와 조모(79)는 부(52)를 두었고, 부(52)와 모(48)는 별거 중이다. 본인(남, 17)은 조모와 밀착, 부와 갈등 관계이며 학교 상담 선생님의 도움을 받고 있다.', NOW);
  assert.equal(byName(m, '조부').deceased, true);
  assert.equal(byName(m, '조부').age, 82);
  assert.equal(byName(m, '조모').deceased, false);
  const ug = unionBetween(m, '조부', '조모');
  assert.deepEqual(childrenNames(m, ug), ['부']);
  const u = unionBetween(m, '부', '모');
  assert.equal(u.type, 'separated');
  assert.deepEqual(childrenNames(m, u), ['본인']);
  assert.equal(bondBetween(m, '본인', '조모').type, 'close');
  assert.equal(bondBetween(m, '본인', '부').type, 'conflict');
  assert.equal(res(m, '학교').tie, 'strong');

  const m2 = P.parse('아버지(52)는 5년 전 사망했고, 어머니(48)가 본인과 동생을 키우고 있다.', NOW);
  assert.equal(byName(m2, '부').deceased, true);
  assert.equal(byName(m2, '부').age, 52);
  assert.equal(byName(m2, '모').caregiver, true);
  assert.deepEqual(childrenNames(m2, unionBetween(m2, '부', '모')).sort(), ['동생', '본인'].sort());
});

/* 6. 부모 모두 사망 — '부모는 사망했다'가 부·모 둘 다 표시 */
test('06 부모 모두 사망 처리', () => {
  const m = P.parse('본인(남, 17)과 형(20)만 있고 부모는 사망했다.', NOW);
  assert.equal(byName(m, '부').deceased, true);
  assert.equal(byName(m, '모').deceased, true);
  const u = unionBetween(m, '부', '모');
  assert.deepEqual(childrenNames(m, u).sort(), ['본인', '형'].sort());
  assert.equal(byName(m, '본인').index, true);
});

/* 7. 외가 — 외조부·외조모 → 모, 모 단독 양육선 */
test('07 외가: 외조부·외조모 → 모, 모의 한쪽 부모 양육선', () => {
  const m = P.parse('외조부(80)와 외조모(77)는 모(45)를 두었고, 모(45)는 본인(여, 15)과 단둘이 산다. 외조모와 본인은 친밀하다.', NOW);
  const ug = unionBetween(m, '외조부', '외조모');
  assert.equal(ug.type, 'married');
  assert.deepEqual(childrenNames(m, ug), ['모']);
  const um = m.unions.find((x) => x.a === byName(m, '모').id && x.b === null);
  assert.ok(um, '모 단독 양육선');
  assert.deepEqual(childrenNames(m, um), ['본인']);
  assert.equal(bondBetween(m, '본인', '외조모').type, 'close');
});

/* 8. 형제만 있는 가정 — 부모 미언급 → siblingOf */
test('08 형제만 있는 경우: 누나와 친밀, 부모 미언급은 siblingOf로', () => {
  const m = P.parse('본인(남, 12)은 누나(16)와 단둘이 살고, 누나와는 친밀하다.', NOW);
  assert.equal(m.people.length, 2);
  assert.equal(byName(m, '누나').siblingOf, byName(m, '본인').id);
  assert.equal(bondBetween(m, '본인', '누나').type, 'close');
  assert.equal(m.unions.length, 0);
});

/* 9. 생태도 중심 — 자원 강도 5종과 분류 */
test('09 생태도: 학교·지역아동센터·교회·아르바이트·친구 강도/분류', () => {
  const m = P.parse('본인(남, 16)은 학교와 지역아동센터, 교회를 다니며, 어머니와 갈등이 있다. 아르바이트로 스트레스를 받고, 친구는 거의 없다.', NOW);
  assert.equal(res(m, '학교').category, 'education');
  assert.equal(res(m, '지역아동센터').category, 'community');
  assert.equal(res(m, '교회').tie, 'moderate');
  assert.equal(res(m, '아르바이트').tie, 'stressful');
  assert.equal(res(m, '또래 친구').tie, 'weak');
  assert.equal(bondBetween(m, '본인', '모').type, 'conflict');
});

/* 10. 자원 분류 전수 — 병원·정신건강복지센터·경찰·법원·주민센터·직장·이웃 */
test('10 생태도 자원 분류: 의료·정신건강·사법·행정·일·이웃', () => {
  const m = P.parse('본인(남, 15)은 학교, 병원, 정신건강복지센터, 경찰, 법원, 주민센터, 교회, 친구, 이웃, 직장을 오가며 스트레스를 받는다.', NOW);
  assert.equal(res(m, '병원').category, 'health');
  assert.equal(res(m, '정신건강복지센터').category, 'mental-health');
  assert.equal(res(m, '경찰').category, 'legal');
  assert.equal(res(m, '법원').category, 'legal');
  assert.equal(res(m, '주민센터').category, 'government');
  assert.equal(res(m, '교회').category, 'religion');
  assert.equal(res(m, '또래 친구').category, 'friends');
  assert.equal(res(m, '이웃').category, 'friends');
  assert.equal(res(m, '직장').category, 'work');
  assert.equal(m.resources.length, 10);
});

/* 11. AI 브리지 JSON (영문 값 + 코드펜스) */
test('11 AI JSON 브리지: 코드펜스 감싼 JSON 파싱', () => {
  const payload = {
    title: '가상 사례 · AI 정리',
    people: [
      { name: '본인', sex: 'male', age: 17, index: true, note: '중심 인물' },
      { name: '부', sex: 'male', age: 52 },
      { name: '모', sex: 'female', age: 48 },
      { name: '조모', sex: 'female', age: 76, caregiver: true }
    ],
    unions: [
      { a: '부', b: '모', type: 'divorced', label: '이혼 2019', children: ['본인'] },
      { a: '조모', b: null, children: ['부'] }
    ],
    bonds: [{ from: '본인', to: '부', type: 'conflict', label: '갈등' }],
    resources: [
      { name: '학교 상담실', category: 'education', tie: 'strong', label: '도움' },
      { name: '아르바이트', category: 'work', tie: 'stressful', label: '스트레스' }
    ]
  };
  const text = '```json\n' + JSON.stringify(payload, null, 2) + '\n```';
  const r = P.parseJsonBridge(text, NOW);
  assert.equal(r.ok, true);
  const m = r.model;
  assert.equal(m.people.length, 4);
  assert.equal(byName(m, '본인').age, 17);
  assert.equal(byName(m, '조모').caregiver, true);
  assert.equal(unionBetween(m, '부', '모').type, 'divorced');
  assert.equal(unionBetween(m, '부', '모').label, '이혼 2019');
  assert.deepEqual(childrenNames(m, unionBetween(m, '부', '모')), ['본인']);
  assert.equal(bondBetween(m, '본인', '부').type, 'conflict');
  assert.equal(res(m, '학교 상담실').tie, 'strong');
  assert.equal(res(m, '아르바이트').tie, 'stressful');
  const ug = m.unions.find((u) => u.a === byName(m, '조모').id);
  assert.equal(ug.b, null);
});

/* 12. AI 브리지 JSON — 한국어 키/값 정규화 */
test('12 AI JSON 브리지: 한국어 키(이름·성별·나이)와 한국어 값 정규화', () => {
  const ko = JSON.stringify({
    제목: '한국어 사례',
    people: [
      { 이름: '본인', 성별: '남', 나이: 16, 중심: true },
      { 이름: '어머니', 성별: '여', 나이: 45, 주양육: true },
      { 이름: '아버지', 성별: '남', 나이: 47, 사망: false }
    ],
    unions: [{ a: '아버지', b: '어머니', type: '별거', label: '별거 중', children: ['본인'] }],
    bonds: [{ from: '본인', to: '어머니', type: '친밀' }],
    resources: [{ 이름: '정신건강복지센터', 분류: '정신건강', 관계: '보통' }]
  });
  const r = P.parseJsonBridge(ko, NOW);
  assert.equal(r.ok, true);
  const m = r.model;
  assert.equal(byName(m, '본인').sex, 'male');
  assert.equal(byName(m, '어머니').sex, 'female');
  assert.equal(byName(m, '어머니').caregiver, true);
  assert.equal(byName(m, '아버지').deceased, false);
  assert.equal(unionBetween(m, '아버지', '어머니').type, 'separated');
  assert.equal(bondBetween(m, '본인', '어머니').type, 'close');
  assert.equal(res(m, '정신건강복지센터').category, 'mental-health');
  assert.equal(res(m, '정신건강복지센터').tie, 'moderate');
});

/* 13. JSON이 문장 사이에 섞여 들어온 경우 + 이름→분류 추정 */
test('13 설명 문장 사이에 섞인 JSON도 읽고, 분류가 없으면 이름으로 추정', () => {
  const text = '다음은 정리 결과입니다. {"people":[{"name":"본인","sex":"여","age":15,"index":true}],"resources":[{"name":"학교 상담실","tie":"도움"}]} 이상입니다.';
  const m = P.parse(text, NOW);
  assert.equal(m.people.length, 1);
  assert.equal(byName(m, '본인').sex, 'female');
  assert.equal(m.resources.length, 1);
  assert.equal(res(m, '학교 상담실').category, 'education');
  assert.equal(res(m, '학교 상담실').tie, 'strong');
});

/* 14. 잘못된 JSON / 빈 입력 처리 */
test('14 잘못된 JSON과 빈 입력은 오류를 숨기지 않고 안내한다', () => {
  const r = P.parseJsonBridge('JSON 아님 그냥 문장', NOW);
  assert.equal(r.ok, false);
  assert.match(r.error, /JSON/);
  const empty = P.parse('', NOW);
  assert.equal(empty.people.length, 0);
  assert.equal(empty.resources.length, 0);
  const onlySpace = P.parse('   \n  ', NOW);
  assert.equal(onlySpace.people.length, 0);
});

/* 15. JSON의 없는 인물 참조 — 건너뛰고 경고 */
test('15 JSON 관계가 없는 인물을 가리키면 경고를 남기고 건너뛴다', () => {
  const text = JSON.stringify({
    people: [{ name: '본인', index: true }],
    unions: [{ a: '없는사람', b: '본인', children: ['본인'] }],
    bonds: [{ from: '본인', to: '유령', type: 'conflict' }]
  });
  const r = P.parseJsonBridge(text, NOW);
  assert.equal(r.ok, true);
  assert.equal(r.model.unions.length, 0);
  assert.equal(r.model.bonds.length, 0);
  assert.ok(r.model.warnings.length >= 2);
});

/* 16. 삼촌·고모(부의 형제)와 새어머니 */
test('16 삼촌·고모는 부의 형제로, 새어머니는 부의 재혼 배우자로', () => {
  const m = P.parse('삼촌(50)과 고모(55)가 있고, 부(52)와 모(48)는 이혼했고 부는 새어머니(45)와 재혼했다. 본인(남, 17)은 아버지와 갈등이 있다.', NOW);
  assert.equal(byName(m, '삼촌').siblingOf, byName(m, '부').id);
  assert.equal(byName(m, '고모').siblingOf, byName(m, '부').id);
  assert.equal(unionBetween(m, '부', '모').type, 'divorced');
  const u2 = unionBetween(m, '부', '새어머니');
  assert.equal(u2.label, '재혼');
  assert.equal(bondBetween(m, '본인', '부').type, 'conflict');
});

/* 17. 성별·나이 표기 변형 — '52세', '2009년생', '(여, 15세)', '남 17' */
test('17 나이·성별 표기 변형: 52세 / 2009년생 / (여, 15세) / (남 17)', () => {
  const m = P.parse('아버지 52세, 어머니(여, 50세), 본인(남 17), 남동생(2009년생).', NOW);
  assert.equal(byName(m, '부').age, 52);
  assert.equal(byName(m, '모').age, 50);
  assert.equal(byName(m, '모').sex, 'female');
  assert.equal(byName(m, '본인').age, 17);
  assert.equal(byName(m, '본인').sex, 'male');
  assert.equal(byName(m, '남동생').age, 17);
  assert.equal(byName(m, '남동생').sex, 'male');
});

/* 18. 오인식 방지 — '아동보호전문기관', '지역아동센터'를 '아동(본인)'으로 읽지 않는다 */
test('18 오인식 방지: 아동보호전문기관·지역아동센터는 자원이지 본인이 아니다', () => {
  const m = P.parse('본인(남, 13)은 지역아동센터를 이용하고, 아동보호전문기관과 학교가 연계되어 있다. 어머니(40)가 본인을 돌보고 있다.', NOW);
  assert.equal(m.people.filter((p) => p.name === '본인').length, 1);
  assert.equal(m.people.some((p) => p.name === '아동'), false);
  assert.equal(res(m, '지역아동센터').category, 'community');
  assert.ok(res(m, '아동보호전문기관'), '아동보호전문기관 자원');
  assert.equal(res(m, '아동보호전문기관').category, 'community');
  assert.equal(byName(m, '모').caregiver, true);
  assert.equal(byName(m, '본인').index, true);
});

/* 19. 중심 인물 자동 지정 — '본인'이 없으면 최연소 아동 */
test('19 본인 언급이 없으면 최연소 아동을 중심 인물로', () => {
  const m = P.parse('할머니(78)와 손자(14)가 함께 살며, 손자는 학교 상담을 받고 있다.', NOW);
  const idx = m.people.find((p) => p.index);
  assert.equal(idx.name, '손자');
  assert.equal(idx.age, 14);
  // 손자(중심)는 조모 아래 세대로 놓인다
  const ug = m.unions.find((u) => u.a === byName(m, '조모').id);
  assert.ok(ug);
  assert.deepEqual(childrenNames(m, ug), ['손자']);
});

/* 20. 자녀 세대 — 본인·배우자 이혼, 아들·딸은 두 사람의 자녀로 */
test('20 본인 세대 자녀: 배우자와 이혼, 아들·딸이 자녀', () => {
  const m = P.parse('본인(40)은 배우자(38)와 이혼했고, 아들(15)과 딸(12)을 두었다. 본인은 아들·딸과 지지 관계이다.', NOW);
  const u = unionBetween(m, '본인', '배우자');
  assert.equal(u.type, 'divorced');
  assert.deepEqual(childrenNames(m, u).sort(), ['딸', '아들'].sort());
  const bSon = bondBetween(m, '본인', '아들');
  const bDau = bondBetween(m, '본인', '딸');
  assert.equal(bSon.type, 'support');
  assert.equal(bDau.type, 'support');
});

/* 21. 프롬프트·요약문 — 개인정보 제거 지시와 핵심 항목 포함 */
test('21 AI 프롬프트에 개인정보 제거 지시·JSON 스키마가 들어 있고, 요약문에 핵심 정보가 나온다', () => {
  const prompt = P.buildPrompt();
  assert.match(prompt, /실명·전화번호·주민등록번호·주소·학교명/);
  assert.match(prompt, /"people"/);
  assert.match(prompt, /"unions"/);
  assert.match(prompt, /"bonds"/);
  assert.match(prompt, /"resources"/);
  assert.match(prompt, /JSON만/);

  const m = P.parse(P.SAMPLES[0].text, NOW);
  const desc = P.describe(m);
  assert.match(desc, /가계도 · 생태도 요약/);
  assert.match(desc, /인물 5명/);
  assert.match(desc, /부 – 모: 이혼 \(이혼 2019\)/);
  assert.match(desc, /자녀: 본인, 형/);
  assert.match(desc, /학교 상담실 \[교육\]: 강한 지지/);
  assert.match(desc, /기기 안에서만 처리/);
});

/* 22. 샘플 3종이 모두 정상 파싱되고 통계가 맞다 */
test('22 내장 샘플 3종 파싱 통계', () => {
  assert.equal(P.SAMPLES.length, 3);
  P.SAMPLES.forEach((s) => {
    const m = P.parse(s.text, NOW);
    const st = P.stats(m);
    assert.ok(st.people >= 4, s.title + ' 인물 수');
    assert.ok(st.resources >= 2, s.title + ' 자원 수');
    assert.ok(m.people.some((p) => p.index), s.title + ' 중심 인물');
    assert.ok(m.people.every((p) => p.sex === 'male' || p.sex === 'female' || p.sex === 'unknown'));
  });
  const m1 = P.parse(P.SAMPLES[0].text, NOW);
  const st = P.stats(m1);
  assert.equal(st.people, 5);
  assert.equal(st.unions, 2);
  assert.equal(st.bonds, 2);
  assert.equal(st.resources, 3);
  assert.equal(st.relations, 4);
});

/* 23. 짧은 구어체 — "부모 이혼 외조모와 생활" (실기기 스크린샷 버그 회귀) */
test('23 구어체: "부모 이혼 외조모와 생활" → 부·모 이혼, 본인 중심, 외조모 동거', () => {
  const m = P.parse('부모 이혼 외조모와 생활', NOW);
  assert.equal(m.people.length, 4);
  const self = byName(m, '본인');
  assert.ok(self, '본인이 자동 생성되어야 한다');
  assert.equal(self.index, true);
  assert.equal(self.cohabit, true);
  assert.equal(byName(m, '부').index, false);
  assert.equal(byName(m, '모').index, false);
  assert.equal(byName(m, '외조모').index, false, '외조모가 중심 인물이 되면 안 된다');
  assert.equal(byName(m, '부').sex, 'male');
  assert.equal(byName(m, '모').sex, 'female');
  assert.equal(byName(m, '외조모').sex, 'female');

  const u = unionBetween(m, '부', '모');
  assert.ok(u, '부-모 이혼 관계선');
  assert.equal(u.type, 'divorced');
  assert.equal(u.label, '이혼');
  assert.deepEqual(childrenNames(m, u), ['본인']);

  const ug = m.unions.find((x) => x.a === byName(m, '외조모').id && x.b === null);
  assert.ok(ug, '외조모 → 모 (외가 세대)');
  assert.deepEqual(childrenNames(m, ug), ['모']);

  assert.equal(byName(m, '외조모').cohabit, true);
  assert.match(byName(m, '외조모').note, /동거/);
  assert.equal(m.householdName, '본인 · 외조모 가구');
});

/* 24. 쉼표가 있는 같은 구어체 */
test('24 구어체: "부모 이혼, 외조모와 생활"도 같은 구조', () => {
  const m = P.parse('부모 이혼, 외조모와 생활', NOW);
  assert.equal(m.people.length, 4);
  assert.equal(byName(m, '본인').index, true);
  assert.equal(byName(m, '외조모').index, false);
  const u = unionBetween(m, '부', '모');
  assert.equal(u.type, 'divorced');
  assert.deepEqual(childrenNames(m, u), ['본인']);
  const ug = m.unions.find((x) => x.a === byName(m, '외조모').id && x.b === null);
  assert.deepEqual(childrenNames(m, ug), ['모']);
  assert.equal(byName(m, '외조모').cohabit, true);
  assert.equal(m.householdName, '본인 · 외조모 가구');
});

/* 25. "부모 별거 조모와 거주" */
test('25 구어체: "부모 별거 조모와 거주" → 부·모 별거, 조모 세대, 본인 중심', () => {
  const m = P.parse('부모 별거 조모와 거주', NOW);
  assert.equal(m.people.length, 4);
  assert.equal(byName(m, '본인').index, true);
  assert.equal(byName(m, '조모').index, false);
  const u = unionBetween(m, '부', '모');
  assert.equal(u.type, 'separated');
  assert.equal(u.label, '별거');
  assert.deepEqual(childrenNames(m, u), ['본인']);
  const ug = m.unions.find((x) => x.a === byName(m, '조모').id && x.b === null);
  assert.deepEqual(childrenNames(m, ug), ['부']);
  assert.equal(byName(m, '조모').cohabit, true);
  assert.match(byName(m, '조모').note, /동거/);
  assert.equal(m.householdName, '본인 · 조모 가구');
});

/* 26. "부모 이혼 외할머니랑 삼" (외할머니 = 외조모, 구어체 '삼') */
test('26 구어체: "부모 이혼 외할머니랑 삼" → 외조모 동거, 부·모 이혼 유지', () => {
  const m = P.parse('부모 이혼 외할머니랑 삼', NOW);
  assert.equal(m.people.length, 4);
  assert.equal(byName(m, '본인').index, true);
  assert.equal(byName(m, '외조모').cohabit, true);
  const u = unionBetween(m, '부', '모');
  assert.equal(u.type, 'divorced');
  assert.equal(m.unions.length, 2, "'와/랑' 뒤 동거를 부부 동거선으로 오인하면 안 된다");
  assert.deepEqual(childrenNames(m, u), ['본인']);
  const ug = m.unions.find((x) => x.a === byName(m, '외조모').id && x.b === null);
  assert.deepEqual(childrenNames(m, ug), ['모']);
});

/* 26-2. "부모 이혼 외조모와 동거" — 동거 키워드가 부·모 관계를 덮어쓰지 않는다 */
test('26-2 구어체: "부모 이혼 외조모와 동거" → 부·모는 이혼 유지, 외조모만 동거', () => {
  const m = P.parse('부모 이혼 외조모와 동거', NOW);
  const u = unionBetween(m, '부', '모');
  assert.equal(u.type, 'divorced');
  assert.equal(m.unions.length, 2);
  assert.equal(byName(m, '외조모').cohabit, true);
  assert.equal(byName(m, '부').cohabit, false);
  assert.equal(byName(m, '모').cohabit, false);
  assert.equal(byName(m, '본인').index, true);
});

/* 27. 짧은 부모 관계 표현 — 이혼·별거·재혼·사망 */
test('27 구어체: "부모 이혼/별거/재혼/사망" → 본인 자동 생성 + 관계/사망 표시', () => {
  const cases = [
    ['부모 이혼', 'divorced', '이혼'],
    ['부모 별거', 'separated', '별거'],
    ['부모 재혼', 'married', '재혼']
  ];
  cases.forEach(([text, type, label]) => {
    const m = P.parse(text, NOW);
    assert.equal(m.people.length, 3, text + ' 인물 3명');
    assert.equal(byName(m, '본인').index, true, text + ' 본인 중심');
    const u = unionBetween(m, '부', '모');
    assert.equal(u.type, type, text + ' 관계 유형');
    assert.equal(u.label, label, text + ' 관계 라벨');
    assert.deepEqual(childrenNames(m, u), ['본인'], text + ' 자녀');
  });
  const dead = P.parse('부모 사망', NOW);
  assert.equal(dead.people.length, 3);
  assert.equal(byName(dead, '본인').index, true);
  assert.equal(byName(dead, '부').deceased, true);
  assert.equal(byName(dead, '모').deceased, true);
  assert.deepEqual(childrenNames(dead, unionBetween(dead, '부', '모')), ['본인']);
});

/* 28. 조부모와의 생활만 있는 짧은 문장 — 조부모가 중심이 되지 않고 본인이 중심 */
test('28 구어체: 조부모와 생활/삼/거주/동거만 있어도 본인이 중심 인물', () => {
  const cases = [
    ['외조모와 생활', '외조모'],
    ['할머니랑 삼', '조모'],
    ['외할머니와 동거', '외조모'],
    ['친할머니와 함께 삼', '조모'],
    ['조모와 거주', '조모']
  ];
  cases.forEach(([text, gpName]) => {
    const m = P.parse(text, NOW);
    assert.equal(m.people.length, 2, text + ' 인물 2명');
    assert.equal(byName(m, '본인').index, true, text + ' 본인 중심');
    const gp = byName(m, gpName);
    assert.ok(gp, text + ' ' + gpName);
    assert.equal(gp.index, false, text + ' 조부모는 중심이 아님');
    assert.equal(gp.cohabit, true, text + ' 동거');
    assert.match(gp.note, /동거/, text + ' 메모');
    const ug = m.unions.find((x) => x.a === gp.id && x.b === null);
    assert.ok(ug, text + ' 한쪽 조부모 연결');
    assert.deepEqual(childrenNames(m, ug), ['본인'], text + ' 본인 연결');
    assert.equal(m.householdName, '본인 · ' + gpName + ' 가구', text + ' 가구명');
  });
});

/* 29. 가구 유형 단어만 있는 경우 — 조손가정 / 한부모 */
test('29 구어체: "조손가정"·"한부모"만 적어도 본인 중심의 기본 구조를 만든다', () => {
  const j = P.parse('조손가정', NOW);
  assert.equal(j.people.length, 2);
  assert.equal(byName(j, '본인').index, true);
  assert.equal(byName(j, '조모').caregiver, true);
  const ug = j.unions.find((x) => x.a === byName(j, '조모').id && x.b === null);
  assert.deepEqual(childrenNames(j, ug), ['본인']);
  assert.equal(j.warnings.length, 0);

  const h = P.parse('한부모 가정', NOW);
  assert.equal(h.people.length, 2);
  assert.equal(byName(h, '본인').index, true);
  assert.equal(byName(h, '한부모').caregiver, true);
  const uh = h.unions.find((x) => x.a === byName(h, '한부모').id && x.b === null);
  assert.deepEqual(childrenNames(h, uh), ['본인']);
  assert.equal(h.warnings.length, 0);
});

/* 30. 실기기 스크린샷 버그 회귀 — "한부모 가정 엄마와 생활 5세 때 부친과 이혼" */
test('30 구어체: "한부모 가정 엄마와 생활 5세 때 부친과 이혼" → 한부모 노드 없이 부·모 이혼, 모 주양육·동거', () => {
  const m = P.parse('한부모 가정 엄마와 생활 5세 때 부친과 이혼', NOW);
  assert.equal(m.people.length, 3, '한부모 임시 노드를 만들면 안 된다');
  assert.deepEqual(m.people.map((p) => p.name).sort(), ['모', '부', '본인'].sort());
  assert.equal(byName(m, '한부모'), undefined, '한부모 노드 없음');
  assert.equal(m.unions.length, 1, '관계는 부–모 이혼 하나뿐');
  const u = unionBetween(m, '부', '모');
  assert.ok(u, '부–모 이혼 관계선');
  assert.equal(u.type, 'divorced');
  assert.match(u.label, /5세 때/);
  assert.match(u.label, /이혼/);
  assert.deepEqual(childrenNames(m, u), ['본인']);
  assert.equal(byName(m, '모').caregiver, true, '모 주양육');
  assert.equal(byName(m, '모').cohabit, true, '모 동거');
  assert.equal(byName(m, '부').caregiver, false);
  assert.equal(byName(m, '부').cohabit, false);
  assert.equal(byName(m, '본인').index, true);
  assert.equal(m.householdName, '본인 · 모 가구');
});

/* 31. 같은 유형 — "한부모 가정 아빠와 생활 7세 때 모친과 이혼" */
test('31 구어체: "한부모 가정 아빠와 생활 7세 때 모친과 이혼" → 부·모 이혼, 부 주양육·동거', () => {
  const m = P.parse('한부모 가정 아빠와 생활 7세 때 모친과 이혼', NOW);
  assert.equal(m.people.length, 3);
  assert.deepEqual(m.people.map((p) => p.name).sort(), ['모', '부', '본인'].sort());
  assert.equal(byName(m, '한부모'), undefined);
  assert.equal(m.unions.length, 1);
  const u = unionBetween(m, '부', '모');
  assert.ok(u, '부–모 이혼 관계선');
  assert.equal(u.type, 'divorced');
  assert.match(u.label, /7세 때/);
  assert.match(u.label, /이혼/);
  assert.deepEqual(childrenNames(m, u), ['본인']);
  assert.equal(byName(m, '부').caregiver, true, '부 주양육');
  assert.equal(byName(m, '부').cohabit, true, '부 동거');
  assert.equal(byName(m, '모').caregiver, false);
  assert.equal(byName(m, '모').cohabit, false);
  assert.equal(byName(m, '본인').index, true);
  assert.equal(m.householdName, '본인 · 부 가구');
});

/* 32. 조손가정 + 구체적 조부모 — "조손가정 외할머니랑 삼" */
test('32 구어체: "조손가정 외할머니랑 삼" → 임시 조모 없이 외조모가 주양육·동거', () => {
  const m = P.parse('조손가정 외할머니랑 삼', NOW);
  assert.equal(m.people.length, 2);
  assert.equal(byName(m, '조모'), undefined, '임시 조모 노드가 중복 생성되면 안 된다');
  assert.equal(byName(m, '외조모').caregiver, true, '외조모 주양육');
  assert.equal(byName(m, '외조모').cohabit, true, '외조모 동거');
  assert.equal(byName(m, '본인').index, true);
  const ug = m.unions.find((x) => x.a === byName(m, '외조모').id && x.b === null);
  assert.ok(ug, '외조모 → 본인 연결');
  assert.deepEqual(childrenNames(m, ug), ['본인']);
  assert.equal(m.householdName, '본인 · 외조모 가구');
});

/* 33. 한부모·조손가정 단독 입력 유지 + "어릴 때 아빠와 이혼" 일반화 */
test('33 한부모/조손가정 단독 입력은 그대로, "어릴 때 아빠와 이혼"도 부–모 이혼으로', () => {
  const h = P.parse('한부모 가정', NOW);
  assert.equal(h.people.length, 2);
  assert.equal(byName(h, '한부모').caregiver, true);
  assert.equal(byName(h, '한부모').cohabit, true);
  assert.ok(h.unions.find((x) => x.a === byName(h, '한부모').id && x.b === null));

  const j = P.parse('조손가정', NOW);
  assert.equal(j.people.length, 2);
  assert.equal(byName(j, '조모').caregiver, true);
  assert.equal(byName(j, '본인').index, true);

  const m = P.parse('엄마와 생활 어릴 때 아빠와 이혼', NOW);
  assert.equal(m.people.length, 3);
  assert.equal(byName(m, '한부모'), undefined);
  const u = unionBetween(m, '부', '모');
  assert.ok(u, '부–모 이혼 관계선');
  assert.equal(u.type, 'divorced');
  assert.match(u.label, /어릴 때/);
  assert.deepEqual(childrenNames(m, u), ['본인']);
  assert.equal(byName(m, '모').cohabit, true);
});

/* 34. 실기기 문장 (필수) — 이혼 과정·엄마 동거·아빠 월 1회 만남·관계 좋음 */
test('34 실기기 문장: "이혼 과정으로 엄마와 함께 살고 있으며 아버지와는 한 달에 한 번씩 만나서 관계가 좋음"', () => {
  const m = P.parse('이혼 과정으로 엄마와 함께 살고 있으며 아버지와는 한 달에 한 번씩 만나서 관계가 좋음', NOW);
  assert.equal(m.people.length, 3);
  assert.deepEqual(m.people.map((p) => p.name).sort(), ['모', '부', '본인'].sort());
  const mo = byName(m, '모');
  assert.equal(mo.cohabit, true);
  assert.equal(mo.caregiver, true);
  assert.match(mo.note, /동거/);
  const bu = byName(m, '부');
  assert.equal(bu.cohabit, false);
  assert.equal(bu.caregiver, false);
  const self = byName(m, '본인');
  assert.equal(self.index, true);
  assert.equal(self.cohabit, true);

  const u = unionBetween(m, '부', '모');
  assert.ok(u, '부–모 관계선');
  assert.equal(u.type, 'separated', '이혼 과정은 별거(진행 중)로 구분');
  assert.equal(u.label, '이혼 진행 중');
  assert.deepEqual(childrenNames(m, u), ['본인']);

  const b = bondBetween(m, '본인', '부');
  assert.ok(b, '부–본인 친밀·지지 관계선');
  assert.equal(b.type, 'close');
  assert.match(b.label, /관계 좋음/);
  assert.match(b.label, /월 1회 만남/);
  assert.equal(bondBetween(m, '부', '모'), null, '부–모 사이에 정서선이 잘못 생기면 안 된다');
  assert.equal(m.householdName, '본인 · 모 가구');
});

/* 35. 이혼 진행 중 + 엄마와 살고 아빠와 갈등 */
test('35 이혼 진행 중: 엄마와 동거·주양육, 아빠와 갈등은 본인–부에 연결', () => {
  const m = P.parse('부모가 이혼 진행 중이고 본인은 엄마와 살고 아빠와는 갈등이 심함', NOW);
  assert.equal(m.people.length, 3);
  const u = unionBetween(m, '부', '모');
  assert.equal(u.type, 'separated');
  assert.equal(u.label, '이혼 진행 중');
  assert.equal(byName(m, '모').cohabit, true);
  assert.equal(byName(m, '모').caregiver, true);
  assert.equal(byName(m, '부').cohabit, false);
  const b = bondBetween(m, '본인', '부');
  assert.equal(b.type, 'conflict');
});

/* 36. 이혼 과정/진행/절차 ↔ 확정 이혼 ↔ 별거 구분 */
test('36 혼인·분리 상태 구분: 이혼 과정·진행·절차는 별거(이혼 진행 중), 확정 이혼·별거와 다르다', () => {
  ['부모는 이혼 과정에 있다', '부모는 이혼 진행 중이다', '부모는 이혼 절차를 밟고 있다'].forEach((text) => {
    const m = P.parse(text, NOW);
    const u = unionBetween(m, '부', '모');
    assert.equal(u.type, 'separated', text);
    assert.equal(u.label, '이혼 진행 중', text);
    assert.deepEqual(childrenNames(m, u), ['본인'], text);
  });
  const div = P.parse('부모는 이혼했다', NOW);
  assert.equal(unionBetween(div, '부', '모').type, 'divorced');
  assert.equal(unionBetween(div, '부', '모').label, '이혼');
  const sep = P.parse('부모는 별거 중이다', NOW);
  assert.equal(unionBetween(sep, '부', '모').type, 'separated');
  assert.equal(unionBetween(sep, '부', '모').label, '별거');
});

/* 37. 별거 중 + 아버지와 연락 끊김 */
test('37 별거 중: 부–모 별거, 아버지는 본인과 단절(연락 끊김)', () => {
  const m = P.parse('부모가 별거 중이며 아버지와는 연락이 끊겼다', NOW);
  const u = unionBetween(m, '부', '모');
  assert.equal(u.type, 'separated');
  assert.equal(u.label, '별거');
  const b = bondBetween(m, '본인', '부');
  assert.ok(b, '본인–부 단절선');
  assert.equal(b.type, 'cutoff');
  assert.equal(b.label, '연락 끊김');
});

/* 38. 사별 — 배우자 사망 표시 + 자녀 */
test('38 사별: 배우자 사망 표시, 관계는 혼인·사별 라벨, 자녀 연결', () => {
  const m = P.parse('본인(여, 40)은 남편(45)과 사별하고 아들(12)과 함께 살고 있다.', NOW);
  const u = unionBetween(m, '본인', '남편');
  assert.ok(u, '본인–남편 관계선');
  assert.equal(u.type, 'married');
  assert.equal(u.label, '사별');
  assert.deepEqual(childrenNames(m, u), ['아들']);
  assert.equal(byName(m, '남편').deceased, true);
  assert.equal(byName(m, '본인').deceased, false);
  assert.equal(byName(m, '본인').cohabit, true);
  assert.equal(byName(m, '아들').cohabit, true);

  const m2 = P.parse('본인(여, 35)은 남편과 사별 후 아들(10)과 살고 있다', NOW);
  assert.equal(unionBetween(m2, '본인', '남편').label, '사별');
  assert.equal(byName(m2, '남편').deceased, true);
});

/* 39. 재혼 — 계부·계모 중복 인물 방지 */
test('39 재혼(계부·계모): 같은 사람을 두 번 만들지 않고 부–새어머니·모–새아버지 재혼선', () => {
  const m = P.parse('어머니(45)는 새아버지(47)와 재혼했고 본인(여, 15)은 계부와 사이가 좋다.', NOW);
  assert.equal(m.people.length, 3);
  assert.deepEqual(m.people.map((p) => p.name).sort(), ['모', '새아버지', '본인'].sort());
  assert.equal(m.people.filter((p) => p.name === '새아버지').length, 1, '계부=새아버지 한 노드');
  const u = unionBetween(m, '모', '새아버지');
  assert.ok(u);
  assert.equal(u.type, 'married');
  assert.equal(u.label, '재혼');
  assert.equal(bondBetween(m, '본인', '새아버지').type, 'close');
  assert.equal(bondBetween(m, '본인', '새아버지').label, '사이 좋음');

  const m2 = P.parse('아버지(50)는 새어머니(46)와 재혼했고 본인(남, 14)은 계모와 함께 살고 있다.', NOW);
  assert.equal(m2.people.length, 3);
  assert.equal(m2.people.filter((p) => p.name === '새어머니').length, 1, '계모=새어머니 한 노드');
  assert.equal(unionBetween(m2, '부', '새어머니').label, '재혼');
  assert.equal(byName(m2, '새어머니').cohabit, true);
  assert.equal(byName(m2, '본인').cohabit, true);
});

/* 40. 사실혼 */
test('40 사실혼: 동거 관계선(사실혼 라벨) + 함께 사는 표시 + 자녀', () => {
  const m = P.parse('본인(여, 34)은 사실혼 관계인 남편(37)과 아들(6)을 함께 키우고 있다.', NOW);
  const u = unionBetween(m, '본인', '남편');
  assert.ok(u);
  assert.equal(u.type, 'cohabiting');
  assert.equal(u.label, '사실혼');
  assert.deepEqual(childrenNames(m, u), ['아들']);
  assert.equal(byName(m, '본인').cohabit, true);
  assert.equal(byName(m, '남편').cohabit, true);
  assert.equal(byName(m, '본인').index, true);
});

/* 41. 미혼모 — 실제 어머니가 있으면 메모로만, 단독이면 임시 부모 노드 */
test('41 미혼모: 실제 어머니와 함께면 메모만, 단독이면 미혼모 노드가 주양육', () => {
  const m1 = P.parse('미혼모인 어머니(23)가 본인(여, 2)을 키우고 있다.', NOW);
  assert.equal(m1.people.length, 2);
  assert.equal(byName(m1, '미혼모'), undefined);
  assert.equal(byName(m1, '모').caregiver, true);
  assert.match(byName(m1, '모').note, /미혼모/);
  assert.deepEqual(childrenNames(m1, m1.unions.find((u) => u.a === byName(m1, '모').id && u.b === null)), ['본인']);

  const m2 = P.parse('미혼모와 함께 살고 있다', NOW);
  assert.equal(m2.people.length, 2);
  assert.equal(byName(m2, '미혼모').caregiver, true);
  assert.equal(byName(m2, '미혼모').cohabit, true);
  assert.equal(byName(m2, '본인').index, true);
  assert.deepEqual(childrenNames(m2, m2.unions.find((u) => u.a === byName(m2, '미혼모').id && u.b === null)), ['본인']);
  assert.equal(m2.householdName, '본인 · 미혼모 가구');
});

/* 42. 미혼부 */
test('42 미혼부: 실제 아버지와 함께면 메모만 남고 중복 노드 없음', () => {
  const m = P.parse('미혼부 아빠(26)와 함께 살고 있는 본인(남, 4)', NOW);
  assert.equal(m.people.length, 2);
  assert.equal(byName(m, '미혼부'), undefined);
  const bu = byName(m, '부');
  assert.equal(bu.caregiver, true);
  assert.equal(bu.cohabit, true);
  assert.match(bu.note, /미혼부/);
  assert.equal(byName(m, '본인').index, true);
});

/* 43. 위탁가정 */
test('43 위탁가정: 위탁모 주양육·동거 연결, 본인 메모에 위탁가정, 단독 키워드도 본인 생성', () => {
  const m = P.parse('위탁가정에서 위탁모(58)와 함께 생활하고 있는 본인(남, 11)', NOW);
  assert.equal(m.people.length, 2);
  const fm = byName(m, '위탁모');
  assert.ok(fm);
  assert.equal(fm.caregiver, true);
  assert.equal(fm.cohabit, true);
  assert.match(byName(m, '본인').note, /위탁가정/);
  assert.equal(byName(m, '본인').index, true);
  assert.deepEqual(childrenNames(m, m.unions.find((u) => u.a === fm.id && u.b === null)), ['본인']);
  assert.equal(m.householdName, '본인 · 위탁모 가구');

  const solo = P.parse('위탁가정', NOW);
  assert.equal(solo.people.length, 1);
  assert.equal(byName(solo, '본인').index, true);
  assert.match(byName(solo, '본인').note, /위탁가정/);
  assert.equal(solo.warnings.length, 0);
});

/* 44. 공동생활가정·시설 */
test('44 공동생활가정·시설: 임시 인물 없이 메모로 보존하고 주변 자원은 그대로 연결', () => {
  const m = P.parse('본인(남, 16)은 공동생활가정에서 지내며 학교 선생님의 도움을 받고 있다.', NOW);
  assert.equal(m.people.length, 1);
  assert.match(byName(m, '본인').note, /공동생활가정/);
  assert.equal(res(m, '학교').tie, 'strong');

  const m2 = P.parse('시설에서 생활하며 학교에 다니는 본인(남, 15)', NOW);
  assert.equal(m2.people.length, 1);
  assert.match(byName(m2, '본인').note, /생활시설/);
  assert.equal(res(m2, '학교').tie, 'moderate');
});

/* 45. 다문화 */
test('45 다문화: 가구 유형은 메모로, 엄마와의 관계는 그대로', () => {
  const m = P.parse('다문화 가정의 자녀로, 어머니(38)는 베트남에서 왔고 본인(남, 9)은 이중언어를 배운다.', NOW);
  assert.equal(m.people.length, 2);
  assert.match(byName(m, '본인').note, /다문화/);
  assert.equal(byName(m, '본인').index, true);
  assert.ok(m.unions.find((u) => u.a === byName(m, '모').id && u.b === null));
});

/* 46. 외동 */
test('46 외동: 형제 노드 없이 본인 메모에 외동, 함께 사는 어머니는 주양육', () => {
  const m = P.parse('본인(여, 12)은 외동으로, 어머니(41)와 함께 살고 있다.', NOW);
  assert.equal(m.people.length, 2);
  assert.deepEqual(m.people.map((p) => p.name).sort(), ['모', '본인'].sort());
  assert.match(byName(m, '본인').note, /외동/);
  assert.equal(byName(m, '모').cohabit, true);
  assert.equal(byName(m, '모').caregiver, true);
  assert.equal(byName(m, '본인').cohabit, true);
});

/* 47. 1인 가구 */
test('47 1인 가구: 혼자 사는 것으로 표시하고 가구명도 1인 가구', () => {
  const m = P.parse('본인(남, 21)은 1인 가구로 혼자 살고 있으며 아르바이트로 스트레스를 받는다.', NOW);
  assert.equal(m.people.length, 1);
  assert.match(byName(m, '본인').note, /1인 가구/);
  assert.equal(byName(m, '본인').cohabit, false);
  assert.equal(m.householdName, '본인 · 1인 가구');
  assert.equal(res(m, '아르바이트').tie, 'stressful');
});

/* 48. 친밀·지지 표현 변형 */
test('48 친밀·지지(close): 사이가 좋다·잘 지냄·가까움·자주 통화·의지함·친함을 실제 대상 쌍에', () => {
  const c1 = P.parse('본인(남, 12)은 아버지와 사이가 좋다.', NOW);
  assert.equal(bondBetween(c1, '본인', '부').type, 'close');
  assert.equal(bondBetween(c1, '본인', '부').label, '사이 좋음');
  const c2 = P.parse('본인(여, 14)은 어머니와 잘 지낸다.', NOW);
  assert.equal(bondBetween(c2, '본인', '모').type, 'close');
  assert.equal(bondBetween(c2, '본인', '모').label, '잘 지냄');
  const c3 = P.parse('본인(남, 15)은 누나와 가까움.', NOW);
  assert.equal(bondBetween(c3, '본인', '누나').type, 'close');
  assert.equal(bondBetween(c3, '본인', '누나').label, '가까움');
  const c4 = P.parse('본인(남, 16)은 아버지와 자주 통화한다.', NOW);
  assert.equal(bondBetween(c4, '본인', '부').type, 'close');
  assert.equal(bondBetween(c4, '본인', '부').label, '자주 통화');
  const c5 = P.parse('본인(여, 17)은 어머니를 의지함.', NOW);
  assert.equal(bondBetween(c5, '본인', '모').type, 'close');
  assert.equal(bondBetween(c5, '본인', '모').label, '의지함');
  const c6 = P.parse('본인(남, 16)은 아버지와 친함이 깊다.', NOW);
  assert.equal(bondBetween(c6, '본인', '부').type, 'close');
  assert.equal(bondBetween(c6, '본인', '부').label, '친함');
});

/* 49. 갈등 표현 변형 */
test('49 갈등(conflict): 사이가 안 좋음·불화·험악·자주 싸움', () => {
  const d1 = P.parse('본인(남, 13)은 아버지와 사이가 안 좋고 자주 다툰다.', NOW);
  assert.equal(bondBetween(d1, '본인', '부').type, 'conflict');
  assert.equal(bondBetween(d1, '본인', '부').label, '사이 안 좋음');
  const d2 = P.parse('본인(남, 13)은 어머니와 불화가 있다.', NOW);
  assert.equal(bondBetween(d2, '본인', '모').type, 'conflict');
  assert.equal(bondBetween(d2, '본인', '모').label, '불화');
  const d3 = P.parse('본인(남, 13)은 형과의 관계가 험악하다.', NOW);
  assert.equal(bondBetween(d3, '본인', '형').type, 'conflict');
  assert.equal(bondBetween(d3, '본인', '형').label, '험악');
  const d4 = P.parse('본인(남, 14)은 어머니와 자주 싸운다.', NOW);
  assert.equal(bondBetween(d4, '본인', '모').type, 'conflict');
  assert.equal(bondBetween(d4, '본인', '모').label, '싸움');
});

/* 50. 단절 표현 변형 */
test('50 단절(cutoff): 연락 끊김·왕래 없음·연 끊음·절연·연락두절', () => {
  const e1 = P.parse('본인(남, 15)은 아버지와 연락이 끊긴 지 3년이 된다.', NOW);
  assert.equal(bondBetween(e1, '본인', '부').type, 'cutoff');
  assert.equal(bondBetween(e1, '본인', '부').label, '연락 끊김');
  const e2 = P.parse('본인(남, 15)은 어머니와 왕래가 없다.', NOW);
  assert.equal(bondBetween(e2, '본인', '모').type, 'cutoff');
  assert.equal(bondBetween(e2, '본인', '모').label, '왕래 없음');
  const e3 = P.parse('본인(남, 15)은 누나와 연을 끊었다.', NOW);
  assert.equal(bondBetween(e3, '본인', '누나').type, 'cutoff');
  assert.equal(bondBetween(e3, '본인', '누나').label, '연 끊음');
  const e4 = P.parse('본인(남, 15)은 형과 절연 상태이다.', NOW);
  assert.equal(bondBetween(e4, '본인', '형').type, 'cutoff');
  assert.equal(bondBetween(e4, '본인', '형').label, '절연');
  const e5 = P.parse('아버지(50)는 연락 두절 상태이고 본인(남, 15)은 어머니와 산다.', NOW);
  assert.equal(bondBetween(e5, '본인', '부').type, 'cutoff');
  assert.equal(bondBetween(e5, '본인', '부').label, '연락두절');
});

/* 51. 만남·연락 빈도 메모 */
test('51 빈도 메모: 주 2회 통화·일주일에 한 번·명절에만·가끔 연락을 관계 라벨이나 인물 메모에 보존', () => {
  const f1 = P.parse('본인(남, 14)은 아버지와 주 2회 통화하며 사이가 좋다.', NOW);
  const b1 = bondBetween(f1, '본인', '부');
  assert.equal(b1.type, 'close');
  assert.match(b1.label, /사이 좋음/);
  assert.match(b1.label, /주 2회 통화/);

  const f2 = P.parse('본인(남, 14)과 어머니는 일주일에 한 번 만난다.', NOW);
  assert.equal(bondBetween(f2, '본인', '모'), null);
  assert.match(byName(f2, '모').note, /주 1회 만남/);

  const f3 = P.parse('본인(남, 22)은 형과 명절에만 만난다.', NOW);
  assert.match(byName(f3, '형').note, /명절에만/);

  const f4 = P.parse('본인(여, 18)은 어머니와 가끔 연락하고 지낸다.', NOW);
  assert.match(byName(f4, '모').note, /가끔 연락/);
});

/* 52. 시점 메모 */
test('52 시점 메모: 초등학생·중학생 때, 2020년, 어릴 때, 재작년·작년을 관계 라벨·메모에 보존', () => {
  const t1 = P.parse('본인(남, 15)은 초등학생 때 가출한 경험이 있다.', NOW);
  assert.match(byName(t1, '본인').note, /초등학생 때 가출/);
  const t1b = P.parse('본인(남, 17)은 중학생 때 가출한 적이 있다.', NOW);
  assert.match(byName(t1b, '본인').note, /중학생 때 가출/);

  const t2 = P.parse('부(50)와 모(48)는 2020년에 이혼했다.', NOW);
  assert.equal(unionBetween(t2, '부', '모').label, '이혼 2020');

  const t3 = P.parse('본인(여, 12)은 어릴 때 부모가 이혼했고 재작년에 아버지가 돌아가셨다.', NOW);
  assert.equal(unionBetween(t3, '부', '모').label, '어릴 때 이혼');
  assert.equal(byName(t3, '부').deceased, true);
  assert.match(byName(t3, '부').note, /2024년 별세/);

  const t4 = P.parse('형(20)은 작년에 입원한 적이 있다.', NOW);
  assert.match(byName(t4, '형').note, /2025년 입원/);

  const t5 = P.parse('부모는 재작년에 별거를 시작했다', NOW);
  assert.equal(unionBetween(t5, '부', '모').type, 'separated');
  assert.equal(unionBetween(t5, '부', '모').label, '별거 2024');
});

/* 53. 형제·자매 — 한 명씩·복수 언급·수량 */
test('53 형제·자매: 형·누나·남동생·여동생 한 명씩, 오빠·언니 복수 수량은 추가 노드로', () => {
  const s1 = P.parse('부(50)와 모(48)의 자녀인 본인(남, 14)은 위로 형 한 명, 누나 한 명, 아래로 남동생 한 명, 여동생 한 명이 있다.', NOW);
  assert.deepEqual(s1.people.map((p) => p.name).sort(), ['누나', '남동생', '모', '부', '본인', '여동생', '형'].sort());
  const u1 = unionBetween(s1, '부', '모');
  assert.deepEqual(childrenNames(s1, u1).sort(), ['누나', '남동생', '본인', '여동생', '형'].sort());
  assert.equal(byName(s1, '누나').sex, 'female');
  assert.equal(byName(s1, '형').sex, 'male');

  const s2 = P.parse('부(50)와 모(48)의 막내인 본인(여, 11)은 위로 오빠 두 명, 언니 한 명이 있다.', NOW);
  assert.equal(s2.people.length, 6);
  const extra = byName(s2, '오빠 2');
  assert.ok(extra, '오빠 두 명 → 추가 노드');
  assert.equal(extra.sex, 'male');
  const u2 = unionBetween(s2, '부', '모');
  assert.equal(childrenNames(s2, u2).length, 4);
  assert.deepEqual(childrenNames(s2, u2).sort(), ['본인', '언니', '오빠', '오빠 2'].sort());
});

/* 54. 거주 상태 */
test('54 거주 상태: 함께 살고·같이 지냄·따로 삶·비동거·주양육', () => {
  const g1 = P.parse('어머니(44)와 함께 살고 아버지는 따로 산다.', NOW);
  assert.equal(byName(g1, '모').cohabit, true);
  assert.equal(byName(g1, '모').caregiver, true);
  assert.equal(byName(g1, '부').cohabit, false);
  assert.match(byName(g1, '부').note, /따로 삶/);

  const g2 = P.parse('본인(남, 15)은 아버지는 따로 살고 어머니와 같이 지낸다.', NOW);
  assert.equal(byName(g2, '부').cohabit, false);
  assert.match(byName(g2, '부').note, /따로 삶/);
  assert.equal(byName(g2, '모').cohabit, true);
  assert.equal(byName(g2, '본인').cohabit, true);
  assert.equal(byName(g2, '모').caregiver, true);

  const g3 = P.parse('조부(75)와 조모(73)는 본인(남, 10)과 함께 살고 있다.', NOW);
  assert.equal(byName(g3, '조부').cohabit, true);
  assert.equal(byName(g3, '조모').cohabit, true);
  assert.equal(byName(g3, '본인').cohabit, true);
  assert.equal(g3.householdName, '본인 · 조부 · 조모 가구');

  const g4 = P.parse('아버지(45)는 비동거 상태이고 어머니(43)가 본인(남, 13)을 주양육하고 있다.', NOW);
  assert.equal(byName(g4, '부').cohabit, false);
  assert.match(byName(g4, '부').note, /비동거/);
  assert.doesNotMatch(byName(g4, '부').note, /^동거/);
  assert.equal(byName(g4, '모').caregiver, true);
  assert.equal(g4.householdName, '본인 · 모 가구');
});

/* 55. 생존 상태 */
test('55 생존 상태: 돌아가심·별세·작고·사망 → 사망 표시, 고인은 양육·동거에서 제외', () => {
  const h1 = P.parse('아버지(55)는 5년 전에 돌아가셨고, 어머니(52)가 본인(남, 15)과 남동생(12)을 키우고 있다.', NOW);
  assert.equal(byName(h1, '부').deceased, true);
  assert.equal(byName(h1, '부').caregiver, false);
  assert.equal(byName(h1, '모').caregiver, true);
  assert.deepEqual(childrenNames(h1, unionBetween(h1, '부', '모')).sort(), ['남동생', '본인'].sort());

  const h2 = P.parse('조부(80)는 별세하셨다', NOW);
  assert.equal(byName(h2, '조부').deceased, true);
  const h3 = P.parse('조모(78)는 작고하셨다', NOW);
  assert.equal(byName(h3, '조모').deceased, true);
});

/* 56. 생태도 자원 확장 + 방향 */
test('56 생태도 자원 확장: 담임선생님·드림스타트·복지관·정신건강의학과·보호관찰소·법원·경찰·교회·주민센터·친척', () => {
  const m = P.parse('본인(남, 14)은 학교 선생님과 담임선생님의 도움을 받는다. 지역아동센터와 드림스타트와 복지관을 이용하고 있다. 정신건강의학과 병원에 다니고 있으며, 보호관찰소와 법원과 경찰이 부담이 된다. 교회와 주민센터와 친척의 지지가 있다.', NOW);
  assert.equal(m.resources.length, 13);
  assert.equal(res(m, '학교').tie, 'strong');
  assert.equal(res(m, '담임선생님').category, 'education');
  assert.equal(res(m, '담임선생님').tie, 'strong');
  assert.equal(res(m, '지역아동센터').tie, 'moderate');
  assert.equal(res(m, '드림스타트').category, 'community');
  assert.equal(res(m, '드림스타트').tie, 'moderate');
  assert.equal(res(m, '복지관').tie, 'moderate');
  assert.equal(res(m, '정신건강의학과').category, 'mental-health');
  assert.equal(res(m, '정신건강의학과').tie, 'moderate');
  assert.equal(res(m, '병원').category, 'health');
  assert.equal(res(m, '보호관찰소').category, 'legal');
  assert.equal(res(m, '보호관찰소').tie, 'stressful');
  assert.equal(res(m, '법원').tie, 'stressful');
  assert.equal(res(m, '경찰').tie, 'stressful');
  assert.equal(res(m, '교회').tie, 'strong');
  assert.equal(res(m, '주민센터').category, 'government');
  assert.equal(res(m, '주민센터').tie, 'strong');
  assert.equal(res(m, '친척').tie, 'strong');
});

/* 57. 담임선생님·상담센터·지자체(시청) */
test('57 상담센터·지자체(시청) 자원: 상담센터는 정신건강, 시청은 지자체(행정)로 분류', () => {
  const m = P.parse('본인(여, 12)은 담임선생님과 상담센터 선생님의 도움을 받고, 시청과 주민센터의 지원을 받는다.', NOW);
  assert.equal(res(m, '담임선생님').tie, 'strong');
  assert.equal(res(m, '상담센터').category, 'mental-health');
  assert.equal(res(m, '상담센터').tie, 'strong');
  assert.equal(res(m, '지자체').category, 'government');
  assert.equal(res(m, '지자체').tie, 'strong');
  assert.equal(res(m, '주민센터').tie, 'strong');
});

/* 58. 조손가정 + 친·외 구체적 조부모 */
test('58 조손가정: 친할머니·외할머니를 구분해 임시 조모 없이 주양육·동거로', () => {
  const j1 = P.parse('조손가정으로 친할머니(72)와 함께 살고 있는 본인(남, 11)', NOW);
  assert.equal(j1.people.length, 2);
  assert.ok(byName(j1, '조모'));
  assert.equal(byName(j1, '외조모'), undefined);
  assert.equal(byName(j1, '조모').caregiver, true);
  assert.equal(byName(j1, '조모').cohabit, true);
  assert.match(byName(j1, '조모').note, /조손가정/);
  assert.equal(j1.householdName, '본인 · 조모 가구');

  const j2 = P.parse('조손가정 외할머니(70)와 단둘이 살며 외할아버지는 돌아가심', NOW);
  assert.equal(j2.people.length, 3);
  assert.ok(byName(j2, '외조모'));
  assert.equal(byName(j2, '조모'), undefined);
  assert.equal(byName(j2, '외조모').caregiver, true);
  assert.equal(byName(j2, '외조모').cohabit, true);
  assert.equal(byName(j2, '외조부').deceased, true);
  assert.equal(byName(j2, '외조부').caregiver, false);
  assert.equal(j2.householdName, '본인 · 외조모 가구');
});

/* 59. 한부모 가정 + 실제 부모 — 임시 노드 억제 유지 */
test('59 한부모 가정: 실제 부모와 함께면 임시 한부모 노드 없이 동거 부모를 주양육으로', () => {
  const m = P.parse('한부모 가정으로 어머니(40)와 생활하며 아버지는 따로 산다', NOW);
  assert.equal(m.people.length, 3);
  assert.equal(byName(m, '한부모'), undefined);
  assert.equal(byName(m, '모').caregiver, true);
  assert.equal(byName(m, '모').cohabit, true);
  assert.equal(byName(m, '부').cohabit, false);
  assert.match(byName(m, '부').note, /따로 삶/);
  assert.equal(m.householdName, '본인 · 모 가구');
});

/* 60. 여러 범주가 한 문장에 섞인 현장 기록 */
test('60 복합 현장 기록: 재혼·사실혼·단절·친밀·빈도·자원이 한 문단에서 함께 동작', () => {
  const m = P.parse('본인(여, 16)은 어머니(44)와 함께 살고 있으며 아버지는 연락이 끊겼다. 아버지는 형(19)과 한 달에 한 번씩 만나서 사이가 좋다. 어머니는 지역아동센터에서 도움을 받고 있고, 본인은 학교와 교회를 다닌다.', NOW);
  assert.equal(byName(m, '본인').index, true);
  assert.equal(byName(m, '모').cohabit, true);
  assert.equal(byName(m, '모').caregiver, true);
  assert.equal(bondBetween(m, '본인', '부').type, 'cutoff');
  const bf = bondBetween(m, '형', '부');
  assert.ok(bf, '형–부 친밀 관계');
  assert.equal(bf.type, 'close');
  assert.match(bf.label, /사이 좋음/);
  assert.match(bf.label, /월 1회 만남/);
  assert.equal(res(m, '지역아동센터').tie, 'strong');
  assert.equal(res(m, '학교').category, 'education');
  assert.equal(res(m, '교회').category, 'religion');
});

console.log('\n말로 그리는 가계도 · 생태도 — parser.js 테스트');
console.log(results.join('\n'));
console.log('\n결과: ' + passed + '개 통과 / ' + failed + '개 실패 (전체 ' + (passed + failed) + '개)\n');
if (failed > 0) process.exit(1);
