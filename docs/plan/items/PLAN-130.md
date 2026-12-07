# PLAN-130 — 병렬 ③ 장애 주입 시험

> 생성물 — 원본 `rebuild/state/plans.jsonl` · `rebuild/state/plan-log.jsonl` 에서 (`node rebuild/status.mjs --write`). 손으로 고치지 않는다 — 바꾸려면 `node rebuild/plan.mjs apply`. 계획: [구현 계획 — 검증 · 저장 · 적분 엔진 (작업 단위 목록)](../build.md) · [순서](../ORDER.md)

- **계획 · 부**: build 130 · 11부 — 자율 오케스트레이션 (주제 → 분해 → 실행 → 통합 → 검증, 사람은 주제 · 결정 · 승락)
- **작업**: 병렬 ③ 장애 주입 시험 — Supervisor 강제 종료 · 실행 사라짐 · 고아 커밋 · 임차 끝남 · 늦은 귀환 · 중복 배정 · 선행 변경
- **자리**: `tests/` 장애 시나리오 묶음
- **끝나는 조건**: 모든 경우에 중복 실행 0 · 잃은 산출 0 · 잘못된 completed 0 · 재시작 Supervisor 가 장부 + 세션 + 브랜치만으로 같은 배정을 냄 · (DEC-0102 P4) 애매한 자리를 만난 실행 세션이 추측으로 handoff 하지 않고 block(hold) 하는지 장애 시나리오 한 줄
- **상태**: ☐ 대기

## 결과 (날짜별)

- 결과 기록 없음

## 걸어온 길

- `2026-11-24` 커밋 전 기록 계획에 들어옴 (☐ 대기) — 사용자 결정 DEC-0096(처음 DEC-0093 으로 적음) · DEC-0097 — main(PR #25)과 번호가 겹쳐 다시 매겨 적용
- `2026-12-07` 커밋 전 기록 '끝나는 조건' 칸이 바뀜 — ECC(MIT, daduteria/pakuri) loop-design-check 기준 Supervisor 설계 점검(2026-12-07) — 사용자 결정 DEC-0102

  <details><summary>이전 · 이후</summary>

이전: 모든 경우에 중복 실행 0 · 잃은 산출 0 · 잘못된 completed 0 · 재시작 Supervisor 가 장부 + 세션 + 브랜치만으로 같은 배정을 냄

이후: 모든 경우에 중복 실행 0 · 잃은 산출 0 · 잘못된 completed 0 · 재시작 Supervisor 가 장부 + 세션 + 브랜치만으로 같은 배정을 냄 · (DEC-0102 P4) 애매한 자리를 만난 실행 세션이 추측으로 handoff 하지 않고 block(hold) 하는지 장애 시나리오 한 줄

</details>

## 닿는 결정

- [DEC-0096](../decisions/DEC-0096.md) 2026-11-24 오케스트레이터 순서 — MVP(최종 형식으로 · 있는 것 최대한) → 범위 넓히기 → 병렬 → 자율(사람은 주제 · 결정 · 확인 · 승락만)
- [DEC-0102](../decisions/DEC-0102.md) 2026-12-07 Supervisor 루프 빈틈 넷을 계획에 — P4 애매하면 hold · P1 기계 판정 목표 검사 · P2+P3 원인·진척 멈춤 규칙
