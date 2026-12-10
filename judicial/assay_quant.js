// 사법부 — 측정법 정량 층: 표준곡선 · 검출 한계 · 정량 범위 · 농도와 그 불확도 (첫 판)
//
// 논리회로(judicial/assay_circuit.js)는 "이 신호를 낸 원인을 가를 수 있나" 까지다. 이 층은 그 신호를 숫자로 옮긴다:
//   신호 → 표준곡선(4 모수 로지스틱, 4PL)의 역 → 농도 ± 불확도, 그리고 그 농도를 말해도 되는 범위인지.
// 숫자가 무엇의 농도인지는 이 층이 정하지 않는다 — 주장 판정 엔진(judicial/claim_graph.js)이
//   경쟁 설명 · 추론 화살표와 함께 판정한다. 이 층의 결과는 그 엔진의 증거 · 기준 재료다.
//
// 모양 (영역 이름 · 합격 기준은 코드에 없다 — 명세가 가진다):
//   표준   [{ conc, values: [신호…] }]                     conc 0 은 바탕(공시험) 표준
//   바탕   [신호…]                                          검출 한계용 공시험 반복
//   기준   { recovery: [낮음, 높음], min_fraction, k? }      표준 역산 회수율 합격 구간 · 합격 비율 하한 · 검출 한계 배수(기본 3)
//   시료   { values: [신호…], sd? }                         반복이 하나면 sd(기기 오차)가 필요
//
// 곡선: y = d + (a − d) / (1 + (x/c)^b)  (a = 0 에서의 신호, d = 무한에서의 신호, c = 변곡점, b = 기울기).
//   맞춤은 Levenberg–Marquardt(수치 야코비안, c 는 로그로). 감소 곡선(경쟁형)도 같은 식.
// 불확도 (델타 방법, 두 갈래를 제곱합으로):
//   신호 갈래 = 시료 신호 sd ÷ 그 농도의 곡선 기울기 — 점근선 근처에서 커진다.
//   곡선 갈래 = 맞춤 모수 공분산 s²·(JᵀJ)⁻¹ 을 역산 농도의 모수 기울기로 옮김 — 표준이 적거나 흩어질수록, 표준이 없는 곳일수록 커진다.
//   두 갈래는 독립으로 본다(시료와 표준의 반복 오차가 서로 다름). 판 위치 · 매트릭스 효과는 아직 없음(한계).
// 외삽 금지: 합격한 표준의 최저 · 최고 농도 밖은 숫자를 내지 않고 '정량 범위 밖' 으로 판정한다.
// 쓰기 · 엔진 실행 없음. 입력만 읽는 순수 함수.
'use strict';

function fail(msg) { throw new Error(`assay_quant: ${msg}`); }
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const sdOf = (xs) => { if (xs.length < 2) return null; const m = mean(xs); return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)); };
const finite = (x) => typeof x === 'number' && Number.isFinite(x);

// 4PL
function f4(p, x) { return p.d + (p.a - p.d) / (1 + Math.pow(Math.max(x, 0) / p.c, p.b)); }
function inv4(p, y) {
  const lo = Math.min(p.a, p.d), hi = Math.max(p.a, p.d);
  if (!(y > lo && y < hi)) return null; // 점근선 밖 — 역이 없음
  return p.c * Math.pow((p.a - p.d) / (y - p.d) - 1, 1 / p.b);
}
function slope4(p, x) { const h = Math.max(x * 1e-6, 1e-12); return (f4(p, x + h) - f4(p, x - h)) / (2 * h); }

// 작은 선형계 풀기 (가우스 소거, 부분 피벗)
function solve(A, v) {
  const n = v.length, M = A.map((r, i) => [...r, v[i]]);
  for (let i = 0; i < n; i++) {
    let k = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[k][i])) k = j;
    if (Math.abs(M[k][i]) < 1e-300) return null;
    [M[i], M[k]] = [M[k], M[i]];
    for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; for (let l = i; l <= n; l++) M[j][l] -= f * M[i][l]; }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}

// 표준곡선 맞춤 — 모든 반복 점을 같은 무게로
function fitCurve(standards) {
  if (!Array.isArray(standards) || standards.length < 5) fail('표준은 다섯 농도 이상 (4 모수 + 1)');
  const pts = [];
  for (const s of standards) {
    if (!finite(s.conc) || s.conc < 0 || !Array.isArray(s.values) || !s.values.length || !s.values.every(finite)) fail(`표준 ${JSON.stringify(s.conc)}: conc ≥ 0 과 수치 values 필요`);
    for (const y of s.values) pts.push([s.conc, y]);
  }
  const pos = standards.filter((s) => s.conc > 0).map((s) => s.conc).sort((x, y) => x - y);
  if (pos.length < 4) fail('0 보다 큰 표준 농도가 넷 이상 필요');
  const byConc = [...standards].sort((x, y) => x.conc - y.conc).map((s) => mean(s.values));
  // 처음값: 양 끝 표준의 평균 신호 · 가운데 농도 · 기울기 1
  let q = [byConc[0], 0, Math.log(pos[Math.floor(pos.length / 2)]), byConc[byConc.length - 1]]; // [a, log b, log c, d]
  const P = (v) => ({ a: v[0], b: Math.exp(v[1]), c: Math.exp(v[2]), d: v[3] });
  const sse = (v) => pts.reduce((s, [x, y]) => s + (y - f4(P(v), x)) ** 2, 0);
  let cur = sse(q), lam = 1e-3, iters = 0;
  for (; iters < 500; iters++) {
    const J = pts.map(([x]) => q.map((_, k) => { const h = 1e-6 * Math.max(1, Math.abs(q[k])); const u = q.slice(), w = q.slice(); u[k] += h; w[k] -= h; return (f4(P(u), x) - f4(P(w), x)) / (2 * h); }));
    const r = pts.map(([x, y]) => y - f4(P(q), x));
    const JtJ = q.map((_, i) => q.map((_, j) => J.reduce((s, row) => s + row[i] * row[j], 0)));
    const Jtr = q.map((_, i) => J.reduce((s, row, n) => s + row[i] * r[n], 0));
    let stepped = false;
    for (let tries = 0; tries < 20 && !stepped; tries++) {
      const A = JtJ.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lam) + 1e-12 : v)));
      const dq = solve(A, Jtr);
      if (!dq) { lam *= 10; continue; }
      const nq = q.map((v, k) => v + dq[k]), ns = sse(nq);
      if (Number.isFinite(ns) && ns < cur) { const gain = cur - ns; q = nq; cur = ns; lam = Math.max(lam / 10, 1e-12); stepped = true; if (gain < 1e-14 * (1 + cur)) iters = 1e9; }
      else lam *= 10;
    }
    if (!stepped) break;
  }
  const p = P(q), n = pts.length, s2 = cur / Math.max(n - 4, 1);
  const ybar = mean(pts.map(([, y]) => y)), sst = pts.reduce((s, [, y]) => s + (y - ybar) ** 2, 0);
  // 모수 공분산 (맞춘 자리에서, 변환 모수 [a, log b, log c, d] 공간) — 특이하면 null(곡선 갈래를 낼 수 없음)
  const J = pts.map(([x]) => q.map((_, k) => { const h = 1e-6 * Math.max(1, Math.abs(q[k])); const u = q.slice(), w = q.slice(); u[k] += h; w[k] -= h; return (f4(P(u), x) - f4(P(w), x)) / (2 * h); }));
  const JtJ = q.map((_, i) => q.map((_, j) => J.reduce((s, row) => s + row[i] * row[j], 0)));
  const inv = q.map((_, k) => solve(JtJ, q.map((_, i) => (i === k ? 1 : 0))));
  const cov = inv.every(Boolean) ? inv.map((col) => col.map((v) => v * s2)) : null;
  const se = cov ? { a: Math.sqrt(cov[0][0]), b: p.b * Math.sqrt(cov[1][1]), c: p.c * Math.sqrt(cov[2][2]), d: Math.sqrt(cov[3][3]) } : null;
  return { params: p, q, cov, se, sse: cur, residual_sd: Math.sqrt(s2), r2: sst > 0 ? 1 - cur / sst : null, points: n };
}

// 곡선 + 바탕 + 기준 → 정량 가능한 범위
function calibrate({ standards, blanks, acceptance }) {
  if (!acceptance || !Array.isArray(acceptance.recovery) || acceptance.recovery.length !== 2 || !finite(acceptance.min_fraction)) fail('기준(acceptance)에 recovery [낮음, 높음] 과 min_fraction 필요 — 합격 기준은 명세가 정한다');
  const [rlo, rhi] = acceptance.recovery, k = finite(acceptance.k) ? acceptance.k : 3;
  const fit = fitCurve(standards), p = fit.params;
  const checks = standards.filter((s) => s.conc > 0).sort((x, y) => x.conc - y.conc).map((s) => {
    const back = inv4(p, mean(s.values));
    const recovery = back === null ? null : back / s.conc;
    return { conc: s.conc, back, recovery, pass: recovery !== null && recovery >= rlo && recovery <= rhi };
  });
  const passed = checks.filter((c) => c.pass), fraction = passed.length / checks.length;
  const out = { fit, checks, fraction, curve_ok: fraction >= acceptance.min_fraction && passed.length >= 2 };
  if (!out.curve_ok) { out.why = `합격한 표준 ${passed.length}/${checks.length} (${(fraction * 100).toFixed(0)}%) — 기준 ${acceptance.min_fraction * 100}% 미만: 곡선을 쓰지 않는다`; return out; }
  out.lloq = passed[0].conc; out.uloq = passed[passed.length - 1].conc;
  // 검출 한계: 바탕 평균 + k·sd 의 신호(증가 곡선이면 위로, 감소 곡선이면 아래로) → 농도
  const b = Array.isArray(blanks) && blanks.length >= 2 && blanks.every(finite) ? blanks : null;
  if (!b) fail('검출 한계에는 바탕 반복(blanks) 둘 이상이 필요');
  const dir = Math.sign(p.d - p.a) || 1, bsd = sdOf(b);
  out.blank = { mean: mean(b), sd: bsd };
  out.lod_signal = mean(b) + dir * k * bsd;
  out.lod = inv4(p, out.lod_signal);
  out.direction = dir > 0 ? 'increasing' : 'decreasing';
  return out;
}

// 시료 하나 → 농도 판정
function quantify(cal, sample) {
  if (!sample || !Array.isArray(sample.values) || !sample.values.length || !sample.values.every(finite)) fail('시료 values 필요');
  if (!cal.curve_ok) return { verdict: 'curve_failed', why: cal.why };
  const y = mean(sample.values), rep = sdOf(sample.values);
  const sd = rep !== null ? rep : (finite(sample.sd) ? sample.sd : null);
  if (sd === null) return { verdict: 'no_instrument_error', why: '반복이 하나뿐이고 기기 오차(sd)가 없음 — 농도의 불확도를 낼 수 없다' };
  const p = cal.fit.params, dir = cal.direction === 'increasing' ? 1 : -1;
  const base = { signal: y, signal_sd: sd };
  if ((y - cal.lod_signal) * dir <= 0) return Object.assign(base, { verdict: 'below_lod', why: `신호가 검출 한계 신호(${round(cal.lod_signal)}) 안 — 검출되지 않음` });
  const x = inv4(p, y);
  if (x === null) return Object.assign(base, { verdict: 'above_uloq', why: '신호가 곡선의 점근선을 넘음 — 역산 불가, 희석해서 다시' });
  const g = Math.abs(slope4(p, x)), sdSignal = g > 0 ? sd / g : Infinity;
  const sdCurve = curveSd(cal.fit, y);
  const xsd = sdCurve === null ? sdSignal : Math.sqrt(sdSignal ** 2 + sdCurve ** 2);
  Object.assign(base, { conc: x, conc_sd: xsd, conc_sd_signal: sdSignal, conc_sd_curve: sdCurve, cv: xsd / x });
  if (x < cal.lloq) return Object.assign(base, { verdict: 'below_lloq', why: `검출은 되었으나 최저 합격 표준(${cal.lloq}) 아래 — 숫자로 보고하지 않음` });
  if (x > cal.uloq) return Object.assign(base, { verdict: 'above_uloq', why: `최고 합격 표준(${cal.uloq}) 위 — 외삽하지 않음, 희석해서 다시` });
  const parts = sdCurve === null ? '신호 갈래만 — 곡선 공분산 없음' : `신호 ${round(sdSignal)} · 곡선 ${round(sdCurve)}`;
  return Object.assign(base, { verdict: 'quantified', why: `농도 ${round(x)} ± ${round(xsd)} (${parts})` });
}

// 곡선 갈래 — 고정한 신호 y 에서 역산 농도를 변환 모수로 미분해 공분산을 옮긴다 (sqrt(gᵀ Σ g))
function curveSd(fit, y) {
  if (!fit.cov) return null;
  const P = (v) => ({ a: v[0], b: Math.exp(v[1]), c: Math.exp(v[2]), d: v[3] });
  const g = fit.q.map((_, k) => {
    const h = 1e-6 * Math.max(1, Math.abs(fit.q[k])), u = fit.q.slice(), w = fit.q.slice(); u[k] += h; w[k] -= h;
    const xu = inv4(P(u), y), xw = inv4(P(w), y);
    return xu === null || xw === null ? NaN : (xu - xw) / (2 * h);
  });
  if (!g.every(Number.isFinite)) return null;
  const v = g.reduce((s, gi, i) => s + gi * g.reduce((t, gj, j) => t + fit.cov[i][j] * gj, 0), 0);
  return Math.sqrt(Math.max(v, 0));
}

// 문서 계산 규칙 — 계산만. 기준 충족(합격 구간)과 주장 판정은 따로 (claim_graph.criterion · judge)
//   평균 · 기준값이 0 에 가깝거나 부적절하면 비율을 내지 않는다(null + why)
function cv(values) {
  if (!Array.isArray(values) || values.length < 2 || !values.every(finite)) return { value: null, why: '반복 둘 이상 필요' };
  const m = mean(values);
  if (!(Math.abs(m) > 0)) return { value: null, why: '평균이 0 — 비율을 쓰지 않음' };
  return { value: (sdOf(values) / m) * 100, unit: '%' };
}
function relativeBias(measured, reference) {
  if (!finite(measured) || !finite(reference) || !(reference > 0)) return { value: null, why: '기준값이 양수가 아님 — 상대 편향을 쓰지 않음' };
  return { value: ((measured - reference) / reference) * 100, unit: '%' };
}
function spikeRecovery(after, before, added) {
  if (![after, before, added].every(finite) || !(added > 0)) return { value: null, why: '첨가 농도가 양수가 아님 — 회수율을 쓰지 않음' };
  return { value: ((after - before) / added) * 100, unit: '%' };
}
function dilutionCorrected(measured, factor) {
  if (!finite(measured) || !finite(factor) || !(factor >= 1)) return { value: null, why: '희석 배율은 1 이상' };
  return { value: measured * factor };
}

const round = (x) => (finite(x) ? Number(x.toPrecision(4)) : x);

module.exports = { f4, inv4, fitCurve, calibrate, quantify, cv, relativeBias, spikeRecovery, dilutionCorrected };
