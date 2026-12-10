// 사법부 — 측정법 논리회로와 가설 검증 사다리 (첫 판: 정성 구조만)
//
// 측정법을 단계 조각(piece)으로 잘라 조합하고, 관찰을 만들 수 있는 숨은 원인(가정)의 조합을 모두 따져
// "이 결과로 어느 층까지 말할 수 있나" 를 판정한다. 사람의 판단을 대신하지 않는다 — 남은 대안과 근거를 펼쳐 보일 뿐이다.
//
// 모양 (영역 이름은 코드에 없다 — 측정법 내용은 회로 명세가 가진다, RULE-0009 와 같은 뜻):
//   조각   { id, label, rules: [규칙], assumables: [가정] }
//   규칙   { id, on: [상태], emits: [상태] }                 on 이 모두 있으면 emits 를 만든다 (단조 — 부정·억제 없음)
//   가정   { state, role: 'hypothesis'|'alternative', carrier, mechanism? }
//          숨은 원인 하나. carrier = 무엇에 실려 오나(예: 시료 · 공정 · 시약) — 그 운반체가 없는 조건에서는 작용하지 않는다.
//          mechanism 이 없으면 '이름 없는 대안' 이다.
//   상호작용 { id, pieces: [조각 id…], rules, assumables }   나열한 조각이 모두 있을 때만 회로에 들어간다 (목록 합집합으로는 못 잡는 대안)
//   조건   { id, label, given: [상태], carriers: [운반체], blocks?: [규칙 id], reads?: 상태 }   reads = 그 조건에서 읽는 상태(제안 계산용)
//   관찰   { condition, state, present } 또는 { condition, state, value, blank, sd, k? } — 수치는 기기 오차(sd)로 신호를 가른다
//   사실   { 상태: true|false }                             LIMS · QMS 기록이 정해 준 가정 (참이면 늘 작용, 거짓이면 빠짐)
//   사전 등록 { hypothesis: [상태], alternatives: [상태], conditions: [조건 id], risky?: { condition, state, present } }
//
// 판정 (단조 논리 · 완전 열거):
//   숨은 진실 T = 가정의 부분집합. T 가 모든 등록 관찰을 정확히 재현하면(있음 ↔ 유도됨) 일관된 T 다.
//   일관된 T 중 극소인 것(진부분집합이 일관되지 않은 것)만 남긴다. 가정 수에 상한(MAX_ASSUMABLES)을 두고, 넘으면 '판정 못 함'.
//   사다리: 0 등록 → 1 신호(기기 오차 밖) → 2 후보 여럿(가설 없이도 재현하는 T 가 있음 = 가를 수 없음)
//           → 3 좁힘(남은 T 가 모두 가설을 포함) → 4 범위가 명시된 지지(남은 T 가 가설 하나뿐 + 위험한 예측이 등록대로 맞음).
//   하나만 남는 것은 지지의 충분조건이 아니다 — 판정은 언제나 등록된 대안 목록의 범위를 함께 낸다.
//   이 회로는 '가를 수 있는 구조인가' 까지다. 효과의 크기와 인과 효과의 식별은 정량 모형의 몫이다.
//   사다리 칸(rung)은 구분력을 보이는 보조 정보다 — 주장의 판정은 주장 판정 엔진(judicial/claim_graph.js)이 한다.
//   그 엔진에 넘길 축은 따로 낸다: explanation(설명됨 · 미설명) · alternatives(가정별 { status: 배제 · 남음, needed }) · risky(위험한 예측의 결과).
//   단조 논리라 '함께 작용하지 않음' 은 증명하지 못한다 — 차단 대조군에서 신호가 그대로인지는 정량 비교의 몫.
// 쓰기·엔진 실행 없음. 입력만 읽는 순수 함수.
'use strict';

const MAX_ASSUMABLES = 16; // 2^16 부분집합 — 사법부 탐색 예산. 넘으면 판정하지 않고 드러낸다
const ROLES = new Set(['hypothesis', 'alternative']);
const RUNG_NAMES = ['등록', '신호', '후보 여럿', '좁힘', '범위가 명시된 지지'];

function fail(msg) { throw new Error(`assay_circuit: ${msg}`); }

// 조각을 조합해 회로를 만든다. 상호작용은 나열한 조각이 모두 있을 때만 들어간다.
function compose(pieces, interactions) {
  const ids = new Set(), rules = [], assumables = [], seenRule = new Set(), seenState = new Set();
  const take = (src, owner) => {
    for (const r of src.rules || []) {
      if (!r.id || seenRule.has(r.id)) fail(`규칙 id 없음 또는 겹침: ${r.id}`);
      if (!Array.isArray(r.on) || !r.on.length || !Array.isArray(r.emits) || !r.emits.length) fail(`규칙 ${r.id}: on · emits 는 비지 않은 목록`);
      seenRule.add(r.id); rules.push(Object.assign({ from: owner }, r));
    }
    for (const a of src.assumables || []) {
      if (!a.state || seenState.has(a.state)) fail(`가정 상태 없음 또는 겹침: ${a.state}`);
      if (!ROLES.has(a.role)) fail(`가정 ${a.state}: role 은 hypothesis | alternative`);
      if (!a.carrier) fail(`가정 ${a.state}: carrier 필요`);
      seenState.add(a.state); assumables.push(Object.assign({ from: owner }, a));
    }
  };
  for (const p of pieces || []) { if (!p.id || ids.has(p.id)) fail(`조각 id 없음 또는 겹침: ${p.id}`); ids.add(p.id); take(p, p.id); }
  const included = [], skipped = [];
  for (const x of interactions || []) {
    const missing = (x.pieces || []).filter((p) => !ids.has(p));
    if (!(x.pieces || []).length) fail(`상호작용 ${x.id}: pieces 필요`);
    if (missing.length) { skipped.push({ id: x.id, missing }); continue; }
    included.push(x.id); take(x, `interaction:${x.id}`);
  }
  return { pieces: [...ids], rules, assumables, interactions: { included, skipped } };
}

// 닫힘: 주어진 상태에서 규칙을 끝까지 적용 (막힌 규칙 제외)
function closure(circuit, given, blocked) {
  const have = new Set(given), block = new Set(blocked || []);
  for (let grew = true; grew;) {
    grew = false;
    for (const r of circuit.rules) {
      if (block.has(r.id) || !r.on.every((s) => have.has(s))) continue;
      for (const s of r.emits) if (!have.has(s)) { have.add(s); grew = true; }
    }
  }
  return have;
}

// 조건 c 에서 숨은 진실 T 가 상태 s 를 만드는가 — T 의 가정 중 그 조건에 운반체가 있는 것만 작용
function derives(circuit, cond, T, state) {
  const carriers = new Set(cond.carriers || []), active = [];
  for (const a of circuit.assumables) if (T.has(a.state) && carriers.has(a.carrier)) active.push(a.state);
  return closure(circuit, [...(cond.given || []), ...active], cond.blocks).has(state);
}

// 관찰 하나 → 있음/없음. 수치는 기기 오차로: (값 − 공시험) > k × sd 일 때만 신호
function presentOf(o) {
  if (typeof o.present === 'boolean') return { present: o.present, by: 'given' };
  if ([o.value, o.blank, o.sd].every((x) => typeof x === 'number' && Number.isFinite(x)) && o.sd > 0) {
    const k = typeof o.k === 'number' ? o.k : 3, diff = o.value - o.blank;
    return { present: diff > k * o.sd, by: 'instrument', diff, threshold: k * o.sd };
  }
  return { present: null, by: 'no_instrument_error' };
}

const key = (T) => [...T].sort().join(' + ') || '(없음)';
const isSubset = (a, b) => [...a].every((x) => b.has(x));

// 판정. main = 주 관찰 { condition, state, value, blank, sd }
function judge(circuit, { conditions = [], main, observations = [], facts = {}, prereg = null } = {}) {
  const C = new Map(conditions.map((c) => [c.id, c]));
  const named = new Map(circuit.assumables.map((a) => [a.state, a]));
  const altNames = circuit.assumables.filter((a) => a.role === 'alternative').map((a) => a.mechanism || `(이름 없음: ${a.state})`);
  const out = {
    explanation: null, alternatives: {}, risky: null,
    rung: 0, rung_name: RUNG_NAMES[0], verdict: null, why: null,
    remaining: [], suggestions: [], exploratory: [],
    scope: { alternatives: altNames, unregistered_alternatives: [], note: '등록된 대안 목록 안의 판정 — 목록 밖 원인이 없다는 보장이 아니다. 효과의 크기와 인과 효과의 식별은 판정하지 않는다(구조만).' },
  };
  if (!main || !C.has(main.condition)) fail('주 관찰(main)의 조건이 조건 목록에 없음');
  const done = (verdict, why) => { out.verdict = verdict; out.why = why; out.rung_name = RUNG_NAMES[out.rung]; return out; };

  // 0 등록 — 등록하지 않은 조건의 관찰은 판정에 쓰지 않는다(탐색으로만 보임)
  if (!prereg || !Array.isArray(prereg.hypothesis) || !prereg.hypothesis.length) return done('not_registered', '사전 등록(가설 · 대안 · 대조군)이 없음 — 판정의 바닥이 없다');
  for (const h of prereg.hypothesis) if (!named.has(h) || named.get(h).role !== 'hypothesis') fail(`사전 등록 가설 ${h} 이 회로의 hypothesis 가정이 아님`);
  const regC = new Set([main.condition, ...(prereg.conditions || [])]);
  out.scope.unregistered_alternatives = circuit.assumables.filter((a) => a.role === 'alternative' && !(prereg.alternatives || []).includes(a.state)).map((a) => a.state);
  const used = [];
  for (const o of observations) {
    if (!C.has(o.condition)) fail(`관찰의 조건 ${o.condition} 이 조건 목록에 없음`);
    if (!regC.has(o.condition)) { out.exploratory.push(o.condition); continue; }
    used.push(o);
  }
  out.rung = 0;

  // 1 신호 — 주 관찰이 기기 오차 밖이어야 판독 화살표를 건넌다
  const m = presentOf(main);
  out.signal = m;
  if (m.present === null) return done('no_instrument_error', '주 관찰에 값 · 공시험 · 기기 오차(sd)가 없음 — 판독 화살표를 건널 수 없다');
  if (!m.present) return done('no_signal', `신호가 기기 오차 안 (차이 ${m.diff} ≤ ${m.threshold})`);
  out.rung = 1;

  // 일관된 극소 T 열거 (사실로 정해진 가정은 고정)
  const free = circuit.assumables.map((a) => a.state).filter((s) => !(s in facts));
  const fixedTrue = Object.keys(facts).filter((s) => facts[s] === true);
  for (const s of Object.keys(facts)) if (!named.has(s)) fail(`사실 ${s} 이 회로의 가정이 아님`);
  if (free.length > MAX_ASSUMABLES) return done('undetermined', `열린 가정 ${free.length} 개가 상한 ${MAX_ASSUMABLES} 을 넘음 — 판정하지 않음`);
  const obs = [{ condition: main.condition, state: main.state, present: true }];
  for (const o of used) { const p = presentOf(o); if (p.present === null) fail(`관찰 ${o.condition}/${o.state}: present 또는 값 · 공시험 · sd 필요`); obs.push({ condition: o.condition, state: o.state, present: p.present }); }
  const consistent = [];
  for (let mask = 0; mask < 1 << free.length; mask++) {
    const T = new Set(fixedTrue);
    free.forEach((s, i) => { if (mask & (1 << i)) T.add(s); });
    if (obs.every((o) => derives(circuit, C.get(o.condition), T, o.state) === o.present)) consistent.push(T);
  }
  const minimal = consistent.filter((T) => !consistent.some((U) => U !== T && U.size < T.size && isSubset(U, T)));
  const hyp = new Set(prereg.hypothesis);
  out.remaining = minimal.map((T) => ({
    assumes: [...T].sort(),
    with_hypothesis: [...hyp].every((h) => T.has(h)),
    mechanisms: [...T].map((s) => named.get(s).mechanism || null),
  })).sort((a, b) => (key(a.assumes) < key(b.assumes) ? -1 : 1));

  // 주장 판정 엔진에 넘길 축 — 판정(verdict)과 따로
  out.explanation = minimal.length ? 'explained' : 'unexplained';
  // excluded = 관찰과 일관된 어떤 조합에도 들어갈 수 없음(자료가 배제). open 이면서 needed false = 설명에 필요 없지만 함께 작용할 수는 있음
  for (const a of circuit.assumables) {
    const any = consistent.some((T) => T.has(a.state));
    out.alternatives[a.state] = { status: !minimal.length || any ? 'open' : 'excluded', needed: minimal.some((T) => T.has(a.state)) };
  }
  if (prereg.risky) {
    const hit = used.find((o) => o.condition === prereg.risky.condition && o.state === prereg.risky.state);
    out.risky = { condition: prereg.risky.condition, observed: !!hit, matched: hit ? presentOf(hit).present === prereg.risky.present : null };
  }
  if (!minimal.length) return done('unexplained', '등록된 가정의 어떤 조합으로도 관찰 전체를 재현하지 못함 — 미설명(발견 후보). 확정하지 않는다');
  const unnamed = out.remaining.filter((r) => r.mechanisms.includes(null));
  if (unnamed.length) return done('hold_unnamed', `이름 없는 대안이 남음: ${unnamed.map((r) => key(r.assumes)).join(' | ')} — 이름이 붙을 때까지 지지 판정 없음`);

  // 다음 대조군 제안 — 아직 등록 관찰이 없는 조건 중 남은 T 들의 예측이 갈리는 것 (많이 가르는 순)
  const observed = new Set(obs.map((o) => `${o.condition}\u0000${o.state}`));
  for (const c of conditions) {
    const st = c.reads || main.state;
    if (observed.has(`${c.id}\u0000${st}`)) continue;
    const preds = minimal.map((T) => derives(circuit, c, T, st));
    const yes = preds.filter(Boolean).length;
    if (yes && yes < preds.length) out.suggestions.push({ condition: c.id, label: c.label || c.id, splits: Math.min(yes, preds.length - yes), predicts: Object.fromEntries(minimal.map((T, i) => [key(T), preds[i]])) });
  }
  out.suggestions.sort((a, b) => b.splits - a.splits || (a.condition < b.condition ? -1 : 1));

  const mimics = out.remaining.filter((r) => !r.with_hypothesis);
  if (mimics.length) { out.rung = 2; return done('indistinguishable', `가설 없이도 관찰을 재현하는 조합이 남음: ${mimics.map((r) => key(r.assumes)).join(' | ')} — 가를 수 없음`); }
  out.rung = 3;
  const sole = minimal.length === 1 && minimal[0].size === hyp.size;
  if (!sole) return done('effect', `남은 조합이 모두 가설을 포함하지만 다른 원인이 함께 작용할 수 있음: ${out.remaining.map((r) => key(r.assumes)).join(' | ')} — 크기는 말할 수 없다`);
  const rk = prereg.risky;
  if (!rk) return done('effect', '가설만 남았으나 등록된 위험한 예측이 없음 — 하나만 남는 것은 지지의 충분조건이 아니다');
  const hit = used.find((o) => o.condition === rk.condition && o.state === rk.state);
  if (!hit) return done('effect', `등록된 위험한 예측(${rk.condition})의 관찰이 아직 없음`);
  if (presentOf(hit).present !== rk.present) return done('effect', `위험한 예측(${rk.condition})이 등록과 다르게 나옴 — 남은 조합을 다시 볼 것`);
  out.rung = 4;
  return done('supported_in_scope', `가설만 남고 위험한 예측(${rk.condition})이 등록대로 맞음 — 등록된 대안 ${altNames.length} 개 범위의 지지`);
}

module.exports = { compose, closure, derives, presentOf, judge, MAX_ASSUMABLES, RUNG_NAMES };
