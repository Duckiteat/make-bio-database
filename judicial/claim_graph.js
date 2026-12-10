// 사법부 — 근거 및 주장 판정 엔진 (첫 판)
//
// 근거 · 주장 판정 계층만 담당한다: 기준 · 증거 · 경쟁 설명이 주장 노드와 추론 화살표에 어떻게 닿는지 판정한다.
// 물리 · 구조 · 인과 · 상태 전이 관계는 여기서 다루지 않는다(측정법 논리회로 · 정량 층 · 엔진의 몫).
// 실험 종류를 모른다 — 주장 · 기준 · 경쟁 설명 · 관계는 모두 명세(spec)가 가지고, 한 번의 실험은 기록(record)이 가진다.
//
// 명세 spec:
//   vocab        { effects: [효과 낱말…] }                   경쟁 설명의 효과 낱말(명세가 정함 — 한 경쟁 설명이 여럿을 가질 수 있음)
//   claims       [{ id, statement, restricts? }]               restricts = 이 주장이 범위를 좁힌 원래 주장 id
//   criteria     [{ id, label }]
//   evidence     [{ id, label }]                               증거 자리 — 있는지 · 철회됐는지는 기록이 정함
//   alternatives [{ id, label, effects: [낱말…], mechanism? }]
//   arrows       [{ id, from: [주장 id…], to: 주장 id }]        추론 화살표 — 전제 여럿 가능
//   relations    [{ id, type, from, to, … }]                   type ∈ RELATION_TYPES (아래)
//   impacts      [{ alternative, target, mode: 'blocks'|'limits' }]   경쟁 설명이 어느 주장 · 화살표에 어떻게 닿나 (없으면 닿지 않음)
//   sufficiency  { 대상 id: 식 }                                식 = 증거 id | { all: [식…] } | { any: [식…] } — 개수가 아니라 이름으로
//   derivations  [{ claim, combine: 'and'|'or', arrows: [화살표 id…] }]   주장에 이르는 추론 경로
// 기록 record:
//   criteria     { 기준 id: 'met'|'unmet'|'unknown' }        없으면 unknown
//   evidence     { 증거 id: 'present'|'retracted' }           없으면 absent
//   alternatives { 경쟁 설명 id: 상태 }                       계산 엔진(논리회로 · 정량 층 · 기록)이 낸 상태 — 없으면 unexamined
//   explanations { 관찰 id: 'explained'|'unexplained'|'partial' }   설명 상태 축 — 주장 판정과 따로 둔다
//
// 관계 유형:
//   requires       기준 → 주장 · 화살표   unmet → 분석 미충족 · unknown → 보류. 충족돼도 지지를 만들지 않는다
//   supports       증거 → 주장 · 화살표   지지의 근거. 있음(존재)과 충분함(sufficiency 식)은 따로 판정
//   opposes        증거 → 주장 · 화살표   반박. 같은 범위(scope)의 지원과 함께면 상충
//   discriminates  증거 → 경쟁 설명       sets: 'excluded'|'confirmed' — 주장에는 경쟁 설명의 impacts 를 거쳐서만 닿는다
//   limits         증거 · 기준 → 주장 · 화살표   scope(글) · original: 'excluded'(원래 주장은 지지 불가)|'kept'(범위 표시만) · restricted?: 좁힌 주장 id
//   defeats        증거 · 기준 → 증거 | 관계   증거 자체를 무효로 하거나(대상이 증거), 증거가 주장에 닿는 관계 하나만 무효로 한다(대상이 관계)
//
// 판정 우선순위 (노드 · 화살표 하나): 상충 > 반박 > 분석 미충족 > 보류 > 지지. 최종 판정과 별개로 이유 전체를 남긴다.
// 사슬 판정: 유도 경로(derivations)가 있으면 and/or 로 경로를 묶고, 경로 = 화살표 판정 지지 + 전제 사슬 모두 지지. 순환은 거부.
// 철회 · 무효화는 판정이 기록에서 매번 다시 계산되므로 실제 의존 관계를 따라서만 퍼진다.
// 쓰기 · 실행 없음. 입력만 읽는 순수 함수.
'use strict';

const RELATION_TYPES = ['requires', 'supports', 'opposes', 'discriminates', 'limits', 'defeats'];
const CRITERION_STATES = ['met', 'unmet', 'unknown'];
const EVIDENCE_STATES = ['present', 'retracted'];
const ALT_STATES = ['unexamined', 'open', 'excluded', 'confirmed', 'indistinguishable'];
const EXPLANATION_STATES = ['explained', 'unexplained', 'partial'];
const VERDICTS = ['supported', 'hold', 'not_assessable', 'refuted', 'conflict'];
const SUPPORT_ONLY = new Set(['no_support', 'insufficient', 'no_sufficiency_rule']);

function fail(msg) { throw new Error(`claim_graph: ${msg}`); }

// 명세 검사 · 색인
function index(spec) {
  const S = spec || {};
  const kinds = new Map(), add = (kind, xs) => { for (const x of xs || []) { if (!x || !x.id) fail(`${kind} 에 id 없음`); if (kinds.has(x.id)) fail(`id 겹침: ${x.id}`); kinds.set(x.id, kind); } };
  add('claim', S.claims); add('criterion', S.criteria); add('evidence', S.evidence); add('alternative', S.alternatives); add('arrow', S.arrows); add('relation', S.relations);
  const kindOf = (id) => kinds.get(id);
  const effects = new Set((S.vocab && S.vocab.effects) || []);
  for (const a of S.alternatives || []) {
    if (!Array.isArray(a.effects) || !a.effects.length) fail(`경쟁 설명 ${a.id}: effects 는 비지 않은 목록`);
    for (const e of a.effects) if (!effects.has(e)) fail(`경쟁 설명 ${a.id}: 명세 어휘에 없는 효과 ${e}`);
  }
  for (const c of S.claims || []) if (c.restricts && kindOf(c.restricts) !== 'claim') fail(`주장 ${c.id}: restricts 가 주장이 아님`);
  for (const r of S.arrows || []) {
    if (!Array.isArray(r.from) || !r.from.length || !r.from.every((x) => kindOf(x) === 'claim')) fail(`화살표 ${r.id}: from 은 주장 목록`);
    if (kindOf(r.to) !== 'claim') fail(`화살표 ${r.id}: to 는 주장`);
    if (r.from.includes(r.to)) fail(`화살표 ${r.id}: 자기 자신을 전제로 함`);
  }
  const target = (t) => ['claim', 'arrow'].includes(kindOf(t));
  const defeatTargets = new Set();
  for (const r of S.relations || []) {
    if (!RELATION_TYPES.includes(r.type)) fail(`관계 ${r.id}: 모르는 유형 ${r.type}`);
    const fk = kindOf(r.from), ok = {
      requires: fk === 'criterion' && target(r.to),
      supports: fk === 'evidence' && target(r.to),
      opposes: fk === 'evidence' && target(r.to),
      discriminates: fk === 'evidence' && kindOf(r.to) === 'alternative' && ['excluded', 'confirmed'].includes(r.sets),
      limits: ['evidence', 'criterion'].includes(fk) && target(r.to) && ['excluded', 'kept'].includes(r.original || 'kept'),
      defeats: ['evidence', 'criterion'].includes(fk) && ['evidence', 'relation'].includes(kindOf(r.to)),
    }[r.type];
    if (!ok) fail(`관계 ${r.id} (${r.type}): ${r.from} → ${r.to} 모양이 맞지 않음`);
    if (r.type === 'limits' && r.restricted) {
      const rc = (S.claims || []).find((c) => c.id === r.restricted);
      if (!rc || rc.restricts !== r.to) fail(`관계 ${r.id}: restricted ${r.restricted} 는 restricts: ${r.to} 인 주장이어야 함`);
    }
    if (r.type === 'defeats') defeatTargets.add(r.to);
  }
  // 무효화 조건 자체는 무효화되지 않는다(사슬 없음 — 첫 판의 단순화)
  for (const r of S.relations || []) if (r.type === 'defeats' && defeatTargets.has(r.from)) fail(`관계 ${r.id}: 무효화 조건 ${r.from} 이 다른 무효화의 대상임 — 첫 판은 무효화 사슬을 받지 않음`);
  for (const r of S.relations || []) if (r.type === 'defeats' && kindOf(r.to) === 'relation' && (S.relations.find((x) => x.id === r.to) || {}).type === 'defeats') fail(`관계 ${r.id}: 무효화 관계를 무효화할 수 없음`);
  for (const m of S.impacts || []) {
    if (kindOf(m.alternative) !== 'alternative' || !target(m.target) || !['blocks', 'limits'].includes(m.mode)) fail(`영향 ${m.alternative} → ${m.target}: 모양이 맞지 않음`);
  }
  const walk = (e, at) => {
    if (typeof e === 'string') { if (kindOf(e) !== 'evidence') fail(`충분성 식 (${at}): ${e} 는 증거가 아님`); return; }
    const k = e && (e.all ? 'all' : e.any ? 'any' : null);
    if (!k || !Array.isArray(e[k]) || !e[k].length) fail(`충분성 식 (${at}): 증거 id · { all } · { any } 만`);
    e[k].forEach((x) => walk(x, at));
  };
  for (const [t, e] of Object.entries(S.sufficiency || {})) { if (!target(t)) fail(`충분성 대상 ${t} 가 주장 · 화살표가 아님`); walk(e, t); }
  const deriv = new Map();
  for (const d of S.derivations || []) {
    if (kindOf(d.claim) !== 'claim' || deriv.has(d.claim)) fail(`유도 ${d.claim}: 주장이 아니거나 겹침`);
    if (!['and', 'or'].includes(d.combine) || !Array.isArray(d.arrows) || !d.arrows.length) fail(`유도 ${d.claim}: combine and|or · arrows 필요`);
    for (const a of d.arrows) { const ar = (S.arrows || []).find((x) => x.id === a); if (!ar || ar.to !== d.claim) fail(`유도 ${d.claim}: 화살표 ${a} 가 이 주장으로 오지 않음`); }
    deriv.set(d.claim, d);
  }
  // 순환 거부: 주장 → (유도 화살표) → 전제 주장
  const arrowsById = new Map((S.arrows || []).map((a) => [a.id, a])), state = new Map();
  const visit = (c, path) => {
    if (state.get(c) === 'done') return;
    if (state.get(c) === 'on') fail(`순환 추론: ${[...path, c].join(' → ')}`);
    state.set(c, 'on');
    const d = deriv.get(c);
    if (d) for (const a of d.arrows) for (const p of arrowsById.get(a).from) visit(p, [...path, c]);
    state.set(c, 'done');
  };
  for (const c of S.claims || []) visit(c.id, []);
  return { S, kindOf, deriv, arrowsById };
}

// 기준 값 → 충족 상태. 합격 구간이 없으면 미확인 — 기본값을 만들지 않는다
function criterion(value, accept) {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'unknown';
  if (!accept || !Array.isArray(accept.range) || accept.range.length !== 2) return 'unknown';
  const [lo, hi] = accept.range;
  return (lo === null || value >= lo) && (hi === null || value <= hi) ? 'met' : 'unmet';
}

function judge(spec, record = {}) {
  const I = index(spec), S = I.S, R = record || {};
  for (const [id, v] of Object.entries(R.criteria || {})) { if (I.kindOf(id) !== 'criterion') fail(`기록: ${id} 는 기준이 아님`); if (!CRITERION_STATES.includes(v)) fail(`기록: 기준 ${id} 상태 ${v}`); }
  for (const [id, v] of Object.entries(R.evidence || {})) { if (I.kindOf(id) !== 'evidence') fail(`기록: ${id} 는 증거가 아님`); if (!EVIDENCE_STATES.includes(v)) fail(`기록: 증거 ${id} 상태 ${v}`); }
  for (const [id, v] of Object.entries(R.alternatives || {})) { if (I.kindOf(id) !== 'alternative') fail(`기록: ${id} 는 경쟁 설명이 아님`); if (!ALT_STATES.includes(v)) fail(`기록: 경쟁 설명 ${id} 상태 ${v}`); }
  for (const [id, v] of Object.entries(R.explanations || {})) if (!EXPLANATION_STATES.includes(v)) fail(`기록: 설명 상태 ${id} = ${v}`);
  const rels = S.relations || [];
  const crit = (id) => (R.criteria || {})[id] || 'unknown';

  // 1. 무효화 — 조건이 성립하는가 (증거: 있고 철회되지 않음 · 기준: when, 기본 unmet)
  const holds = (r) => (I.kindOf(r.from) === 'criterion' ? crit(r.from) === (r.when || 'unmet') : (R.evidence || {})[r.from] === 'present');
  const defeatedBy = new Map();
  for (const r of rels) if (r.type === 'defeats' && holds(r)) defeatedBy.set(r.to, [...(defeatedBy.get(r.to) || []), r.id]);
  // 2. 증거 유효성 축
  const evidence = {};
  for (const e of S.evidence || []) {
    const st = (R.evidence || {})[e.id];
    evidence[e.id] = !st ? { validity: 'absent' } : st === 'retracted' ? { validity: 'retracted' } : defeatedBy.has(e.id) ? { validity: 'defeated', by: defeatedBy.get(e.id) } : { validity: 'valid' };
  }
  const valid = (id) => evidence[id] && evidence[id].validity === 'valid';
  // 3. 관계 활성 — 출처가 유효하고 관계 자체가 무효화되지 않음
  const relations = {};
  for (const r of rels) {
    if (r.type === 'defeats') continue;
    let active, why;
    if (defeatedBy.has(r.id)) { active = false; why = `관계 무효화: ${defeatedBy.get(r.id).join(', ')}`; }
    else if (r.type === 'requires') { active = true; why = `기준 ${crit(r.from)}`; }
    else if (I.kindOf(r.from) === 'criterion') { active = crit(r.from) === 'met'; why = `기준 ${crit(r.from)}`; }
    else { active = valid(r.from); why = `증거 ${evidence[r.from].validity}`; }
    relations[r.id] = { active, why };
  }
  const on = (r) => relations[r.id] && relations[r.id].active;
  // 4. 경쟁 설명 상태 축 — 계산 엔진의 상태 위에 구분 증거가 얹힌다 (작용 확인 > 배제)
  const alternatives = {};
  for (const a of S.alternatives || []) {
    const base = (R.alternatives || {})[a.id] || 'unexamined';
    const ds = rels.filter((r) => r.type === 'discriminates' && r.to === a.id && on(r));
    const conf = ds.filter((r) => r.sets === 'confirmed'), excl = ds.filter((r) => r.sets === 'excluded');
    const status = conf.length ? 'confirmed' : excl.length ? 'excluded' : base;
    alternatives[a.id] = { status, effects: a.effects, by: conf.length ? conf.map((r) => r.id) : excl.length ? excl.map((r) => r.id) : base === 'unexamined' ? [] : ['계산 엔진'] };
  }
  // 5. 노드 · 화살표 하나의 판정
  const evalSuff = (e, t) => {
    if (typeof e === 'string') return rels.some((r) => r.type === 'supports' && r.from === e && r.to === t && on(r));
    return e.all ? e.all.every((x) => evalSuff(x, t)) : e.any.some((x) => evalSuff(x, t));
  };
  const one = (t) => {
    const reasons = [], scope = [];
    const mine = rels.filter((r) => r.to === t);
    for (const r of mine.filter((x) => x.type === 'requires')) { const s = crit(r.from); if (s !== 'met') reasons.push({ kind: s === 'unmet' ? 'requires_unmet' : 'requires_unknown', ref: r.from }); }
    const sup = mine.filter((r) => r.type === 'supports' && on(r)), opp = mine.filter((r) => r.type === 'opposes' && on(r));
    for (const r of sup) reasons.push({ kind: 'supported_by', ref: r.from });
    for (const r of opp) reasons.push({ kind: 'opposed_by', ref: r.from, scope: r.scope || null });
    const conflict = opp.some((o) => sup.some((s) => (s.scope || null) === (o.scope || null)));
    if (!sup.length) reasons.push({ kind: 'no_support' });
    else if (!(t in (S.sufficiency || {}))) reasons.push({ kind: 'no_sufficiency_rule' });
    else if (!evalSuff(S.sufficiency[t], t)) reasons.push({ kind: 'insufficient', rule: S.sufficiency[t] });
    for (const m of (S.impacts || []).filter((x) => x.target === t)) {
      const st = alternatives[m.alternative].status;
      if (st === 'excluded') continue;
      if (m.mode === 'blocks') reasons.push({ kind: 'alternative_blocks', ref: m.alternative, status: st });
      else scope.push(`경쟁 설명 ${m.alternative} 미배제(${st})`);
    }
    for (const r of mine.filter((x) => x.type === 'limits' && on(x))) {
      if ((r.original || 'kept') === 'excluded') reasons.push({ kind: 'scope_limited', ref: r.from, scope: r.scope, restricted: r.restricted || null });
      else scope.push(r.scope);
    }
    const has = (k) => reasons.some((x) => x.kind === k);
    const verdict = conflict ? 'conflict' : opp.length ? 'refuted' : has('requires_unmet') ? 'not_assessable'
      : reasons.some((x) => ['requires_unknown', 'no_support', 'insufficient', 'no_sufficiency_rule', 'alternative_blocks', 'scope_limited'].includes(x.kind)) ? 'hold' : 'supported';
    return { verdict, reasons, scope };
  };
  const nodes = {}, arrows = {};
  for (const c of S.claims || []) nodes[c.id] = one(c.id);
  for (const a of S.arrows || []) arrows[a.id] = Object.assign({ from: a.from, to: a.to }, one(a.id));
  // 6. 사슬 판정
  const chains = {};
  const chain = (c) => {
    if (chains[c]) return chains[c];
    const own = nodes[c], d = I.deriv.get(c);
    if (!d) return (chains[c] = { verdict: own.verdict, via: 'own', reasons: [] });
    if (['conflict', 'refuted', 'not_assessable'].includes(own.verdict)) return (chains[c] = { verdict: own.verdict, via: 'own', reasons: [{ kind: 'node', verdict: own.verdict }] });
    const paths = d.arrows.map((a) => {
      const premises = I.arrowsById.get(a).from.map((p) => ({ claim: p, verdict: chain(p).verdict }));
      return { arrow: a, arrow_verdict: arrows[a].verdict, premises, ok: arrows[a].verdict === 'supported' && premises.every((p) => p.verdict === 'supported') };
    });
    const pathsOk = d.combine === 'and' ? paths.every((p) => p.ok) : paths.some((p) => p.ok);
    const ownBlocking = own.reasons.filter((r) => ['requires_unknown', 'alternative_blocks', 'scope_limited'].includes(r.kind));
    const reasons = [...ownBlocking, ...paths.filter((p) => !p.ok).map((p) => ({ kind: 'path_unsupported', ref: p.arrow, arrow_verdict: p.arrow_verdict, premises: p.premises }))];
    const ok = pathsOk && (own.verdict === 'supported' || own.reasons.filter((r) => !SUPPORT_ONLY.has(r.kind) && r.kind !== 'supported_by').length === 0);
    return (chains[c] = { verdict: ok ? 'supported' : 'hold', via: `${d.combine}(${d.arrows.join(', ')})`, paths, reasons: ok ? [] : reasons });
  };
  for (const c of S.claims || []) chain(c.id);
  const criteria = Object.fromEntries((S.criteria || []).map((c) => [c.id, crit(c.id)]));
  return { criteria, evidence, relations, alternatives, explanations: Object.assign({}, R.explanations || {}), nodes, arrows, chains };
}

module.exports = { judge, criterion, index, RELATION_TYPES, VERDICTS, ALT_STATES };
