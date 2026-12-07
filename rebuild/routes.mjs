#!/usr/bin/env node
// 경로 지도 겹쳐 보기 — studyboard 가 만든 경로(views/routes.json, 공부 카드의 관계 · 작동 단계)를 이 db 에 겹쳐 빈칸을 고른다. 읽기만.
//   node rebuild/routes.mjs [경로.json] [--json]      (기본 ../Studyboard/views/routes.json)
// 정한 것 (DEC-0105):
//   · 경로는 근거가 아니다 — 할 일 목록(어디를 더 팔까)만 낸다. db 에 넣는 것은 그대로 author → inspect → 도장 (RULE-0067 수신함은 해석만).
//   · 이름 대조만 한다(영어 · 한국어 · 별칭, 대소문자 무시) — 둘 이상 맞으면 모호로 남기고 고르지 않는다.
//   · 빈칸의 차례: 경로의 근거 바탕 literature → lecture → model. model 만 받친 길은 '확인 필요' 로 따로.
// 함수는 순수(indexDb · overlay · render) — 파일 읽기는 명령에서만.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_ROUTES = '../Studyboard/views/routes.json';
const RANK = { literature: 0, lecture: 1, model: 2, none: 3 };
const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const list = (x) => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : []);
const senseOfRef = (b) => (String(b || '').match(/^(D\d{6})/) || [])[1] || null;

// db → 이름 색인 · 뜻마다 단계 · 상수 · 관찰 · 연결
export function indexDb(db) {
  const byName = new Map(), name = {}, info = {};
  for (const [id, s] of Object.entries(db.senses || {})) {
    const t = (db.terms || {})[s.term] || {};
    const names = [t.names && t.names.en, t.names && t.names.ko, ...(t.aliases || [])].filter(Boolean);
    name[id] = (t.names && (t.names.ko || t.names.en)) || id;
    for (const n of names) { const k = norm(n); if (!byName.has(k)) byName.set(k, new Set()); byName.get(k).add(id); }
    info[id] = { steps: 0, constants: 0, observations: 0, links: new Set((s.desc || []).flatMap((d) => (d.links || []).map((l) => l.to))) };
  }
  const touch = (id, k) => { if (info[id]) info[id][k] += 1; };
  const stepPeers = [];
  for (const st of list(db.steps)) {
    const ids = new Set([senseOfRef(st.rule), ...['agents', 'inputs', 'outputs', 'regulators'].flatMap((k) => (st[k] || []).map((x) => senseOfRef(x && (x.b || x)))), ...(st.part_of || [])].filter(Boolean));
    for (const id of ids) touch(id, 'steps');
    stepPeers.push(ids);
  }
  for (const v of list(db.values)) if (v && v.evidence && v.evidence.level !== 'computed' && v.derivation !== 'computed' && /^(kcat|Km|Kd|Ki|k_on|k_off|kon|koff|Vmax|dG0|Keq|EC50|IC50|half_life|rate_constant)$/.test(v.property)) touch(v.subject, 'constants');
  for (const o of list(db.observations)) touch(senseOfRef(o && o.observable && o.observable.target), 'observations');
  return { byName, name, info, stepPeers };
}

const connected = (idx, a, b) => idx.info[a].links.has(b) || idx.info[b].links.has(a) || idx.stepPeers.some((p) => p.has(a) && p.has(b));

// 경로 + 색인 → 대조 · 빈칸
export function overlay(routes, idx) {
  const match = {};
  for (const n of routes.nodes || []) {
    const hits = new Set();
    for (const x of [n.name_en, n.name_ko, ...(n.aliases || [])]) for (const id of idx.byName.get(norm(x)) || []) hits.add(id);
    match[n.id] = hits.size === 1 ? { state: 'matched', sense: [...hits][0] } : hits.size > 1 ? { state: 'ambiguous', senses: [...hits].sort() } : { state: 'missing' };
  }
  const nodeOf = Object.fromEntries((routes.nodes || []).map((n) => [n.id, n]));
  const label = (id) => { const n = nodeOf[id]; return n ? `${n.name_ko || n.name_en} (${id})` : id; };
  const sense = (id) => (match[id] && match[id].state === 'matched' ? match[id].sense : null);
  // ① 길은 있는데 db 에 연결이 없는 쌍 (양 끝이 모두 db 에 있음)
  const links = [];
  for (const e of routes.edges || []) {
    const a = sense(e.from), b = sense(e.to);
    if (!a || !b || a === b) continue;
    if (!connected(idx, a, b)) links.push({ from: e.from, to: e.to, a, b, kind: e.kind, why: e.why, basis: e.basis, evidence: e.evidence });
  }
  // ② 작동 단계가 있는 공부 카드인데 db 의 뜻에 기전 단계가 없음
  const steps = [];
  for (const m of routes.mechanisms || []) {
    const s = sense(m.card);
    if (s && idx.info[s].steps === 0) steps.push({ card: m.card, sense: s, n: m.steps.length, basis: m.steps.reduce((b, x) => (RANK[x.basis] < RANK[b] ? x.basis : b), 'none') });
  }
  // ③ db 에 있는데 상수 · 관찰이 없는 효소 · 기전 (길 위에 있는 것만 — 작동 단계나 관계가 닿는 카드)
  const onRoute = new Set([...(routes.mechanisms || []).map((m) => m.card), ...(routes.edges || []).flatMap((e) => [e.from, e.to])]);
  const numbers = [...onRoute].map((id) => ({ id, s: sense(id) })).filter((x) => x.s && idx.info[x.s].steps > 0 && idx.info[x.s].constants === 0).map((x) => ({ card: x.id, sense: x.s, steps: idx.info[x.s].steps, observations: idx.info[x.s].observations }));
  // ④ db 에 없는 개념 — 정의 후보 (길에 많이 걸린 것부터)
  const degree = {}; for (const e of routes.edges || []) for (const k of [e.from, e.to]) degree[k] = (degree[k] || 0) + 1;
  const missing = (routes.nodes || []).filter((n) => match[n.id].state === 'missing').map((n) => ({ card: n.id, mesh: n.mesh, name: n.name_ko || n.name_en, degree: degree[n.id] || 0 })).sort((a, b) => b.degree - a.degree || (a.card < b.card ? -1 : 1));
  const by = (a, b) => RANK[a.basis] - RANK[b.basis] || (String(a.from || a.card) < String(b.from || b.card) ? -1 : 1);
  const count = (st) => Object.values(match).filter((m) => m.state === st).length;
  return { match, label, counts: { nodes: (routes.nodes || []).length, matched: count('matched'), ambiguous: count('ambiguous'), missing: count('missing') }, links: links.sort(by), steps: steps.sort(by), numbers, missing };
}

export function render(o, idx, src) {
  const cell = (x) => String(x ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const L = [
    `# 경로 지도 겹쳐 보기 — ${src}`, '',
    '> 생성물 아님 · 읽기만 (node rebuild/routes.mjs). 경로는 근거가 아니다 — 할 일 목록. db 에 넣는 것은 author → inspect → 도장.', '',
    `공부 카드 ${o.counts.nodes} — db 의 뜻과 맞음 ${o.counts.matched} · 모호 ${o.counts.ambiguous} · 없음 ${o.counts.missing}`, '',
    `## ① 길은 있는데 db 에 연결이 없음 (${o.links.length})`, '', '| 근거 바탕 | 공부 경로 | 관계 · 이유 | db 의 뜻 |', '|---|---|---|---|',
    ...o.links.map((x) => `| ${x.basis} | ${cell(o.label(x.from))} → ${cell(o.label(x.to))} | ${cell(x.kind)} — ${cell(x.why)} | ${x.a} · ${x.b} |`), '',
    `## ② 작동 단계가 있는데 db 에 기전 단계가 없음 (${o.steps.length})`, '', '| 근거 바탕 | 공부 카드 | 단계 수 | db 의 뜻 |', '|---|---|---|---|',
    ...o.steps.map((x) => `| ${x.basis} | ${cell(o.label(x.card))} | ${x.n} | ${x.sense} ${cell(idx.name[x.sense])} |`), '',
    `## ③ 길 위의 기전인데 실측 상수가 없음 (${o.numbers.length}) — PLAN-078 찾을 차례`, '', '| 공부 카드 | db 의 뜻 | db 단계 | 관찰 |', '|---|---|---|---|',
    ...o.numbers.map((x) => `| ${cell(o.label(x.card))} | ${x.sense} ${cell(idx.name[x.sense])} | ${x.steps} | ${x.observations} |`), '',
    `## ④ db 에 없는 개념 — 정의 후보 (${o.missing.length}, 길에 많이 걸린 것부터 20)`, '', '| 공부 카드 | MeSH | 이름 | 걸린 관계 |', '|---|---|---|---|',
    ...o.missing.slice(0, 20).map((x) => `| ${x.card} | ${x.mesh || '—'} | ${cell(x.name)} | ${x.degree} |`),
  ];
  return L.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), file = resolve(ROOT, args.find((a) => !a.startsWith('--')) || DEFAULT_ROUTES);
  if (!existsSync(file)) { console.error(`경로 지도 '${file}' 없음 — studyboard 에서 node src/cli.mjs views`); process.exit(2); }
  const routes = JSON.parse(readFileSync(file, 'utf8'));
  if (routes.format !== 'studyboard-routes' || routes.version !== 1) { console.error(`모르는 경로 형식 ${routes.format} v${routes.version}`); process.exit(2); }
  const db = JSON.parse(readFileSync(join(ROOT, 'data/db.json'), 'utf8')), idx = indexDb(db), o = overlay(routes, idx);
  if (args.includes('--json')) { const { label, ...rest } = o; console.log(JSON.stringify(rest, null, 1)); } else console.log(render(o, idx, args.find((a) => !a.startsWith('--')) || DEFAULT_ROUTES));
}
