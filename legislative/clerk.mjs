// 입법 서기 (Legislative Clerk) — 이 저장소에서 파일을 쓰는 유일한 과정. docs/design/tripartite-governance.md §1
//
// 쓰기 권한 분리:
//   · 행정부(core.js·engine/)는 아무것도 쓰지 않는다. 사법부(judicial/)도 쓰지 않는다 — 판결·도장을 계산해 넘길 뿐이다.
//   · 서기는 사법부 판결이 붙은 것만 쓴다:
//       data/db.json · data/patches/  ← 관문 봉인(sealVerdict)이 통과이고, 그 봉인의 db sha256 이 쓸 db 와 같을 때만
//       attestations/registry.json    ← 도장마다 digest·증거 재확인이 통과할 때만 (주장별로 신원 verifyStamp · 추세 verifyTrendStamp)
//   · 파생 문서(limitations.md · 교과서 부록 · CHANGES.md 한 행 · 수동 수집 과제 · 사용자가 요청한 보고서 파일)와
//     수신함(data/fetched/) 받기는 서기의 일이다 — 내용은 다른 모듈이 계산하고 서기는 정해진 위치에만 쓴다.
// 서기는 판결을 만들지 않는다(검사·관문 없음). 거부 사유가 생기면 예외로 멈추고 아무것도 쓰지 않는다.
//
// 구역 (Zone) — 경로를 경계로 쓰는 자리는 여기뿐이다 (ZONES).
//   쓰기는 모두 put(구역, 파일) 하나를 지나고, 그 파일이 구역의 허용 자리가 아니면 **거부**한다. 구역 없이 쓸 길은 없다.
//   저장소 **밖**(tmp·스크래치 사본, `--db` 로 가리킨 다른 저장소)은 구역 표가 다루지 않는다 — 저장소의 코드·데이터·증명을
//   건드리지 못하게 막는 것이 목적이고, 밖은 애초에 그것이 아니다. 막는 것은 '저장소 안인데 그 구역이 아닌 자리' 다
//   (예: 병합이 judicial/ 에, 받기가 engine/ 에 쓰려는 경우).
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, unlinkSync, statSync, linkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, basename, relative, resolve, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const ATT = require('../judicial/attestation.js');
const TR = require('../judicial/trend.js'); // 추세 도장(claim 'trend')의 검증은 이 쪽 — 주장마다 맞는 사법부 모듈로 보낸다
const ACC = require('../judicial/acceptance.js'); // 승인 도장(claim 'accept') — 축·관계 조건을 넘는 승인은 쓰지 않는다
const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const sha = (x) => createHash('sha256').update(x).digest('hex');
const serialize = (db) => JSON.stringify(db, null, 2) + '\n';
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const refuse = (rule, m) => { const e = new Error('입법 서기 거부: ' + m); e.rule = rule; throw e; }; // rule: 집행하는 규칙 번호
const log = [];

// 파생 문서가 놓일 수 있는 곳 (서기가 쓰는 위치 목록 — 이 밖으로는 쓰지 않는다; 보고서는 사용자가 지정)
const DERIVED = { limitations: 'limitations.md', textbook: 'docs/textbook/90-부록-자동생성.md', retrieval: 'data/fetched/RETRIEVAL_TASKS.md' };

// 구역 표: allow = 저장소 안에서 허용되는 자리(접두사) · deny = 보호 목록(사용자가 위치를 정하는 보고서) · outsideOnly = 저장소 밖에만
export const ZONES = {
  registry:    { label: '입법 구역 (정의·병합 기록·델타 기록)', allow: ['data/db.json', 'data/patches/', 'data/log/', 'data/preregistrations.jsonl', 'data/dictionary.jsonl', 'data/assumptions.jsonl', 'data/assays.jsonl'], rule: '관문 봉인 통과 + 봉인의 db sha256 이 쓸 db 와 같을 때만' },
  attestation: { label: '증명 구역 (도장 등록부)', allow: [ATT.REGISTRY], rule: '도장마다 digest·증거 재확인(주장별 사법부 모듈)이 통과할 때만' },
  evidence:    { label: '증거 구역 (원본 수신함)', allow: ['data/fetched/', 'tests/fixtures/'], rule: '원본을 그대로 — 해석·실행하지 않는다' },
  derived:     { label: '파생 문서 구역', allow: [...Object.values(DERIVED), 'CHANGES.md'], rule: '내용은 다른 모듈이 계산하고 서기는 정해진 파일에만' },
  report:      { label: '사용자 보고서', deny: ['data', 'attestations', 'judicial', 'legislative', 'engine', 'compiler', 'migrations', 'schemas', 'tests'], rule: '위치는 사용자가 정한다 — 저장소의 코드·데이터·증명 위치에는 쓰지 않는다' },
  draft:       { label: '초안 (패치·리팩터링 제안)', outsideOnly: true, rule: '저장소 밖(스크래치·임시 폴더)에만' },
  handoff:     { label: '핸드오프 (수집 후보)', allow: ['workspace/handoff/'], rule: '후보만 — 추가만 한다, 사실이 아니다 (통합가가 1차 출처로 재확인한 것만 패치)' },
  transition:  { label: '전환 기록 (세션 사이 인계)', allow: ['workspace/transitions.jsonl'], rule: '사법부 전환 기록 검사(judicial/transition_audit.js)가 통과할 때만 — 추가만 한다' },
  receipt:     { label: '영수증 (세션 작업 기록)', allow: ['workspace/receipts/'], rule: '문지기(gate.mjs — 재건 7 단계)가 도구 호출마다 덧붙인다 — 사슬(prev)로 이어 붙이기만, 고치지 않는다 (재건 7 단계)' },
  ledger:      { label: '규칙 장부 (규칙 · 검토 · 수식 · 집행 · 맥락 · 명령 · 상시 권한)', allow: ['rebuild/rules/'], rule: '장부 고치기 도구(rebuild/rules.mjs)가 변경 묶음을 검사한 뒤에만 — 바꿀 때마다 왜, 사건 기록(changes.jsonl)은 덧붙이기만, 사건마다 장부의 봉인 sha256' },
  rebuild:     { label: '재건 관리 구역 (읽기 점검용)', allow: ['rebuild/status/', 'rebuild/state/', 'docs/plan/', 'CLAUDE.md', 'docs/modes/', '.claude/skills/'], rule: '생성기(rebuild/status.mjs · render.mjs · state.mjs)가 계산한 관리 파일·새 구조 초안·계획 기록과 그 생성 문서만 — 다른 코드는 읽지 않는다 (rebuild/PLAN.md §6·6 단계)' },
};
const GUARDED_FILES = ['core.js', 'model.js', 'vocab.js', 'dbtool.mjs', 'orchestrator.js', 'CHANGES.md', 'limitations.md', 'SCHEMA.md', 'CLAUDE.md'];
// 구역 검사 — 통과한 절대 경로를 돌려준다. 저장소 밖은 구역 표가 다루지 않는다(위 머리말).
function zoned(zone, file) {
  const z = ZONES[zone];
  if (!z) refuse('RULE-0014', `알 수 없는 구역 '${zone}'`);
  const abs = resolve(file), rel = relative(ROOT, abs), outside = rel === '' || rel.startsWith('..');
  if (z.outsideOnly) { if (!outside) refuse('RULE-0014', `${z.label} 는 ${z.rule} (${rel})`); return abs; }
  if (outside) return abs;
  if (z.allow && !z.allow.some((a) => rel === a || rel.startsWith(a.endsWith('/') ? a : a + sep))) refuse('RULE-0211', `${z.label} 가 아닌 자리에 쓰려 함: ${rel} — 허용 ${z.allow.join(', ')}`);
  if (z.deny && (z.deny.some((d) => rel === d || rel.startsWith(d + sep)) || /\.(js|mjs|json)$/.test(abs) || GUARDED_FILES.includes(rel))) refuse('RULE-0014', `보고서를 저장소의 보호된 위치(${rel})에 쓸 수 없음`);
  return abs;
}
// 이 저장소에서 파일에 쓰는 단 하나의 함수 — 구역을 반드시 지난다
// 권위 있는 구역(데이터·도장·증거·파생·핸드오프·전환)에 이 저장소 안으로 쓰는 프로세스는 단일 작성자 잠금을 잡는다 — MCP clerk 든 dbtool 이든 (RULE-0018, 재건 7 단계)
const LOCKED = new Set(['registry', 'attestation', 'evidence', 'derived', 'handoff', 'transition']);
let held = null;
const put = (zone, file, text) => { const abs = zoned(zone, file); if (LOCKED.has(zone) && !held) { const r = relative(ROOT, abs); if (r && !r.startsWith('..')) { writerLock(ROOT); } } mkdirSync(dirname(abs), { recursive: true }); const tmp = abs + '.part'; writeFileSync(tmp, text); renameSync(tmp, abs); log.push(relative(process.cwd(), abs) || abs); return abs; };

// ① 병합 기록: 관문 봉인이 통과이고 봉인의 db 가 쓸 db 와 같을 때만 data/patches/ 기록 + data/db.json
//   비교 후 교체 (PLAN-081): 봉인에 병합이 읽은 디스크 db 의 sha256(base_sha256, 파일이 없으면 'none')이 있어야 하고, 잠금을 먼저 잡은 뒤
//   지금 디스크 db 가 그것과 같을 때만 쓴다 — 두 병합이 같은 db 를 읽고 차례로 쓰면 뒤의 것이 앞의 갱신을 덮던 틈(잃어버린 갱신)을 막는다.
export const baseOf = (dbPath) => (existsSync(dbPath) ? sha(readFileSync(dbPath, 'utf8')) : 'none');
export function commitMerge({ dbPath, db, records, seal }) {
  if (!ATT.checkSeal(seal)) refuse('RULE-0015', '관문 봉인이 없거나 변조됨');
  if (!seal.ok) refuse('RULE-0422', `관문 판결이 거부 (오류 ${seal.errors}, 경고 ${seal.warnings})`);
  const text = serialize(db);
  if (sha(text) !== seal.db_sha256) refuse('RULE-0015', '봉인된 db 와 쓰려는 db 가 다름 — 판결을 다른 데이터에 재사용할 수 없음');
  zoned('registry', dbPath);
  if (typeof seal.base_sha256 !== 'string' || !seal.base_sha256) refuse('RULE-0015', '봉인에 병합이 읽은 db 의 sha256(base_sha256)이 없음 — 비교 후 교체를 할 수 없음');
  { const r = relative(ROOT, resolve(dbPath)); if (r && !r.startsWith('..') && !held) writerLock(ROOT); }
  if (baseOf(dbPath) !== seal.base_sha256) refuse('RULE-0015', '병합이 읽은 뒤 디스크의 db 가 바뀜 — 다른 병합이 먼저 썼다. 다시 읽고 관문부터 다시 (잃어버린 갱신 방지)');
  const patchDir = join(dirname(dbPath), 'patches'), written = [];
  for (const r of records) written.push(put('registry', join(patchDir, `${stamp()}-${r.name.replace(/\.json$/, '')}.json`), JSON.stringify({ applied_at: new Date().toISOString(), ...r.record }, null, 2) + '\n'));
  const event = appendEvent(dirname(dbPath), records, seal);
  put('registry', dbPath, text);
  return { records: written, db: dbPath, event };
}

// ①′ 델타 기록 (S1, docs/design/integral-field-engine.md §17): 기원 체크포인트가 있으면 병합마다 사건 하나를 **추가만** 한다.
//   사건 = { seq, at, names, patches(관문에 들어간 그대로), db_sha256(봉인의 db), prev(직전 루트) } · root = sha256(prev + '\n' + 정준 JSON)
//   이 사슬이 원본이고 db.json 은 그 재생 결과(스냅숏)다 — 재생 일치·사슬 무결성은 사법부(judicial/log_audit.js)가 판정한다.
//   기원이 없는 db(시험용 임시 db 등)에서는 기록하지 않는다.
const LOG = { dir: 'log', genesis: 'genesis.json', snapshot: 'genesis-db.json', events: 'events.jsonl' };
const readEvents = (dir) => { const f = join(dir, LOG.events); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; };
function appendEvent(dataDir, records, seal) {
  const dir = join(dataDir, LOG.dir), gf = join(dir, LOG.genesis);
  if (!existsSync(gf)) return null;
  const genesis = JSON.parse(readFileSync(gf, 'utf8')), events = readEvents(dir), last = events[events.length - 1];
  const body = { seq: events.length + 1, at: new Date().toISOString(), names: records.map((r) => r.name),
    patches: records.map((r) => { const { result, report, applied_at, ...patch } = r.record; return patch; }), db_sha256: seal.db_sha256, prev: last ? last.root : genesis.root };
  const ev = { ...body, root: sha(body.prev + '\n' + ATT.canon(body)) };
  const f = join(dir, LOG.events), old = existsSync(f) ? readFileSync(f, 'utf8') : '';
  put('registry', f, old + JSON.stringify(ev) + '\n');
  return ev;
}
// ①″ 형식 변환 (migrations/): 사법부 검사 봉인이 있을 때만 db 를 쓰고, 기원이 있으면 사건 종류 'migration' 으로 사슬에 남긴다.
//   사건 = { seq, at, kind: 'migration', script, script_sha256, from_sha256, recorded_at, db_sha256, prev } — 재생은 그 스크립트의 transform 을 다시 돌린다.
export function commitMigration({ dbPath, db, seal, script, scriptText, fromSha, recorded_at }) {
  if (!ATT.checkSeal(seal)) refuse('RULE-0507', '검사 봉인이 없거나 변조됨');
  if (!seal.ok) refuse('RULE-0507', '검사 판결이 거부');
  const text = serialize(db);
  if (sha(text) !== seal.db_sha256) refuse('RULE-0507', '봉인된 db 와 쓰려는 db 가 다름');
  if (!/^migrations\/[^/]+\.js$/.test(script)) refuse('RULE-0206', `형식 변환 스크립트는 migrations/ 의 CommonJS 파일이어야 함 (${script})`);
  const dir = join(dirname(dbPath), LOG.dir), gf = join(dir, LOG.genesis);
  let event = null;
  if (existsSync(gf)) {
    const genesis = JSON.parse(readFileSync(gf, 'utf8')), events = readEvents(dir), last = events[events.length - 1];
    const body = { seq: events.length + 1, at: new Date().toISOString(), kind: 'migration', script, script_sha256: sha(scriptText), from_sha256: fromSha, recorded_at, db_sha256: seal.db_sha256, prev: last ? last.root : genesis.root };
    event = { ...body, root: sha(body.prev + '\n' + ATT.canon(body)) };
    const f = join(dir, LOG.events);
    put('registry', f, (existsSync(f) ? readFileSync(f, 'utf8') : '') + JSON.stringify(event) + '\n');
  }
  put('registry', dbPath, text);
  return { db: dbPath, event };
}
// 기원 체크포인트: 지금 db 를 사법부가 검사해 봉인한 것만 기원으로 쓴다. 한 번만 — 이미 있으면 거부.
export function sealGenesis({ dbPath, db, seal, note }) {
  if (!ATT.checkSeal(seal)) refuse('RULE-0507', '관문 봉인이 없거나 변조됨');
  if (!seal.ok) refuse('RULE-0507', `검사 판결이 거부 (오류 ${seal.errors}, 경고 ${seal.warnings})`);
  const text = serialize(db);
  if (sha(text) !== seal.db_sha256) refuse('RULE-0507', '봉인된 db 와 기원으로 쓰려는 db 가 다름');
  const dir = join(dirname(dbPath), LOG.dir);
  if (existsSync(join(dir, LOG.genesis))) refuse('RULE-0507', '기원 체크포인트가 이미 있음 — 기원은 한 번만 만든다');
  const g = { format: 'definition-db-log', version: 1, at: new Date().toISOString(), db_sha256: seal.db_sha256, root: sha('genesis\n' + seal.db_sha256), snapshot: LOG.snapshot, note: note || '' };
  put('registry', join(dir, LOG.snapshot), text);
  put('registry', join(dir, LOG.genesis), JSON.stringify(g, null, 2) + '\n');
  return g;
}
// 사전 등록 (build-plan 3, L3): 검증에 쓸 시나리오를 **실행 전에** 정준 해시·시각으로 사슬에 남긴다.
//   사법부(judicial/protocol.js protocolStructure)가 규약 구조를 통과시킨 봉인이 있을 때만 쓴다. 판정(실행보다 앞선 등록인가)은 사법부.
const PREREG = 'preregistrations.jsonl', PREREG_GENESIS = sha('preregistration\n');
export function readPrereg(dataDir) { const f = join(dataDir, PREREG); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; }
export function registerPrereg({ dataDir, scenario, seal, assumptions }) {
  if (!ATT.checkSeal(seal)) refuse('RULE-0507', '규약 판정 봉인이 없거나 변조됨');
  if (!seal.ok) refuse('RULE-0507', `규약 판정이 거부 (위반 ${seal.errors})`);
  if (sha(JSON.stringify(scenario, null, 2) + '\n') !== seal.db_sha256) refuse('RULE-0507', '봉인된 시나리오와 등록하려는 시나리오가 다름');
  const entries = readPrereg(dataDir), h = sha(ATT.canon(scenario)); // 시나리오는 가정 번호를 푼 내용 — 해시가 번호의 숫자까지 고정한다 (가정 번호 목록은 assumptions 로 함께)
  const dup = entries.find((e) => e.scenario_sha256 === h);
  if (dup) refuse('RULE-0181', `이미 등록된 시나리오 (#${dup.seq}, ${dup.at})`);
  const last = entries[entries.length - 1];
  const body = { seq: entries.length + 1, at: new Date().toISOString(), scenario_sha256: h, name: scenario.name || '', question: (scenario.protocol || {}).question || '', ...(assumptions && assumptions.length ? { assumptions } : {}), prev: last ? last.root : PREREG_GENESIS };
  const ev = { ...body, root: sha(body.prev + '\n' + ATT.canon(body)) }, f = join(dataDir, PREREG);
  put('registry', f, (existsSync(f) ? readFileSync(f, 'utf8') : '') + JSON.stringify(ev) + '\n');
  return ev;
}

// 사전 (build-plan 16A): data/dictionary.jsonl 은 추가만 하는 사슬. 사법부(judicial/dictionary_audit.js checkProposals)가 새 항목을
//   통과시킨 봉인이 있을 때만 사건을 붙인다 — 지우거나 고쳐 쓰지 않는다(고치기는 revises 단 새 사건).
const DICT = 'dictionary.jsonl', DICT_GENESIS = sha('dictionary\n');
export function readDictionary(dataDir) { const f = join(dataDir, DICT); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter((l) => l.trim() && !l.trim().startsWith('//')).map((l) => JSON.parse(l)) : []; }
export function appendDictionary({ dataDir, proposals, seal }) {
  if (!ATT.checkSeal(seal)) refuse('RULE-0507', '사전 판정 봉인이 없거나 변조됨');
  if (!seal.ok) refuse('RULE-0507', `사전 판정이 거부 (위반 ${seal.errors})`);
  if (sha(JSON.stringify(proposals, null, 2) + '\n') !== seal.db_sha256) refuse('RULE-0507', '봉인된 항목과 쓰려는 항목이 다름');
  const events = readDictionary(dataDir), f = join(dataDir, DICT), at = new Date().toISOString(), out = [];
  let prev = events.length ? events[events.length - 1].root : DICT_GENESIS;
  for (const p of proposals) {
    const body = { seq: events.length + out.length + 1, at, ...p, prev };
    const ev = { ...body, root: sha(body.prev + '\n' + ATT.canon(body)) };
    out.push(ev); prev = ev.root;
  }
  put('registry', f, (existsSync(f) ? readFileSync(f, 'utf8') : '') + out.map((e) => JSON.stringify(e)).join('\n') + '\n');
  return out;
}

// 측정법 장부 (측정법 계획 ASY-00): data/assays.jsonl 은 추가만 하는 사슬. 사법부(judicial/assay_audit.js checkProposals)가 새 항목을
//   통과시킨 봉인이 있을 때만 붙인다 — 고치기는 revises(현재 root) + why 를 단 새 사건이라 만든 방법과 바뀐 내력이 사슬에 남는다.
const ASSAYS = 'assays.jsonl', ASSAYS_GENESIS = sha('assays\n');
export function readAssays(dataDir) { const f = join(dataDir, ASSAYS); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : []; }
export function appendAssays({ dataDir, proposals, seal }) {
  if (!ATT.checkSeal(seal)) refuse('RULE-0507', '측정법 판정 봉인이 없거나 변조됨');
  if (!seal.ok) refuse('RULE-0507', `측정법 판정이 거부 (위반 ${seal.errors})`);
  if (sha(JSON.stringify(proposals, null, 2) + '\n') !== seal.db_sha256) refuse('RULE-0507', '봉인된 항목과 쓰려는 항목이 다름');
  const events = readAssays(dataDir), f = join(dataDir, ASSAYS), at = new Date().toISOString(), out = [];
  let prev = events.length ? events[events.length - 1].root : ASSAYS_GENESIS;
  for (const p of proposals) {
    const body = { seq: events.length + out.length + 1, at, ...p, prev };
    const ev = { ...body, root: sha(body.prev + '\n' + ATT.canon(body)) };
    out.push(ev); prev = ev.root;
  }
  put('registry', f, (existsSync(f) ? readFileSync(f, 'utf8') : '') + out.map((e) => JSON.stringify(e)).join('\n') + '\n');
  return out;
}

// 가정 원장 (build-plan 49): data/assumptions.jsonl 은 추가만 하는 사슬. 사법부(judicial/assumption_audit.js checkProposals)가 새 기록을
//   통과시킨 봉인이 있을 때만 붙인다. 번호 A… 는 서기가 차례로 붙인다 — 지우거나 고쳐 쓰지 않는다(고치기는 revises 단 새 번호).
const ASSUME = 'assumptions.jsonl', ASSUME_GENESIS = sha('assumptions\n');
export function readAssumptions(dataDir) { const f = join(dataDir, ASSUME); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : []; }
export function appendAssumptions({ dataDir, proposals, seal }) {
  if (!ATT.checkSeal(seal)) refuse('RULE-0086', '가정 판정 봉인이 없거나 변조됨');
  if (!seal.ok) refuse('RULE-0086', `가정 판정이 거부 (위반 ${seal.errors})`);
  if (sha(JSON.stringify(proposals, null, 2) + '\n') !== seal.db_sha256) refuse('RULE-0086', '봉인된 기록과 쓰려는 기록이 다름');
  const events = readAssumptions(dataDir), f = join(dataDir, ASSUME), at = new Date().toISOString(), out = [];
  let prev = events.length ? events[events.length - 1].root : ASSUME_GENESIS;
  for (const p of proposals) {
    const seq = events.length + out.length + 1;
    const body = { seq, at, id: 'A' + String(seq).padStart(6, '0'), ...p, prev };
    const ev = { ...body, root: sha(body.prev + '\n' + ATT.canon(body)) };
    out.push(ev); prev = ev.root;
  }
  put('registry', f, (existsSync(f) ? readFileSync(f, 'utf8') : '') + out.map((e) => JSON.stringify(e)).join('\n') + '\n');
  return out;
}

export function readLog(dataDir) {
  const dir = join(dataDir, LOG.dir), gf = join(dir, LOG.genesis);
  if (!existsSync(gf)) return null;
  return { genesis: JSON.parse(readFileSync(gf, 'utf8')), snapshotText: readFileSync(join(dir, LOG.snapshot), 'utf8'), events: readEvents(dir) };
}

// ② 증명 등록부: 도장마다 사법부 검증(digest + 증거 재확인)을 다시 거친 뒤에만 추가.
//    주장(claim)에 따라 검증 모듈이 다르다 — 'verified' 는 신원(attestation), 'trend' 는 추세(trend). 검증 함수를 부르는 쪽이 고르게 하지 않는다.
export function appendAttestations({ root, stamps, db, context }) {
  root = root || ROOT;
  const reg = ATT.readRegistry(root);
  for (const st of stamps) {
    const v = st.claim === 'trend' ? TR.verifyTrendStamp(st, db, { root, reverify: true, registry: reg })
      : st.claim === 'accept' ? ACC.checkIssue(st, db, context) // context = 신뢰 지표 입력(도장·문헌 상태·추세) — 부르는 쪽이 모은다
      : ATT.verifyStamp(st, db, { root, reverify: true });
    if (!v.ok) refuse('RULE-0016', `도장 ${v.key}: ${v.reasons.join(' · ')}`);
    // 승인 도장(claim 'accept')은 추가만 — 승인·철회의 경과가 등록부에 남고, 같은 주체의 마지막 도장이 유효 (build-plan 76). 다른 주장은 같은 주체를 갈아 끼운다
    if (st.claim === 'accept') { if (reg.stamps.some((x) => x.digest === st.digest)) refuse('RULE-0102', `도장 ${v.key}: 같은 승인 도장이 이미 있음`); }
    else reg.stamps = reg.stamps.filter((x) => ATT.subjectKey(x.subject) !== v.key);
    reg.stamps.push(st);
  }
  reg.stamps.sort((a, b) => ATT.subjectKey(a.subject).localeCompare(ATT.subjectKey(b.subject)));
  return put('attestation', join(root, ATT.REGISTRY), JSON.stringify(reg, null, 2) + '\n');
}

// ③ 파생 문서 (limitations.md · 교과서 부록 · 수동 수집 과제)
export function writeDerived(kind, content, root) {
  if (!DERIVED[kind]) refuse('RULE-0014', `알 수 없는 파생 문서 '${kind}'`);
  return put('derived', join(root || ROOT, DERIVED[kind]), content);
}
// 수동 수집 과제 (증거 구역 = 수신함 안에만 — 자리 검사는 구역이 한다)
export function writeRetrievalTasks(dir, content) {
  return put('evidence', join(resolve(dir), 'RETRIEVAL_TASKS.md'), content);
}
export const derivedPath = (kind, root) => join(root || ROOT, DERIVED[kind]);

// ④ CHANGES.md 맨 위 표에 한 행
export function insertChangesRow(row, root) {
  const ch = join(root || ROOT, 'CHANGES.md'), txt = readFileSync(ch, 'utf8'), anchor = '|---|---|---|---|---|\n', i = txt.indexOf(anchor);
  if (i < 0) refuse('RULE-0191', 'CHANGES.md 표 머리를 찾지 못함');
  return put('derived', ch, txt.slice(0, i + anchor.length) + row + txt.slice(i + anchor.length));
}

// ⑤ 사용자가 요청한 보고서 파일 (예: fate --report 파일.md) — 저장소의 데이터·코드·증명 위치에는 쓰지 않는다
export function writeReport(file, content) {
  return put('report', resolve(file), content);
}

// ⑤′ 재건 관리 파일 (rebuild/status 안의 .md) — 읽기 점검용, 다른 코드가 입력으로 쓰지 않는다
export function writeStatus(name, content, root) {
  if (!/^[0-9a-z-]+\.md$/.test(name) && name !== 'status.json') refuse('RULE-0014', `관리 파일 이름 '${name}' — 소문자·숫자·하이픈 .md 와 status.json 만`);
  return put('rebuild', join(root || ROOT, 'rebuild', 'status', name), content);
}
// 중심 문서 · 모드 문서 · 스킬 (재건 8 단계 — 규칙 장부·모드 원본에서 생성, 손으로 고치지 않는다)
export function writeHubDoc(name, content, root) {
  if (!/^(CLAUDE\.md|docs\/modes\/[a-z]+\.md|\.claude\/skills\/[a-z][a-z0-9-]*\/SKILL\.md)$/.test(name)) refuse('RULE-0014', `중심·모드 문서 이름 '${name}' — CLAUDE.md · docs/modes/<모드>.md · .claude/skills/<모드>/SKILL.md 만`);
  return put('rebuild', join(root || ROOT, ...name.split('/')), content);
}

// 6c 계획 기록 (재건 상태 폴더) — 지금(plans.jsonl)과 걸어온 길(plan-log.jsonl). 걸어온 길은 덧붙이기만: 새 글이 옛 글로 시작해야 한다
export function writeState(name, content, root) {
  if (!['plans.jsonl', 'plan-log.jsonl'].includes(name)) refuse('RULE-0014', `계획 기록 이름 '${name}' — plans.jsonl · plan-log.jsonl 만`);
  const f = join(root || ROOT, 'rebuild', 'state', name);
  if (name === 'plan-log.jsonl' && existsSync(f) && !content.startsWith(readFileSync(f, 'utf8'))) refuse('RULE-0014', '계획의 걸어온 길(plan-log.jsonl)은 덧붙이기만 — 옛 사건을 고치거나 지울 수 없다');
  return put('rebuild', f, content);
}
// 감독 장부 (PLAN-100 · docs/design/supervisor.md · DEC-0064–0070): 재건 관리 구역의 계획 기록 폴더 안 supervise.jsonl — 덧붙이기만.
//   부르는 쪽(감독 도구 supervise.mjs)이 장부 검사(check)를 통과시킨 사건 줄만 넘긴다. 서기는 판단하지 않고, 한 줄짜리인지와 끝에 붙이는지만 지킨다.
export const SUPERVISE = join('rebuild', 'state', 'supervise.jsonl');
export function appendSupervise(lines, root) {
  if (!Array.isArray(lines) || !lines.length || lines.some((l) => typeof l !== 'string' || !l.trim() || l.includes('\n'))) refuse('RULE-0014', '감독 장부에는 한 줄짜리 사건만 덧붙인다');
  const f = join(root || ROOT, SUPERVISE), old = existsSync(f) ? readFileSync(f, 'utf8') : '';
  if (old && !old.endsWith('\n')) refuse('RULE-0014', '감독 장부의 끝이 줄바꿈이 아님 — 손으로 고친 흔적');
  return put('rebuild', f, old + lines.map((l) => l + '\n').join(''));
}
// 규칙 장부 (규칙 폴더의 .jsonl 여섯) — 장부 고치기 도구가 검사한 글만. 사건 기록(changes.jsonl)은 덧붙이기만: 새 글이 옛 글로 시작해야 한다
export function writeLedger(name, content, root) {
  if (!/^(rules|review|formulas|enforcement|links|commands|permissions|changes)\.jsonl$/.test(name)) refuse('RULE-0014', `규칙 장부 이름 '${name}' — rules · review · formulas · enforcement · links · commands · permissions · changes (.jsonl) 만`);
  const f = join(root || ROOT, 'rebuild', 'rules', name);
  if (name === 'changes.jsonl' && existsSync(f) && !content.startsWith(readFileSync(f, 'utf8'))) refuse('RULE-0519', '규칙 장부의 사건 기록(changes.jsonl)은 덧붙이기만 — 옛 사건을 고치거나 지울 수 없다');
  return put('ledger', f, content);
}
// 계획 생성 파일 (docs/plan/) — 계획 기록에서 생성한 글만 (손으로 고치지 않는다)
export function writePlanFile(rel, content, root) {
  if (!/^docs\/plan\/(?:(?:ORDER|build|rebuild|assay)\.md|items\/(?:PLAN|STG|ASY)-[0-9A-Za-z]+\.md|decisions\/DEC-\d{4}\.md)$/.test(rel)) refuse('RULE-0014', `계획 생성 파일 '${rel}' — docs/plan/ 의 ORDER · 계획 개요 · items/<작업> · decisions/<결정> 만`);
  return put('rebuild', join(root || ROOT, ...rel.split('/')), content);
}

// 7 단계 영수증 — 세션 하나 = 파일 하나(workspace/receipts/<날짜>-<세션>.jsonl). 덧붙이기만: 사건마다 앞 줄의 sha256 을 prev 로 잇는다.
//   사슬이 끊겨 있으면(누가 고쳤으면) 덧붙이지 않고 거부 — 문지기가 그 사실을 따로 알린다. .md 는 같은 이름의 사람용 보기(생성물)
export function appendReceipt(root, name, ev) {
  if (!/^\d{4}-\d{2}-\d{2}-[0-9a-zA-Z-]{4,40}$/.test(name)) refuse('RULE-0014', `영수증 이름 '${name}' — <YYYY-MM-DD>-<세션>`);
  const f = join(root || ROOT, 'workspace', 'receipts', name + '.jsonl'), old = existsSync(f) ? readFileSync(f, 'utf8') : '';
  const lines = old.split('\n').filter(Boolean);
  for (let i = 1; i < lines.length; i++) if (JSON.parse(lines[i]).prev !== sha(lines[i - 1])) refuse('RULE-0014', `영수증 ${name} 의 사슬이 ${i + 1} 째 줄에서 끊김 — 고친 흔적`);
  const line = JSON.stringify({ ...ev, prev: lines.length ? sha(lines[lines.length - 1]) : null });
  return put('receipt', f, old + line + '\n');
}
// 커밋에 영수증을 싣는다 — 세션 동안 저장소 밖에 쌓인 사슬(text)과 그 보기(md)를 저장소의 같은 이름으로. 사슬이 맞을 때만
export function publishReceipt(root, name, text, md) {
  if (!/^\d{4}-\d{2}-\d{2}-[0-9a-zA-Z-]{4,40}$/.test(name)) refuse('RULE-0014', `영수증 이름 '${name}'`);
  const lines = String(text).split('\n').filter(Boolean);
  for (let i = 1; i < lines.length; i++) if (JSON.parse(lines[i]).prev !== sha(lines[i - 1])) refuse('RULE-0014', `영수증 ${name} 의 사슬이 ${i + 1} 째 줄에서 끊김 — 싣지 않는다`);
  const d = join(root || ROOT, 'workspace', 'receipts');
  put('receipt', join(d, name + '.md'), md);
  return put('receipt', join(d, name + '.jsonl'), lines.join('\n') + '\n');
}
export function writeReceiptDoc(root, name, md) {
  if (!/^\d{4}-\d{2}-\d{2}-[0-9a-zA-Z-]{4,40}$/.test(name)) refuse('RULE-0014', `영수증 이름 '${name}'`);
  return put('receipt', join(root || ROOT, 'workspace', 'receipts', name + '.md'), md);
}

// ⑥ 임시 산출물 (패치 초안·리팩터링 제안) — 저장소 밖 임시 폴더에만
export function writeDraft(file, obj) {
  return put('draft', resolve(file), JSON.stringify(obj, null, 2) + '\n');
}
// 초안 글 그대로 (JSONL 명세 등 — 저장소 밖에만. 규칙 한 번에 등록의 변이 명세)
export function writeDraftText(file, text) {
  return put('draft', resolve(file), String(text));
}

// ⑦ 수신함 받기 (curl, 프록시 설정을 따름) — 원본을 그대로 data/fetched/ 에. 해석·실행하지 않음
export function fetchToInbox(tasks, opt) {
  opt = Object.assign({ timeout: 20 }, opt || {});
  const out = [];
  for (const t of tasks) {
    if (t.present && !opt.refetch) { out.push({ task: t, ok: true, cached: true, file: t.present }); continue; }
    let res = null;
    for (const url of t.urls) {
      // curl 이 직접 쓰므로 put 을 지나지 않는다 — 같은 구역 검사를 여기서 받는다 (받기도 증거 구역 안에만)
      const ext = /\.fasta$/.test(url) ? '.fasta' : /\.txt$/.test(url) ? '.txt' : /fullTextXML$|\.xml$/.test(url) ? '.xml' : '.json', dest = zoned('evidence', t.file + ext), tmp = dest + '.part';
      mkdirSync(dirname(dest), { recursive: true });
      try {
        execFileSync('curl', ['-sS', '-f', '-L', '-m', String(opt.timeout), '-o', tmp, url], { stdio: ['ignore', 'ignore', 'pipe'] });
        renameSync(tmp, dest); log.push(dest); res = { task: t, ok: true, file: dest, url }; break;
      } catch (e) { try { unlinkSync(tmp); } catch (_) { /* 없음 */ } res = { task: t, ok: false, url, error: String(e.stderr || e.message).trim().split('\n').pop() }; }
    }
    out.push(res);
  }
  return out;
}

// ⑦′ POST 받기 (계정 원천 — BRENDA SOAP): 요청 본문(계정 정보 포함)은 curl 표준 입력으로만 넘겨 프로세스 인자·기록에 남기지 않는다.
//   받은 응답에 계정 정보가 되돌아오면(오류 문구 등) 저장 전에 지운다(redact). 기록(FETCH_LOG)에는 주소와 표지(label)만 — 본문은 적지 않는다.
//   task = { file(확장자 제외), url, body, headers: [..], ext, label, redact: [문자열] }
export function postToInbox(tasks, opt) {
  opt = Object.assign({ timeout: 30 }, opt || {});
  return tasks.map((t) => {
    if (t.present && !opt.refetch) return { task: t, ok: true, cached: true, file: t.present, url: t.label || t.url };
    const dest = zoned('evidence', t.file + (t.ext || '.xml')), tmp = dest + '.part';
    mkdirSync(dirname(dest), { recursive: true });
    const scrub = (x) => (t.redact || []).filter((r) => r && r.length >= 4).reduce((acc, r) => acc.split(r).join('[REDACTED]'), String(x));
    try {
      // -f 를 쓰지 않는다 — SOAP 은 오류를 HTTP 500 + 본문(faultstring)으로 돌려준다. 상태 코드는 -w 로 받는다
      const code = +execFileSync('curl', ['-sS', '-m', String(opt.timeout), ...(t.headers || []).flatMap((h) => ['-H', h]), '--data-binary', '@-', '-o', tmp, '-w', '%{http_code}', t.url], { input: t.body, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
      const text = scrub(readFileSync(tmp, 'utf8'));
      unlinkSync(tmp);
      if (!(code >= 200 && code < 300)) { const f = (text.match(/<faultstring[^>]*>([\s\S]*?)<\/faultstring>/) || [])[1]; return { task: t, ok: false, url: t.label || t.url, error: `HTTP ${code}${f ? ': ' + f.trim().slice(0, 200) : ''}` }; }
      put('evidence', dest, text);
      return { task: t, ok: true, file: dest, url: t.label || t.url };
    } catch (e) {
      try { unlinkSync(tmp); } catch (_) { /* 없음 */ }
      return { task: t, ok: false, url: t.label || t.url, error: scrub(String(e.stderr || e.message).trim().split('\n').pop()) };
    }
  });
}

// ⑧ 받기 기록 (build-plan 60 · outsourcing-and-mcp.md §6 ③): 받기마다 한 사건 — 도구가 쓰는 실행 기록이라 받은 쪽의 말 대신 증거가 된다.
//   data/fetched/<원천>/FETCH_LOG.jsonl, 추가만 하는 사슬 { seq, at, url, file, ok, bytes?, sha256?, error?, cached?, prev, root }, 첫 prev = sha256('fetchlog\n').
export const FETCH_LOG = 'FETCH_LOG.jsonl', FETCH_GENESIS = sha('fetchlog\n');
export function readFetchLog(dir) { const f = join(dir, FETCH_LOG); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : []; }
export function appendFetchLog(dir, results) {
  const events = readFetchLog(dir), f = join(dir, FETCH_LOG), at = new Date().toISOString(), out = [];
  let prev = events.length ? events[events.length - 1].root : FETCH_GENESIS;
  for (const r of results) {
    const file = r.file ? relative(ROOT, resolve(r.file)) : null;
    const body = { seq: events.length + out.length + 1, at, url: r.url || null, file, ok: !!r.ok, ...(r.ok && r.file && existsSync(r.file) ? { bytes: statSync(r.file).size, sha256: sha(readFileSync(r.file)) } : {}), ...(r.error ? { error: r.error } : {}), ...(r.cached ? { cached: true } : {}), prev };
    const ev = { ...body, root: sha(body.prev + '\n' + ATT.canon(body)) };
    out.push(ev); prev = ev.root;
  }
  put('evidence', f, (existsSync(f) ? readFileSync(f, 'utf8') : '') + out.map((e) => JSON.stringify(e)).join('\n') + '\n');
  return out;
}

// ⑨ 핸드오프 추가 (outsourcing-and-mcp.md §4.3): 수집가가 쓸 수 있는 유일한 자리. 후보 줄을 붙이기만 한다 — 고치거나 지우지 않는다.
// 전환 기록 (한 세션 = 한 모드): 검사 통과 뒤 번호(seq)를 붙여 끝에 한 줄 — 앞선 줄은 그대로 둔다
//   번호 (DEC-0092 · DEC-0093): rec.work = 일의 번호 → 서기가 그 번호의 다음 글자를 붙인다 ("21a" → "21b"). 새 번호의 첫 기록은 opened_by: DEC-…
//   (그 결정이 계획에 있는지는 시험이 실제 장부로 본다) · 완결은 close: true. 판정은 judicial/transition_audit.js (nextSeq · checkLedger)
const TA = require('../judicial/transition_audit.js');
export const TRANSITIONS = 'workspace/transitions.jsonl';
export function readTransitions(root) { const f = join(root || ROOT, TRANSITIONS); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; }
export function appendTransition(rec, root) {
  const v = TA.checkTransition(rec, root || ROOT);
  if (!v.ok) refuse(v.rules[0], `전환 기록 검사 실패 — ${v.errors.join(' · ')}`);
  const f = join(root || ROOT, TRANSITIONS), prev = readTransitions(root);
  const n = TA.nextSeq(prev, rec, null); // 결정이 계획에 있는지는 서기가 보지 않는다(재건 관리 구역을 읽지 않음, 읽기 점검 ②) — 시험이 실제 장부로 본다(tests/transitions.test.mjs)
  if (!n.ok) refuse(n.rules[0], `전환 기록 번호 — ${n.errors.join(' · ')}`);
  const out = { seq: n.seq, ...Object.fromEntries(TA.FIELDS.map((k) => [k, rec[k]])), ...Object.fromEntries(TA.OPTIONAL.filter((k) => k !== 'work' && rec[k] !== undefined).map((k) => [k, rec[k]])) }; // work 는 seq 에 담김
  const bad = TA.checkLedger([...prev, out]);
  if (bad.length) refuse('RULE-0513', `전환 기록 장부 — ${bad.map((b) => b.msg).join(' · ')}`);
  return put('transition', f, (existsSync(f) ? readFileSync(f, 'utf8') : '') + JSON.stringify(out) + '\n');
}
export function appendHandoff(name, lines) {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(String(name))) refuse('RULE-0019', `핸드오프 이름 '${name}' — 소문자·숫자·하이픈만`);
  if (!Array.isArray(lines) || !lines.length) refuse('RULE-0019', '붙일 후보 줄이 없음');
  const rows = lines.map((l, i) => { const o = typeof l === 'string' ? JSON.parse(l) : l; if (!o || typeof o !== 'object' || Array.isArray(o)) refuse('RULE-0019', `${i + 1}번째 후보가 JSON 객체가 아님`); return JSON.stringify(o); });
  const f = join(ROOT, 'workspace', 'handoff', `${name}.jsonl`);
  return put('handoff', f, (existsSync(f) ? readFileSync(f, 'utf8') : '') + rows.join('\n') + '\n');
}

// ⑩ 단일 작성자 잠금 (outsourcing-and-mcp.md §4.3 · RULE-0018): 저장소마다 작성자 하나 — MCP clerk 는 뜰 때, 다른 프로세스(dbtool …)는 권위 구역에 처음 쓸 때 잡는다.
//   잠금은 저장소 밖(운영체제 임시 폴더). 잡기는 원자적: 내 pid 를 담은 임시 파일을 잠금 이름으로 hard link — 이미 있으면 실패한다(확인과 쓰기 사이 틈 없음).
//   살아 있는 다른 작성자면 거부, 죽은 잠금은 치우고 한 번 더. 프로세스가 끝나면 푼다. 돌려준 함수로도 푼다.
export function writerLock(root = ROOT) {
  const f = join(tmpdir(), `biodb-clerk-${sha(resolve(root)).slice(0, 16)}.lock`);
  if (held && held.f === f) return held.release;
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };
  const mine = join(tmpdir(), `biodb-clerk-${process.pid}-${Date.now()}.pid`);
  put('draft', mine, String(process.pid)); // 저장소 밖 — draft 구역(저장소 밖만)
  try {
    for (let tries = 0; ; tries++) {
      try { linkSync(mine, f); break; } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        const pid = +readFileSync(f, 'utf8');
        if (pid && pid !== process.pid && alive(pid)) refuse('RULE-0018', `작성자가 이미 떠 있음 (pid ${pid}) — 저장소마다 작성자는 하나 (MCP clerk 또는 다른 dbtool 쓰기)`);
        if (tries) refuse('RULE-0018', '입출력기 잠금을 다른 작성자가 먼저 잡음');
        try { unlinkSync(f); } catch (e2) { /* 다른 쪽이 먼저 치움 */ }
      }
    }
  } finally { try { unlinkSync(mine); } catch (e) { /* 없음 */ } }
  const release = () => { try { if (+readFileSync(f, 'utf8') === process.pid) unlinkSync(f); } catch (e) { /* 이미 없음 */ } if (held && held.f === f) held = null; };
  held = { f, release };
  process.once('exit', release);
  return release;
}

export const writtenFiles = () => log.slice();
export { basename, existsSync };
