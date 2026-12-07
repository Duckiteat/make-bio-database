// 성장 속도 기준선 시험 (PLAN-119) — rebuild/growth.mjs 의 순수 함수
//   ① measure: 실측 상수는 동역학 · 열역학 상수이면서 근거가 computed 가 아닌 것만 센다 (서열 길이 · 계산값은 아님)
//   ② weekly: 주마다 끝 상태는 본줄기(첫 부모) 커밋, 순증은 앞 주와의 차, 과학 커밋 = data/ · attestations/ 를 건드림
//   ③ weekly: 커밋 없는 주는 줄이 없고, 사용자 결정만 by: user 로 센다
import test from 'node:test';
import assert from 'node:assert/strict';
import { measure, weekly } from '../rebuild/growth.mjs';

test('① measure — 실측 상수만 센다', () => {
  const db = {
    terms: { a: 1, b: 2 }, senses: { a: 1 }, observations: [{}, {}], limitations: [{}], steps: {},
    values: [
      { property: 'kcat', evidence: { level: 'curated' } },
      { property: 'Km', evidence: { level: 'computed' } },
      { property: 'Km', evidence: { level: 'asserted' }, derivation: 'computed' },
      { property: 'sequence_length', evidence: { level: 'curated' } },
      { property: 'dG0', evidence: { level: 'asserted' } },
    ],
  };
  assert.deepEqual(measure(db, { stamps: [1, 2, 3] }), { T: 2, D: 1, O: 2, L: 1, steps: 0, constants: 2, stamps: 3 });
  assert.deepEqual(measure(null, null), { T: 0, D: 0, O: 0, L: 0, steps: 0, constants: 0, stamps: 0 });
});

test('② ③ weekly — 끝 상태 · 순증 · 과학 커밋 · 결정', () => {
  const S = { a: { T: 1, D: 0, O: 0, L: 0, steps: 0, constants: 0, stamps: 0 }, b: { T: 3, D: 2, O: 1, L: 0, steps: 0, constants: 1, stamps: 0 } };
  const commits = [
    { sha: 'a', date: '2026-11-02T00:00:00Z', files: ['data/db.json'] },
    { sha: 'x', date: '2026-11-16T00:00:00Z', files: ['rebuild/gate.mjs'] },
    { sha: 'b', date: '2026-11-17T00:00:00Z', files: ['attestations/registry.json'] },
  ];
  const tips = [commits[0], commits[2]];
  const decisions = [{ by: 'user', at: '2026-11-18' }, { by: 'ai', at: '2026-11-18' }];
  const rows = weekly(commits, decisions, (sha) => S[sha], tips, [{ date: '2026-11-17T00:00:00Z' }]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].delta.T, 1);
  assert.equal(rows[1].tip, 'b');
  assert.deepEqual([rows[1].delta.T, rows[1].delta.D, rows[1].delta.constants], [2, 2, 1]);
  assert.deepEqual([rows[1].science, rows[1].dev, rows[1].merges, rows[1].decisions], [1, 1, 1, 1]);
});
