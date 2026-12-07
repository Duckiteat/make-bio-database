// 경로 지도 겹쳐 보기 시험 (PLAN-136) — rebuild/routes.mjs 의 순수 함수
//   ① 이름 대조: 영어 · 한국어 · 별칭 · 대소문자 무시, 둘 이상 맞으면 모호(고르지 않음)
//   ② 빈칸: 길은 있는데 db 연결 없음 · 작동 단계가 있는데 db 단계 없음 · 단계는 있는데 실측 상수 없음 · db 에 없는 개념
//   ③ db 연결(뜻의 links 또는 같은 단계)이 있으면 빈칸이 아니다 · computed 값은 상수로 치지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { indexDb, overlay } from '../rebuild/routes.mjs';

const db = {
  terms: { T1: { names: { en: 'ATP', ko: '아데노신 삼인산' }, aliases: [] }, T2: { names: { en: 'Kinase', ko: '인산화효소' }, aliases: ['kinase enzyme'] }, T3: { names: { en: 'Peptide' }, aliases: [] }, T4: { names: { en: 'Dup' } }, T5: { names: { en: 'dup' } } },
  senses: {
    D900001: { term: 'T1', desc: [{ links: [] }] }, D900002: { term: 'T2', desc: [{ links: [] }] }, D900003: { term: 'T3', desc: [{ links: [{ to: 'D900001' }] }] },
    D900004: { term: 'T4', desc: [] }, D900005: { term: 'T5', desc: [] },
  },
  steps: { S1: { rule: 'D900002/rule/x', inputs: [{ b: 'D900001|cyto' }], outputs: [], agents: [], regulators: [], part_of: [] } },
  values: [{ subject: 'D900002', property: 'kcat', evidence: { level: 'computed' } }],
  observations: [],
};
const routes = {
  format: 'studyboard-routes', version: 1,
  nodes: [
    { id: 'A', name_en: 'atp', aliases: [] }, { id: 'K', name_en: 'x', name_ko: '인산화효소', aliases: [] }, { id: 'P', name_en: 'PEPTIDE', aliases: [] },
    { id: 'M', name_en: 'Missing', aliases: [] }, { id: 'X', name_en: 'Dup', aliases: [] }, { id: 'Q', name_en: 'other', aliases: ['Kinase Enzyme'] },
  ],
  edges: [
    { from: 'K', to: 'A', kind: '의존', why: 'w', basis: 'lecture', evidence: [] },
    { from: 'P', to: 'A', kind: '구조', why: 'w', basis: 'literature', evidence: [] },
    { from: 'P', to: 'K', kind: '작용', why: 'w', basis: 'model', evidence: [] },
    { from: 'M', to: 'A', kind: '의존', why: 'w', basis: 'lecture', evidence: [] },
  ],
  mechanisms: [{ card: 'P', steps: [{ n: 1, basis: 'lecture' }] }, { card: 'K', steps: [{ n: 1, basis: 'literature' }] }],
};

test('① 이름 대조 — 대소문자 · 한국어 · 별칭, 둘이면 모호', () => {
  const o = overlay(routes, indexDb(db));
  assert.deepEqual(o.match.A, { state: 'matched', sense: 'D900001' });
  assert.deepEqual(o.match.K, { state: 'matched', sense: 'D900002' });
  assert.deepEqual(o.match.P, { state: 'matched', sense: 'D900003' });
  assert.deepEqual(o.match.Q, { state: 'matched', sense: 'D900002' });
  assert.deepEqual(o.match.X, { state: 'ambiguous', senses: ['D900004', 'D900005'] });
  assert.deepEqual(o.match.M, { state: 'missing' });
  assert.deepEqual(o.counts, { nodes: 6, matched: 4, ambiguous: 1, missing: 1 });
});

test('② ③ 빈칸 — 연결 · 단계 · 상수 · 없는 개념', () => {
  const o = overlay(routes, indexDb(db));
  // K–A 는 같은 단계 S1, P–A 는 뜻의 링크 → 빈칸 아님. P–K 만 빈칸
  assert.deepEqual(o.links.map((x) => `${x.from}-${x.to}`), ['P-K']);
  // P 는 작동 단계가 있는데 db 단계 0 · K 는 db 단계가 있음
  assert.deepEqual(o.steps.map((x) => x.card), ['P']);
  // K(D900002) 는 단계가 있고 kcat 이 computed 뿐 → 상수 없음. A(D900001) 도 단계(입력)에 있음
  assert.deepEqual(o.numbers.map((x) => x.card).sort(), ['A', 'K']); // Q 는 길 위에 없음
  assert.deepEqual(o.missing.map((x) => [x.card, x.degree]), [['M', 1]]);
});
