// 근거 및 주장 판정 엔진 — judicial/claim_graph.js
//   ① 실험과 무관한 최소 명세로 엔진 규칙을: 명세 검사 · 관계 유형 여섯 · 존재와 충분성 · 판정 우선순위와 이유 보존
//      · 무효화 둘(증거 / 관계) · 범위 제한(원래 ↔ 좁힌 주장) · 화살표 독립 · AND / OR 경로 · 순환 거부 · 철회는 의존한 것만
//   ② 기술설계서 06-01 v0.1 ELISA 명세(tests/fixtures/assay_circuit/elisa-claims-v0.1.json)에 논리회로 · 정량 층 결과를 넣어
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const G = req('../judicial/claim_graph.js'), C = req('../judicial/assay_circuit.js'), Q = req('../judicial/assay_quant.js');
const load = (f) => JSON.parse(readFileSync(new URL(`./fixtures/assay_circuit/${f}`, import.meta.url), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const kinds = (x) => x.reasons.map((r) => r.kind);

// ── ① 최소 명세 (흡광 스펙트럼으로 물질을 확인하는 가상의 기초 실험 — ELISA 와 무관)
const MINI = {
  vocab: { effects: ['produce', 'shift'] },
  claims: [{ id: 'peak', statement: '피크가 있다' }, { id: 'identity', statement: '물질 X 다' }, { id: 'pure', statement: '순도가 충분하다' },
    { id: 'identity_r', statement: '시험한 용매에서 물질 X 다', restricts: 'identity' }],
  criteria: [{ id: 'k_cal', label: '파장 교정' }, { id: 'k_blank', label: '용매 기준선' }],
  evidence: [{ id: 'e_scan', label: '스캔' }, { id: 'e_ref', label: '표준품 스펙트럼 일치' }, { id: 'e_hplc', label: '크로마토그래피 단일 피크' },
    { id: 'e_solvent', label: '용매 하나만 시험' }, { id: 'e_impurity', label: '불순물 피크' }, { id: 'e_lamp', label: '램프 이상 기록' }],
  alternatives: [{ id: 'a_solvent', label: '용매 흡수', effects: ['produce', 'shift'] }, { id: 'a_other', label: '다른 물질', effects: ['produce'] }],
  arrows: [{ id: 'x_peak_id', from: ['peak'], to: 'identity' }, { id: 'x_id_pure', from: ['identity'], to: 'pure' }, { id: 'x_hplc_pure', from: ['peak'], to: 'pure' }],
  relations: [
    { id: 'r1', type: 'requires', from: 'k_cal', to: 'peak' },
    { id: 'r2', type: 'supports', from: 'e_scan', to: 'peak' },
    { id: 'r3', type: 'supports', from: 'e_ref', to: 'x_peak_id' },
    { id: 'r4', type: 'supports', from: 'e_ref', to: 'identity' },
    { id: 'r5', type: 'supports', from: 'e_hplc', to: 'x_hplc_pure' },
    { id: 'r6', type: 'supports', from: 'e_ref', to: 'x_id_pure' },
    { id: 'r7', type: 'discriminates', from: 'e_ref', to: 'a_other', sets: 'excluded' },
    { id: 'r8', type: 'limits', from: 'e_solvent', to: 'identity', scope: '시험한 용매만', original: 'excluded', restricted: 'identity_r' },
    { id: 'r9', type: 'supports', from: 'e_ref', to: 'identity_r' },
    { id: 'r10', type: 'opposes', from: 'e_impurity', to: 'pure' },
    { id: 'r11', type: 'supports', from: 'e_hplc', to: 'pure' },
    { id: 'r12', type: 'defeats', from: 'e_lamp', to: 'e_scan' },
    { id: 'r13', type: 'defeats', from: 'k_blank', to: 'r4', when: 'unmet' },
  ],
  impacts: [{ alternative: 'a_other', target: 'identity', mode: 'blocks' }, { alternative: 'a_solvent', target: 'pure', mode: 'blocks' }],
  sufficiency: { peak: 'e_scan', identity: 'e_ref', identity_r: 'e_ref', pure: 'e_hplc', x_peak_id: 'e_ref', x_hplc_pure: 'e_hplc', x_id_pure: 'e_ref' },
  derivations: [{ claim: 'identity', combine: 'and', arrows: ['x_peak_id'] }, { claim: 'pure', combine: 'or', arrows: ['x_id_pure', 'x_hplc_pure'] }],
};
const BASE = { criteria: { k_cal: 'met', k_blank: 'met' }, evidence: { e_scan: 'present', e_ref: 'present' } };
const run = (rec, spec = MINI) => G.judge(spec, rec);

test('명세 검사 — 모르는 관계 · 모양 · 효과 · 충분성 · 순환 · 자기 전제는 거부', () => {
  const bad = (f, re) => { const s = clone(MINI); f(s); assert.throws(() => G.index(s), re); };
  bad((s) => s.relations.push({ id: 'z', type: 'causes', from: 'e_scan', to: 'peak' }), /모르는 유형/);
  bad((s) => s.relations.push({ id: 'z', type: 'supports', from: 'k_cal', to: 'peak' }), /모양/);
  bad((s) => s.relations.push({ id: 'z', type: 'discriminates', from: 'e_ref', to: 'peak', sets: 'excluded' }), /모양/);
  bad((s) => { s.alternatives[0].effects = ['glow']; }, /효과/);
  bad((s) => { s.sufficiency.peak = { atLeast: 2 }; }, /충분성/);
  bad((s) => { s.arrows.push({ id: 'x_loop', from: ['identity'], to: 'peak' }); s.derivations.push({ claim: 'peak', combine: 'and', arrows: ['x_loop'] }); }, /순환/);
  bad((s) => s.arrows.push({ id: 'x_self', from: ['peak'], to: 'peak' }), /자기 자신/);
  bad((s) => s.relations.push({ id: 'z', type: 'defeats', from: 'e_impurity', to: 'r12' }), /무효화/);
  assert.doesNotThrow(() => G.index(MINI));
});

test('기준 충족만으로는 지지가 아니다 — 지원 증거가 있어야 하고, 있어도 충분성 식을 따로 본다', () => {
  assert.deepEqual(kinds(run({ criteria: { k_cal: 'met' } }).nodes.peak), ['no_support']);
  assert.equal(run(BASE).nodes.peak.verdict, 'supported');
  const s = clone(MINI); s.sufficiency.peak = { all: ['e_scan', 'e_ref'] }; s.relations.push({ id: 'r_extra', type: 'supports', from: 'e_ref', to: 'peak' });
  const r = run({ criteria: { k_cal: 'met' }, evidence: { e_scan: 'present' } }, s);
  assert.equal(r.nodes.peak.verdict, 'hold');
  assert.ok(kinds(r.nodes.peak).includes('supported_by') && kinds(r.nodes.peak).includes('insufficient'), '있음 ≠ 충분');
  const none = clone(MINI); delete none.sufficiency.peak;
  assert.ok(kinds(run(BASE, none).nodes.peak).includes('no_sufficiency_rule'), '충분성 식이 없으면 개수로 정하지 않고 보류');
});

test('판정 우선순위 — 상충 > 반박 > 분석 미충족 > 보류, 이유는 모두 남는다', () => {
  const r = run({ criteria: { k_cal: 'unmet' }, evidence: { e_scan: 'present', e_hplc: 'present', e_impurity: 'present' } });
  assert.equal(r.nodes.pure.verdict, 'conflict');
  assert.equal(r.nodes.peak.verdict, 'not_assessable');
  const s = clone(MINI); s.relations.find((x) => x.id === 'r10').scope = '저농도 구간';
  const r2 = run({ evidence: { e_hplc: 'present', e_impurity: 'present' } }, s);
  assert.equal(r2.nodes.pure.verdict, 'refuted', '범위가 다르면 상충이 아니라 반박');
  const s3 = clone(MINI); s3.relations.push({ id: 'r_req', type: 'requires', from: 'k_cal', to: 'pure' });
  const r3 = run({ criteria: { k_cal: 'unmet' }, evidence: { e_impurity: 'present' } }, s3);
  assert.equal(r3.nodes.pure.verdict, 'refuted');
  for (const k of ['requires_unmet', 'opposed_by', 'no_support', 'alternative_blocks']) assert.ok(kinds(r3.nodes.pure).includes(k), k);
});

test('무효화 둘 — 증거 자체의 무효화 ↔ 증거가 주장에 닿는 관계 하나의 무효화', () => {
  const ev = run({ criteria: { k_cal: 'met' }, evidence: { e_scan: 'present', e_lamp: 'present' } });
  assert.equal(ev.evidence.e_scan.validity, 'defeated');
  assert.equal(ev.nodes.peak.verdict, 'hold');
  const rel = run(Object.assign(clone(BASE), { criteria: { k_cal: 'met', k_blank: 'unmet' } }));
  assert.equal(rel.evidence.e_ref.validity, 'valid', '증거는 유효');
  assert.equal(rel.relations.r4.active, false);
  assert.equal(rel.nodes.identity.verdict, 'hold', 'r4 만 끊김');
  assert.equal(rel.arrows.x_peak_id.verdict, 'supported', '같은 증거의 다른 관계는 그대로');
  assert.equal(rel.nodes.identity_r.verdict, 'supported');
});

test('범위 제한 — 원래 주장과 좁힌 주장을 따로 판정, 좁힌 주장의 지지를 원래 주장으로 올리지 않는다', () => {
  const r = run({ criteria: { k_cal: 'met' }, evidence: { e_scan: 'present', e_ref: 'present', e_solvent: 'present' } });
  assert.equal(r.nodes.identity_r.verdict, 'supported');
  assert.equal(r.nodes.identity.verdict, 'hold');
  assert.deepEqual(r.nodes.identity.reasons.find((x) => x.kind === 'scope_limited'), { kind: 'scope_limited', ref: 'e_solvent', scope: '시험한 용매만', restricted: 'identity_r' });
  assert.equal(run(BASE).nodes.identity.verdict, 'supported', '제한이 없으면 원래 주장');
});

test('경쟁 설명 — 남아 있어도 닿지 않는 주장은 그대로, 닿는 방식(차단 · 제한)은 명세가 정한다', () => {
  const r = run(Object.assign(clone(BASE), { alternatives: { a_solvent: 'open' } }));
  assert.equal(r.alternatives.a_solvent.status, 'open');
  assert.equal(r.nodes.peak.verdict, 'supported', 'a_solvent 는 peak 에 닿지 않음');
  assert.equal(r.alternatives.a_other.status, 'excluded');
  const s = clone(MINI); s.impacts[1].mode = 'limits';
  const r2 = run({ evidence: { e_hplc: 'present' }, alternatives: { a_solvent: 'open' } }, s);
  assert.equal(r2.nodes.pure.verdict, 'supported');
  assert.match(r2.nodes.pure.scope[0], /a_solvent 미배제/);
  assert.deepEqual(MINI.alternatives[0].effects, ['produce', 'shift'], '효과 여럿');
});

test('화살표 독립 — 두 노드가 지지여도 화살표 근거가 없으면 사슬은 보류', () => {
  const s = clone(MINI); s.relations = s.relations.filter((x) => x.id !== 'r3');
  const r = run(BASE, s);
  assert.equal(r.nodes.peak.verdict, 'supported');
  assert.equal(r.nodes.identity.verdict, 'supported');
  assert.equal(r.arrows.x_peak_id.verdict, 'hold');
  assert.equal(r.chains.identity.verdict, 'hold');
  assert.equal(r.chains.identity.reasons[0].kind, 'path_unsupported');
  assert.equal(run(BASE).chains.identity.verdict, 'supported');
});

test('AND · OR 경로 — 독립 경로 둘, 결합 조건에 따라 사슬 판정이 갈린다', () => {
  const rec = { criteria: { k_cal: 'met' }, evidence: { e_scan: 'present', e_hplc: 'present' }, alternatives: { a_solvent: 'excluded' } }; // e_ref 없음 → x_id_pure 경로 실패
  const or = run(rec);
  assert.equal(or.chains.pure.verdict, 'supported');
  assert.deepEqual(or.chains.pure.paths.map((p) => p.ok), [false, true]);
  const s = clone(MINI); s.derivations[1].combine = 'and';
  assert.equal(run(rec, s).chains.pure.verdict, 'hold');
});

test('철회 — 의존한 판정만 바뀌고 독립 판정은 그대로', () => {
  const alt = { a_solvent: 'excluded' };
  const before = run(Object.assign(clone(BASE), { alternatives: alt, evidence: { e_scan: 'present', e_ref: 'present', e_hplc: 'present' } }));
  const after = run(Object.assign(clone(BASE), { alternatives: alt, evidence: { e_scan: 'present', e_ref: 'retracted', e_hplc: 'present' } }));
  assert.equal(after.evidence.e_ref.validity, 'retracted');
  assert.equal(after.nodes.identity.verdict, 'hold');
  assert.equal(after.alternatives.a_other.status, 'unexamined', '구분 증거가 철회되면 배제도 풀림');
  for (const id of ['peak', 'pure']) assert.deepEqual(after.nodes[id], before.nodes[id], id);
  assert.equal(after.chains.pure.verdict, 'supported', 'OR 의 다른 경로');
});

test('기준 값 — 합격 구간이 없으면 미확인, 코드가 기본값을 만들지 않는다', () => {
  assert.equal(G.criterion(95, undefined), 'unknown');
  assert.equal(G.criterion(95, { range: [80, 120] }), 'met');
  assert.equal(G.criterion(130, { range: [80, null] }), 'met');
  assert.equal(G.criterion(70, { range: [80, 120] }), 'unmet');
  assert.equal(G.criterion(null, { range: [80, 120] }), 'unknown');
});

// ── ② ELISA 명세 (기술설계서 06-01 v0.1)
const SPEC = load('elisa-claims-v0.1.json'), CIR = load('elisa-sandwich.json'), CURVE = load('elisa-standard-curve.json');
const o = (condition, present, state = 'readout:abs_high') => ({ condition, state, present });
const CONTROLS = [o('blank', false), o('substrate_blank', false), o('reference_read', false, 'readout:ref_high'), o('heterophile_blocker', true)];
// 계산 엔진 → 기록: 논리회로의 가정 상태 · 설명 상태와 정량 층의 결과를 명세의 증거 · 기준 · 경쟁 설명으로 옮긴다
function record({ observations = CONTROLS, facts = {}, curve = CURVE, criteria = {}, evidence = {} } = {}) {
  const cr = C.judge(C.compose(CIR.pieces), { conditions: CIR.conditions, main: CIR.main, prereg: CIR.prereg, observations, facts });
  const cal = Q.calibrate(curve), q = Q.quantify(cal, curve.samples.main);
  const alternatives = {};
  for (const [alt, state] of Object.entries(SPEC.context.circuit_map)) if (cr.alternatives[state]) alternatives[alt] = cr.alternatives[state].status;
  const hasObs = (c) => observations.some((x) => x.condition === c);
  const ev = {
    'E:sample_record': 'present', 'E:od_main': 'present', 'E:calibration_record': 'present', 'E:sample_background': 'present',
    'E:crossreact_panel': 'present', 'E:hrp_control': 'present', 'E:dilution_series': 'present', 'E:spike': 'present', 'E:parallelism': 'present',
  };
  if (hasObs('blank')) ev['E:blank'] = 'present';
  if (hasObs('substrate_blank')) ev['E:substrate_blank'] = 'present';
  if (hasObs('reference_read')) ev['E:ref_read'] = 'present';
  if (cr.explanation === 'explained' && cr.remaining.every((r) => r.with_hypothesis)) ev['E:circuit_target'] = 'present';
  if (cr.risky && cr.risky.observed) ev[cr.risky.matched ? 'E:blocker_equal' : 'E:blocker_lost'] = 'present'; // 같음의 판정은 정량 비교 — 예시 기록
  if (cal.curve_ok) ev['E:curve_ok'] = 'present';
  if (q.verdict === 'quantified') ev['E:quantified'] = 'present';
  const met = ['sample_id', 'wavelength', 'instrument_precision', 'measuring_range', 'stop', 'read_time', 'antibody_pair', 'specificity', 'reference_material', 'dilution_linearity', 'instrument_accuracy'];
  const crit = Object.fromEntries(met.map((k) => [`K:${k}`, 'met']));
  crit['K:standard_curve'] = cal.curve_ok ? 'met' : 'unmet';
  crit['K:quant_range'] = q.verdict === 'quantified' ? 'met' : 'unmet';
  const merged = Object.assign(ev, evidence);
  for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k]; // undefined = 그 증거 없음
  return { circuit: cr, quant: q, rec: { criteria: Object.assign(crit, criteria), evidence: merged, alternatives, explanations: { main_signal: cr.explanation } } };
}
const elisa = (opts) => { const x = record(opts); return Object.assign(G.judge(SPEC, x.rec), { circuit: x.circuit, quant: x.quant }); };

test('ELISA 명세 — 기술설계서 v0.1 을 그대로: 과정 17 · 기준 41 · 주장 C0–C7(+ 좁힌 C3) · 경쟁 설명 15(효과 여럿) · 키트 기준값 없음', () => {
  assert.doesNotThrow(() => G.index(SPEC));
  assert.equal(SPEC.context.processes.length, 17);
  assert.equal(SPEC.criteria.length, 41);
  assert.deepEqual(SPEC.claims.map((c) => c.id), ['C0', 'C1', 'C2', 'C3', 'C3r', 'C4', 'C5', 'C6', 'C7']);
  assert.equal(SPEC.alternatives.length, 15);
  assert.ok(SPEC.alternatives.find((a) => a.id === 'A:matrix').effects.length === 3);
  assert.deepEqual(SPEC.alternatives.find((a) => a.id === 'A:position_bias').effects, ['systematic'], '위치 편향을 무작위로 묶지 않음');
  assert.ok(!/"(range|recovery|min_fraction)"/.test(JSON.stringify(SPEC)), '합격 기준값 없음');
});

test('ELISA 전부 갖춤 — C0–C2 지지 · C3 은 범위 제한으로 보류, 좁힌 C3r 지지 · C4 노드 지지지만 사슬은 C3 때문에 보류 · C5–C7 보류', () => {
  const r = elisa();
  for (const c of ['C0', 'C1', 'C2', 'C3r', 'C4']) assert.equal(r.nodes[c].verdict, 'supported', c);
  assert.equal(r.nodes.C3.verdict, 'hold');
  assert.deepEqual(kinds(r.nodes.C3).filter((k) => k !== 'supported_by'), ['alternative_blocks', 'scope_limited']);
  assert.equal(r.nodes.C3.reasons.find((x) => x.kind === 'alternative_blocks').ref, 'A:cross_reaction');
  assert.equal(r.alternatives['A:heterophilic'].status, 'excluded', '차단 시약에서 신호가 같음 → 정량 비교가 배제');
  assert.equal(r.circuit.alternatives['sample:heterophilic_ab'].status, 'open', '논리회로만으로는 함께 작용을 배제 못 함');
  assert.match(r.nodes.C4.scope.join(' '), /합격 표준/);
  assert.equal(r.arrows.X3.verdict, 'supported');
  assert.equal(r.chains.C4.verdict, 'hold');
  assert.deepEqual(r.chains.C4.reasons[0].premises.find((p) => p.claim === 'C3'), { claim: 'C3', verdict: 'hold' });
  for (const c of ['C5', 'C6', 'C7']) { assert.equal(r.nodes[c].verdict, 'hold', c); assert.ok(kinds(r.nodes[c]).includes('requires_unknown')); }
});

test('ELISA — 경쟁 설명이 남아도 닿지 않는 주장은 그대로 (위치 편향은 C5 에만)', () => {
  const r = elisa();
  assert.equal(r.alternatives['A:position_bias'].status, 'unexamined');
  assert.equal(r.nodes.C4.verdict, 'supported');
  assert.ok(r.nodes.C5.reasons.some((x) => x.kind === 'alternative_blocks' && x.ref === 'A:position_bias'));
});

test('ELISA — 회수율 증거는 있지만 평행성이 없으면 신호 → 농도 화살표가 충분하지 않다', () => {
  const r = elisa({ evidence: { 'E:parallelism': undefined } });
  assert.equal(r.arrows.X3.verdict, 'hold');
  assert.deepEqual(kinds(r.arrows.X3), ['supported_by', 'insufficient']);
});

test('ELISA — 차단 시약에서 신호가 사라지면 이종친화항체 작용 확인, 논리회로 지원과 같은 범위에서 상충', () => {
  const obs = CONTROLS.slice(0, 3).concat([o('heterophile_blocker', false)]);
  const r = elisa({ observations: obs, evidence: { 'E:circuit_target': 'present' } });
  assert.equal(r.alternatives['A:heterophilic'].status, 'confirmed');
  assert.equal(r.nodes.C3.verdict, 'conflict');
  const r2 = elisa({ observations: obs });
  assert.equal(r2.nodes.C3.verdict, 'refuted', '논리회로 지원이 없으면 반박');
});

test('ELISA — 교정 실패는 흡광도 증거를, 측정 시점 이탈은 공시험이 C2 를 지지하는 관계만 끊는다', () => {
  const cal = elisa({ criteria: { 'K:instrument_accuracy': 'unmet' } });
  assert.equal(cal.evidence['E:od_main'].validity, 'defeated');
  assert.equal(cal.nodes.C1.verdict, 'hold');
  assert.equal(cal.nodes.C0.verdict, 'supported', '독립 판정은 그대로');
  const t = elisa({ criteria: { 'K:read_time': 'unmet' } });
  assert.equal(t.evidence['E:blank'].validity, 'valid');
  const rel = SPEC.relations.find((x) => x.type === 'defeats' && x.from === 'K:read_time').to;
  assert.equal(t.relations[rel].active, false);
  assert.equal(t.arrows.X2.verdict, 'supported', '공시험의 다른 관계는 유효');
  assert.equal(t.alternatives['A:nonspecific_adsorption'].status, 'excluded');
  assert.equal(t.nodes.C2.verdict, 'not_assessable', '측정 시점은 C2 의 필요조건이기도 함');
});

test('ELISA — 공시험 철회는 공시험에 기댄 판정만 내린다', () => {
  const before = elisa(), after = elisa({ evidence: { 'E:blank': 'retracted' } });
  assert.equal(after.nodes.C2.verdict, 'hold');
  assert.equal(after.alternatives['A:nonspecific_adsorption'].status, 'unexamined');
  for (const c of ['C0', 'C1', 'C4', 'C3r']) assert.deepEqual(after.nodes[c], before.nodes[c], c);
});

test('ELISA — 미설명과 보류가 동시에 (설명 상태 축 ↔ 주장 판정 축)', () => {
  const r = elisa({ observations: [o('reference_read', true, 'readout:ref_high')], facts: { 'well:optical_artifact': false } });
  assert.equal(r.explanations.main_signal, 'unexplained');
  assert.equal(r.nodes.C3.verdict, 'hold');
  assert.ok(kinds(r.nodes.C3).includes('no_support'));
});

test('ELISA — 표준곡선 불합격은 C4 분석 미충족(반박 아님), C3r 는 그대로', () => {
  const bad = clone(CURVE);
  for (const s of bad.standards) if ([31.25, 125, 500].includes(s.conc)) s.values = s.values.map((y) => y * 1.6);
  const r = elisa({ curve: bad }), base = elisa();
  assert.equal(r.quant.verdict, 'curve_failed');
  assert.equal(r.nodes.C4.verdict, 'not_assessable');
  assert.deepEqual(r.nodes.C3r, base.nodes.C3r);
});
