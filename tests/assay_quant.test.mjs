// 측정법 정량 층 — judicial/assay_quant.js
//   예시 표준곡선(tests/fixtures/assay_circuit/elisa-standard-curve.json)과 합성 곡선으로:
//   4PL 맞춤 · 역산 · 검출 한계 · 정량 범위(외삽 금지) · 점근선 · 곡선 불합격 · 기기 오차 없음 · 감소 곡선 · 불확도가 점근선에서 커짐
//   · 논리회로 사다리 칸으로 이름 붙이기(겉보기 농도 ↔ 분석물 농도)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const Q = req('../judicial/assay_quant.js'), C = req('../judicial/assay_circuit.js');
const load = (f) => JSON.parse(readFileSync(new URL(`./fixtures/assay_circuit/${f}`, import.meta.url), 'utf8'));
const FX = load('elisa-standard-curve.json'), CIR = load('elisa-sandwich.json');
const clone = (x) => JSON.parse(JSON.stringify(x));
const near = (x, y, rel, msg) => assert.ok(Math.abs(x - y) <= rel * Math.abs(y), `${msg}: ${x} vs ${y}`);

test('맞춤 — 흔들림 있는 표준에서 곡선 모수를 되찾는다', () => {
  const { params: p, r2 } = Q.fitCurve(FX.standards);
  near(p.a, 0.08, 0.02, 'a'); near(p.b, 1.3, 0.03, 'b'); near(p.c, 120, 0.03, 'c'); near(p.d, 2.8, 0.02, 'd');
  assert.ok(r2 > 0.999);
  assert.throws(() => Q.fitCurve(FX.standards.slice(0, 4)), /다섯/);
});

test('역산 — 곡선 위의 점은 제 농도로 돌아온다', () => {
  const p = { a: 0.08, b: 1.3, c: 120, d: 2.8 };
  for (const x of [5, 50, 120, 700]) near(Q.inv4(p, Q.f4(p, x)), x, 1e-9, `x=${x}`);
  assert.equal(Q.inv4(p, 2.9), null, '점근선 밖은 역이 없다');
});

test('판정 다섯 — 정량 · 정량 하한 아래 · 검출 안 됨 · 범위 위 · 점근선 밖', () => {
  const cal = Q.calibrate(FX);
  assert.equal(cal.curve_ok, true);
  assert.equal(cal.lloq, 7.8); assert.equal(cal.uloq, 1000);
  const v = (k) => Q.quantify(cal, FX.samples[k]);
  const main = v('main');
  assert.equal(main.verdict, 'quantified');
  near(main.conc, 91.2, 0.02, '주 시료 농도');
  assert.ok(main.conc_sd > 0 && main.cv < 0.05);
  assert.equal(v('low').verdict, 'below_lloq');
  assert.equal(v('trace').verdict, 'below_lod');
  assert.equal(v('high').verdict, 'above_uloq');
  assert.ok(v('high').conc > 1000, '숫자는 계산되지만 보고 판정은 범위 위 — 외삽하지 않음');
  const over = v('over');
  assert.equal(over.verdict, 'above_uloq');
  assert.equal(over.conc, undefined);
});

test('불확도 — 같은 신호 sd 라도 점근선 가까이에서 농도 불확도가 커진다', () => {
  const cal = Q.calibrate(FX), p = cal.fit.params;
  const at = (x) => Q.quantify(cal, { values: [Q.f4(p, x)], sd: 0.02 });
  assert.ok(at(900).cv > 3 * at(100).cv);
});

test('기기 오차 — 반복 하나에 sd 가 없으면 농도를 내지 않는다', () => {
  const cal = Q.calibrate(FX);
  assert.equal(Q.quantify(cal, { values: [1.2] }).verdict, 'no_instrument_error');
  assert.equal(Q.quantify(cal, { values: [1.2], sd: 0.02 }).verdict, 'quantified');
});

test('곡선 불합격 — 표준이 기준을 못 넘으면 어떤 시료에도 숫자를 내지 않는다', () => {
  const bad = clone(FX);
  for (const s of bad.standards) if ([31.25, 125, 500].includes(s.conc)) s.values = s.values.map((y) => y * 1.6);
  const cal = Q.calibrate(bad);
  assert.equal(cal.curve_ok, false);
  assert.equal(Q.quantify(cal, FX.samples.main).verdict, 'curve_failed');
  const strict = clone(FX); strict.acceptance.recovery = [0.999, 1.001];
  assert.equal(Q.calibrate(strict).curve_ok, false, '기준이 엄하면 같은 자료도 불합격 — 기준은 명세의 몫');
  const none = clone(FX); delete none.acceptance;
  assert.throws(() => Q.calibrate(none), /기준/);
  const nob = clone(FX); nob.blanks = [0.08];
  assert.throws(() => Q.calibrate(nob), /바탕/);
});

test('감소 곡선(경쟁형) — 같은 식, 검출 한계는 아래 방향', () => {
  const p = { a: 2.5, b: 1.1, c: 40, d: 0.1 };
  const standards = [0, 2, 5, 10, 20, 40, 80, 160, 320].map((x) => ({ conc: x, values: [Q.f4(p, x), Q.f4(p, x) * 1.003] }));
  const cal = Q.calibrate({ standards, blanks: [2.5, 2.48, 2.52, 2.51], acceptance: { recovery: [0.8, 1.2], min_fraction: 0.75 } });
  assert.equal(cal.direction, 'decreasing');
  assert.ok(cal.lod_signal < 2.5);
  const q = Q.quantify(cal, { values: [Q.f4(p, 30)], sd: 0.01 });
  assert.equal(q.verdict, 'quantified');
  near(q.conc, 30, 0.02, '경쟁형 역산');
  assert.equal(Q.quantify(cal, { values: [2.505, 2.499] }).verdict, 'below_lod');
});

test('이름 붙이기 — 논리회로가 원인을 못 가르면 겉보기 농도, 좁혔으면 분석물 농도', () => {
  const q = Q.quantify(Q.calibrate(FX), FX.samples.main);
  const circuit = C.compose(CIR.pieces, CIR.interactions);
  const base = { conditions: CIR.conditions, main: CIR.main, prereg: CIR.prereg };
  const r2 = C.judge(circuit, base);
  const a2 = Q.attribute(q, r2);
  assert.equal(a2.name, 'apparent_concentration');
  assert.equal(a2.remaining.length, 4);
  const full = [
    { condition: 'blank', state: 'readout:abs_high', present: false },
    { condition: 'substrate_blank', state: 'readout:abs_high', present: false },
    { condition: 'reference_read', state: 'readout:ref_high', present: false },
    { condition: 'heterophile_blocker', state: 'readout:abs_high', present: true },
  ];
  const a4 = Q.attribute(q, C.judge(circuit, Object.assign({ observations: full }, base)));
  assert.equal(a4.name, 'analyte_concentration');
  assert.match(a4.scope.note, /목록 밖/);
  assert.equal(Q.attribute({ verdict: 'below_lod', why: 'x' }, r2).name, null);
  assert.equal(Q.attribute(q, null).name, 'apparent_concentration', '논리회로 판정이 없으면 0 칸');
});

// 곡선 모수 불확도 — 공분산을 역산 농도로 옮긴 곡선 갈래
const P0 = { a: 0.08, b: 1.3, c: 120, d: 2.8 }, CONCS = [7.8, 15.6, 31.25, 62.5, 125, 250, 500, 1000];
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
const stdSet = (r, sd, reps) => [0, ...CONCS].map((x) => ({ conc: x, values: Array.from({ length: reps }, () => Q.f4(P0, x) + (r ? sd * gauss(r) : 0)) }));
const ACC = { recovery: [0.5, 1.5], min_fraction: 0.5 }, BL = [0.079, 0.083, 0.077, 0.081];

test('곡선 갈래 — 총 불확도 = 신호 갈래와 곡선 갈래의 제곱합, 흔들림 없는 표준이면 곡선 갈래 ≈ 0', () => {
  const q = Q.quantify(Q.calibrate(FX), FX.samples.main);
  assert.ok(q.conc_sd_curve > 0);
  near(q.conc_sd, Math.hypot(q.conc_sd_signal, q.conc_sd_curve), 1e-12, '제곱합');
  assert.match(q.why, /곡선/);
  const clean = Q.quantify(Q.calibrate({ standards: stdSet(null, 0, 2), blanks: BL, acceptance: ACC }), { values: [Q.f4(P0, 100)], sd: 0.02 });
  assert.ok(clean.conc_sd_curve < 1e-3 * clean.conc_sd_signal, `흔들림 없는 표준: ${clean.conc_sd_curve}`);
});

test('곡선 갈래 — 표준이 흩어질수록 · 반복이 적을수록 커진다', () => {
  const at = (sd, reps) => Q.quantify(Q.calibrate({ standards: stdSet(rng(7), sd, reps), blanks: BL, acceptance: ACC }), { values: [Q.f4(P0, 100)], sd: 0.02 }).conc_sd_curve;
  assert.ok(at(0.04, 2) > 2 * at(0.01, 2), '흩어짐');
  assert.ok(at(0.02, 1) > at(0.02, 6), '반복 수');
});

test('곡선 갈래 — 표준을 다시 뽑아 맞춘 실제 퍼짐과 맞는다 (몬테카를로 대조)', () => {
  const r = rng(42), sd = 0.03, reps = 2, y = Q.f4(P0, 100);
  const pred = Q.quantify(Q.calibrate({ standards: stdSet(rng(1), sd, reps), blanks: BL, acceptance: ACC }), { values: [y], sd: 0.02 }).conc_sd_curve;
  const xs = [];
  for (let i = 0; i < 300; i++) { const fit = Q.fitCurve(stdSet(r, sd, reps)); const x = Q.inv4(fit.params, y); if (x !== null) xs.push(x); }
  const m = xs.reduce((s, x) => s + x, 0) / xs.length, emp = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
  near(pred, emp, 0.35, '예측 곡선 갈래 vs 실제 퍼짐');
});
