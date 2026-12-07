#!/usr/bin/env node
// 성장 속도 기준선 (PLAN-119 · DEC-0096 0 단계) — 지금 데이터베이스가 주마다 얼마나 커지나. 읽기만 (git 기록 · 계획 장부).
//   node rebuild/growth.mjs [--json]
// 재는 것 (주마다 — ISO 주, 그 주 마지막 커밋의 상태 · 그 주의 커밋):
//   과학 축 — 정의(T 용어 · D 뜻) · 관찰(O) · 실측 상수(값 중 동역학 · 열역학 상수이고 근거가 computed 가 아닌 것) · 검증 도장 · 한계(L)
//   사람 손 — 사용자 결정(계획 장부 by: user) · 병합 커밋
//   커밋 비율 — 과학 커밋(data/ 를 건드림) 대 개발체계 커밋(나머지) (DEC-0066 지표 분리)
// 같은 계산을 PLAN-133(자율 ② 성장 지표)에서 다시 돌려 오케스트레이터 효과와 비교한다 — 함수는 순수(measure · weekly)이고 git 읽기는 snapshot 만.
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CONSTANTS = new Set(['kcat', 'Km', 'Kd', 'Ki', 'k_on', 'k_off', 'kon', 'koff', 'Vmax', 'dG0', 'rate_constant', 'half_life', 'EC50', 'IC50', 'Keq']);
const git = (...a) => { try { return execFileSync('git', ['-c', 'core.quotepath=false', ...a], { cwd: ROOT, encoding: 'utf8', maxBuffer: 512 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
const size = (x) => (Array.isArray(x) ? x.length : x && typeof x === 'object' ? Object.keys(x).length : 0);
const list = (x) => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : []);

// db 한 판 → 과학 축 숫자 (순수)
export function measure(db, registry) {
  const vals = list(db && db.values);
  const measured = vals.filter((v) => v && CONSTANTS.has(v.property) && !(v.evidence && v.evidence.level === 'computed') && v.derivation !== 'computed');
  return {
    T: size(db && db.terms), D: size(db && db.senses), O: size(db && db.observations), L: size(db && db.limitations), steps: size(db && db.steps),
    constants: measured.length, stamps: size(registry && registry.stamps),
  };
}
const isoWeek = (d) => { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y = t.getUTCFullYear(); const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7); return `${y}-W${String(w).padStart(2, '0')}`; };

// 모든 커밋(병합 아닌 것 — 과학 · 개발을 셈) + 병합 커밋 + 첫 부모 사슬(그 주의 끝 상태) + 결정 → 주마다 묶음 (순수 — 상태는 snap(sha) 로 받음)
export function weekly(commits, decisions, snap, tips = commits, merges = []) {
  const weeks = new Map(), tipOf = new Map(), mOf = new Map();
  for (const c of commits) { const w = isoWeek(new Date(c.date)); (weeks.get(w) || weeks.set(w, []).get(w)).push(c); }
  for (const c of tips) { const w = isoWeek(new Date(c.date)); tipOf.set(w, c); if (!weeks.has(w)) weeks.set(w, []); }
  for (const c of merges) { const w = isoWeek(new Date(c.date)); mOf.set(w, (mOf.get(w) || 0) + 1); }
  const rows = []; let prev = null, lastTip = null;
  for (const [w, cs] of [...weeks].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const last = tipOf.get(w) || lastTip; if (!last) continue; lastTip = last; const now = snap(last.sha);
    const sci = cs.filter((c) => c.files.some((f) => f.startsWith('data/') || f.startsWith('attestations/'))).length;
    const dec = decisions.filter((d) => d.by === 'user' && isoWeek(new Date(d.at)) === w).length;
    const delta = Object.fromEntries(Object.keys(now).map((k) => [k, prev ? now[k] - prev[k] : now[k]]));
    rows.push({ week: w, tip: last.sha.slice(0, 7), commits: cs.length, science: sci, dev: cs.length - sci, merges: mOf.get(w) || 0, decisions: dec, state: now, delta });
    prev = now;
  }
  return rows;
}

const parse = (log) => (log || '').split('@@').filter(Boolean).map((block) => {
  const [head, ...files] = block.split('\n').filter(Boolean);
  const [shaPar, date] = head.split('|'); const [sha, ...par] = shaPar.trim().split(' ');
  return { sha, date, parents: par.filter(Boolean).length, files };
});
function collect() {
  const F = '--format=@@%H %P|%cI';
  const commits = parse(git('log', '--reverse', '--no-merges', '--name-only', F)); // 과학 · 개발 셈 — 병합으로 들어온 가지의 커밋까지
  const merges = parse(git('log', '--reverse', '--merges', F));
  const tips = parse(git('log', '--first-parent', '--reverse', F)); // 그 주의 끝 상태 — 본줄기
  const plans = existsSync(join(ROOT, 'rebuild/state/plans.jsonl')) ? readFileSync(join(ROOT, 'rebuild/state/plans.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
  const decisions = plans.filter((r) => r.kind === 'decision' && r.at);
  const cache = new Map();
  const snap = (sha) => {
    if (cache.has(sha)) return cache.get(sha);
    const read = (p) => { const t = git('show', `${sha}:${p}`); try { return t ? JSON.parse(t) : null; } catch { return null; } };
    const m = measure(read('data/db.json'), read('attestations/registry.json'));
    cache.set(sha, m); return m;
  };
  return { commits, decisions, snap, tips, merges };
}

export function render(rows) {
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  const first = rows[0], last = rows[rows.length - 1];
  const weeks = rows.length, per = (k) => (weeks ? ((last.state[k] - (first.state[k] - first.delta[k])) / weeks).toFixed(1) : '0');
  const L = [
    '| 주 | 커밋 (과학 · 개발) | 병합 · 사용자 결정 | T · D 순증 | O 순증 | 실측 상수 순증 | 도장 순증 | L 순증 | 끝 상태 (T · D · O · 상수 · 도장 · L) |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.week} | ${r.commits} (${r.science} · ${r.dev}) | ${r.merges} · ${r.decisions} | ${r.delta.T} · ${r.delta.D} | ${r.delta.O} | ${r.delta.constants} | ${r.delta.stamps} | ${r.delta.L} | ${r.state.T} · ${r.state.D} · ${r.state.O} · ${r.state.constants} · ${r.state.stamps} · ${r.state.L} |`),
    '',
    `주 ${weeks} · 커밋 ${sum('commits')} (과학 ${sum('science')} · 개발 ${sum('dev')} — 과학 비율 ${sum('commits') ? Math.round((100 * sum('science')) / sum('commits')) : 0}%) · 병합 ${sum('merges')} · 사용자 결정 ${sum('decisions')}`,
    `주당 평균 순증 — T ${per('T')} · D ${per('D')} · O ${per('O')} · 실측 상수 ${per('constants')} · 도장 ${per('stamps')} · L ${per('L')}`,
  ];
  // 처음 한 번 가져온 주(가장 크게 는 주)를 빼면 — 한 번의 가져오기가 평균을 덮지 않게
  const big = rows.reduce((m, r, i) => (r.delta.D + r.delta.T > rows[m].delta.D + rows[m].delta.T ? i : m), 0), after = rows.slice(big + 1);
  if (after.length) { const n = after.length, d = (k) => (after.reduce((s, r) => s + r.delta[k], 0) / n).toFixed(1); L.push(`가져온 주(${rows[big].week}) 뒤 ${n} 주의 주당 순증 — T ${d('T')} · D ${d('D')} · O ${d('O')} · 실측 상수 ${d('constants')} · 도장 ${d('stamps')} · L ${d('L')} · 과학 커밋 ${(after.reduce((s, r) => s + r.science, 0) / n).toFixed(1)} · 개발 커밋 ${(after.reduce((s, r) => s + r.dev, 0) / n).toFixed(1)}`); }
  return L.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { commits, decisions, snap, tips, merges } = collect();
  const rows = weekly(commits, decisions, snap, tips, merges);
  console.log(process.argv.includes('--json') ? JSON.stringify(rows, null, 1) : render(rows));
}
