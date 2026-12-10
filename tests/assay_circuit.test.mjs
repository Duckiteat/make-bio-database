// 측정법 논리회로 · 가설 검증 사다리 — judicial/assay_circuit.js
//   예시 회로(tests/fixtures/assay_circuit/elisa-sandwich.json, 샌드위치 ELISA)와 합성 회로로:
//   조각 조합 · 상호작용 · 판독 조각 재사용 · 사다리 0–4 · 기기 오차 · 가르지 못하는 대조군 · 이름 없는 대안 · 미설명
//   · 사실(LIMS) 고정 · 관찰 철회 · 등록 밖 관찰 · 엔진에 넘길 축 · 탐색 상한
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const A = req('../judicial/assay_circuit.js');
const FX = JSON.parse(readFileSync(new URL('./fixtures/assay_circuit/elisa-sandwich.json', import.meta.url), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const circuit = (fx = FX) => A.compose(fx.pieces, fx.interactions);
const obs = (condition, present, state = 'readout:abs_high') => ({ condition, state, present });
// 모든 대조군을 등록대로 본 경우 — 공시험 · 기질만 · 기준 파장은 없음, 차단 시약을 넣어도 신호 있음
const FULL = [obs('blank', false), obs('substrate_blank', false), obs('reference_read', false, 'readout:ref_high'), obs('heterophile_blocker', true)];
const run = (extra = {}, fx = FX) => A.judge(circuit(fx), Object.assign({ conditions: fx.conditions, main: fx.main, prereg: fx.prereg }, extra));
const left = (r) => r.remaining.map((x) => x.assumes.join(' + '));

test('조합 — 조각의 대안을 물려받고, 상호작용은 나열한 조각이 모두 있을 때만 들어간다', () => {
  const c = circuit();
  assert.deepEqual(c.pieces, ['capture', 'binding', 'wash', 'enzyme_color', 'absorbance_readout']);
  assert.equal(c.assumables.length, 5);
  assert.equal(c.assumables.find((a) => a.state === 'well:optical_artifact').from, 'absorbance_readout');
  const P = [{ id: 'p', rules: [{ id: 'r1', on: ['x'], emits: ['y'] }] }, { id: 'q', rules: [{ id: 'r2', on: ['y'], emits: ['z'] }] }];
  const X = [{ id: 'pq', pieces: ['p', 'q'], rules: [{ id: 'rx', on: ['x', 'k'], emits: ['z'] }], assumables: [{ state: 'k', role: 'alternative', carrier: 's', mechanism: '둘이 만날 때만' }] }];
  const both = A.compose(P, X), one = A.compose(P.slice(0, 1), X);
  assert.deepEqual(both.interactions.included, ['pq']);
  assert.ok(both.assumables.some((a) => a.state === 'k'));
  assert.deepEqual(one.interactions.skipped, [{ id: 'pq', missing: ['q'] }]);
  assert.ok(!one.assumables.some((a) => a.state === 'k'), '목록 합집합에는 없던 대안 — 조각이 모두 있을 때만');
  assert.throws(() => A.compose([P[0], P[0]]), /겹침/);
  assert.throws(() => A.compose([{ id: 'z', assumables: [{ state: 's', role: 'maybe', carrier: 'x' }] }]), /role/);
});

test('재사용 — 흡광 판독 조각을 다른 측정법에 끼우면 광학 간섭 대안이 따라온다', () => {
  const readout = FX.pieces.find((p) => p.id === 'absorbance_readout');
  const other = { id: 'enzyme_rate', rules: [{ id: 'rxn', on: ['sample:analyte', 'step:reaction'], emits: ['well:chromophore'] }], assumables: [{ state: 'sample:analyte', role: 'hypothesis', carrier: 'sample', mechanism: '효소 반응' }] };
  const c = A.compose([other, readout]);
  const r = A.judge(c, {
    conditions: [{ id: 'w', given: ['step:reaction'], carriers: ['sample', 'read_wells'] }],
    main: { condition: 'w', state: 'readout:abs_high', value: 0.9, blank: 0.1, sd: 0.02 },
    prereg: { hypothesis: ['sample:analyte'], alternatives: ['well:optical_artifact'], conditions: [] },
  });
  assert.equal(r.rung, 2);
  assert.deepEqual(left(r), ['sample:analyte', 'well:optical_artifact']);
});

test('0 등록 — 사전 등록이 없으면 판정의 바닥이 없다', () => {
  const r = run({ prereg: null });
  assert.equal(r.rung, 0);
  assert.equal(r.verdict, 'not_registered');
});

test('1 신호 — 기기 오차가 판정을 바꾼다 (같은 값, sd 만 다름)', () => {
  assert.equal(run().rung, 2);
  const noisy = run({ main: Object.assign({}, FX.main, { sd: 0.5 }) });
  assert.equal(noisy.verdict, 'no_signal');
  assert.equal(noisy.rung, 0);
  const bare = run({ main: { condition: 'sample_well', state: 'readout:abs_high', value: 1.2 } });
  assert.equal(bare.verdict, 'no_instrument_error');
});

test('2 후보 여럿 — 주 관찰만으로는 다섯 원인 모두 남고, 가르는 대조군을 제안한다', () => {
  const r = run();
  assert.equal(r.rung, 2);
  assert.equal(r.verdict, 'indistinguishable');
  assert.deepEqual(left(r), ['process:wash_insufficient', 'reagent:substrate_degraded', 'sample:analyte', 'sample:heterophilic_ab', 'well:optical_artifact']);
  const sug = r.suggestions.map((s) => s.condition);
  for (const c of ['blank', 'substrate_blank', 'reference_read', 'heterophile_blocker']) assert.ok(sug.includes(c), c);
  const nc = r.suggestions.find((s) => s.condition === 'no_capture');
  assert.equal(nc.predicts['sample:analyte'], nc.predicts['sample:heterophilic_ab'], '포획항체 없는 웰은 가설과 이종친화항체를 가르지 못한다');
  assert.equal(r.suggestions[0].splits, 2);
});

test('가르지 못하는 대조군 — 포획항체 없는 웰이 깨끗해도 이종친화항체 다리는 남는다', () => {
  const r = run({ observations: [obs('blank', false), obs('substrate_blank', false), obs('reference_read', false, 'readout:ref_high'), obs('no_capture', false)] });
  assert.equal(r.rung, 2);
  assert.deepEqual(left(r), ['sample:analyte', 'sample:heterophilic_ab']);
  assert.equal(r.suggestions[0].condition, 'heterophile_blocker');
});

test('3 좁힘 → 4 범위가 명시된 지지 — 위험한 예측이 등록대로 맞을 때만', () => {
  const r = run({ observations: FULL });
  assert.equal(r.rung, 4);
  assert.equal(r.verdict, 'supported_in_scope');
  assert.deepEqual(left(r), ['sample:analyte']);
  assert.equal(r.scope.alternatives.length, 4);
  assert.match(r.scope.note, /목록 밖/);
  const noRisky = clone(FX); delete noRisky.prereg.risky;
  const r3 = run({ observations: FULL }, noRisky);
  assert.equal(r3.rung, 3);
  assert.match(r3.why, /충분조건이 아니다/);
  const wrong = clone(FX); wrong.prereg.risky.present = false;
  assert.equal(run({ observations: FULL }, wrong).rung, 3);
  const missing = run({ observations: FULL.slice(0, 3).concat([obs('no_capture', false)]) });
  assert.equal(missing.rung, 2, '차단 시약 관찰이 없으면 이종친화항체가 남는다');
});

test('이름 없는 대안 — 남으면 보류', () => {
  const fx = clone(FX);
  delete fx.pieces.find((p) => p.id === 'binding').assumables[1].mechanism;
  const r = run({}, fx);
  assert.equal(r.verdict, 'hold_unnamed');
  assert.ok(r.scope.alternatives.some((s) => s.startsWith('(이름 없음')));
  // 대조군으로 이름 없는 대안이 빠지면 보류가 풀린다
  assert.equal(run({ observations: FULL }, fx).rung, 4);
});

test('미설명 — 사실(LIMS)이 광학 간섭을 배제했는데 기준 파장도 높으면 어떤 조합도 재현 못 함', () => {
  const r = run({ observations: [obs('reference_read', true, 'readout:ref_high')], facts: { 'well:optical_artifact': false } });
  assert.equal(r.verdict, 'unexplained');
  assert.equal(r.remaining.length, 0);
});

test('사실 고정 — 세척 기록이 정상이면 세척 부족 조합은 열거하지 않는다', () => {
  const r = run({ facts: { 'process:wash_insufficient': false } });
  assert.equal(r.remaining.length, 4);
  assert.ok(!left(r).includes('process:wash_insufficient'));
  assert.throws(() => run({ facts: { 'no:such': true } }), /가정이 아님/);
});

test('철회 — 공시험 관찰을 빼면 세척 부족이 되살아나 사다리가 내려간다', () => {
  const r = run({ observations: FULL.slice(1) });
  assert.equal(r.rung, 2);
  assert.deepEqual(left(r), ['process:wash_insufficient', 'sample:analyte']);
});

test('등록 밖 관찰 — 판정에 쓰지 않고 탐색으로만 보인다', () => {
  const fx = clone(FX); fx.prereg.conditions = fx.prereg.conditions.filter((c) => c !== 'heterophile_blocker');
  const r = run({ observations: FULL }, fx);
  assert.deepEqual(r.exploratory, ['heterophile_blocker']);
  assert.equal(r.rung, 2);
});

test('엔진에 넘길 축 — 설명 상태 · 가정별 상태(배제 · 남음 · 필요) · 위험한 예측, 판정과 따로', () => {
  const r = run({ observations: FULL });
  assert.equal(r.explanation, 'explained');
  assert.deepEqual(r.alternatives['process:wash_insufficient'], { status: 'excluded', needed: false });
  assert.deepEqual(r.alternatives['sample:heterophilic_ab'], { status: 'open', needed: false }, '단조 논리는 함께 작용하지 않음을 증명하지 못한다');
  assert.deepEqual(r.risky, { condition: 'heterophile_blocker', observed: true, matched: true });
  const u = run({ observations: [obs('reference_read', true, 'readout:ref_high')], facts: { 'well:optical_artifact': false } });
  assert.equal(u.explanation, 'unexplained');
  assert.equal(u.alternatives['sample:analyte'].status, 'open');
  assert.equal(run().risky.observed, false);
  assert.equal(A.CLAIM_RUNG, undefined, '선형 주장 층은 판정 경로에서 빠짐');
});

test('탐색 상한 — 열린 가정이 상한을 넘으면 판정하지 않는다', () => {
  const as = Array.from({ length: A.MAX_ASSUMABLES + 1 }, (_, i) => ({ state: `a${i}`, role: i ? 'alternative' : 'hypothesis', carrier: 'c', mechanism: `m${i}` }));
  const c = A.compose([{ id: 'p', rules: as.map((a, i) => ({ id: `r${i}`, on: [a.state], emits: ['out'] })), assumables: as }]);
  const r = A.judge(c, { conditions: [{ id: 'w', given: [], carriers: ['c'] }], main: { condition: 'w', state: 'out', present: true }, prereg: { hypothesis: ['a0'], alternatives: [], conditions: [] } });
  assert.equal(r.verdict, 'undetermined');
});
