# PLAN-136 — studyboard 경로 지도 겹쳐 보기

> 생성물 — 원본 `rebuild/state/plans.jsonl` · `rebuild/state/plan-log.jsonl` 에서 (`node rebuild/status.mjs --write`). 손으로 고치지 않는다 — 바꾸려면 `node rebuild/plan.mjs apply`. 계획: [구현 계획 — 검증 · 저장 · 적분 엔진 (작업 단위 목록)](../build.md) · [순서](../ORDER.md)

- **계획 · 부**: build 136 · 7부 — 구조 재편 (가정·판정·측정법을 1급으로)
- **작업**: studyboard 경로 지도 겹쳐 보기 — 공부 카드의 관계 · 작동 단계를 길로 삼아 db 의 빈칸(연결 · 기전 단계 · 실측 상수 · 정의)을 고른다
- **자리**: `rebuild/routes.mjs`(읽기만) · `tests/routes.test.mjs` · 입력 studyboard `views/routes.json`(그 저장소의 생성물)
- **끝나는 조건**: 이름 대조(모호하면 고르지 않음) · 빈칸 넷 · 근거 바탕 순서(literature → lecture → model) · 경로를 근거로 옮기지 않음 · 시험 — 다음: 빈칸을 author 세션의 할 일로 넘기는 형식(전환 기록 또는 수집 과제)
- **상태**: ☑ 완료 2026-12-07

## 결과 (날짜별)

- `2026-12-07` 커밋 전 기록: 2026-12-07 rebuild/routes.mjs + 시험 2 · studyboard 쪽 views/routes.json(studyboard 커밋 40f2aa7 — 카드 109 · 관계 278 · 작동 기전 40 · 단계 150, 관계 근거 바탕 literature 73 · lecture 165 · model 30). 첫 겹침: 맞음 6 · 없음 103 — 빈칸 ① 1 · ② 1(텔로머레이스) · ③ 3(ATP · 뉴클레오타이드 · 펩타이드) · ④ 정의 후보 103 (DEC-0105)

## 걸어온 길

- `2026-12-07` 커밋 전 기록 계획에 들어옴 (☑ 완료) — 사용자 결정 DEC-0105 — studyboard 공부 카드의 경로를 기전 연결의 바탕(길)으로
- `2026-12-07` 커밋 전 기록 결과 처음 적힘 — 사용자 결정 DEC-0105 — studyboard 공부 카드의 경로를 기전 연결의 바탕(길)으로

## 닿는 결정

- [DEC-0105](../decisions/DEC-0105.md) 2026-12-07 studyboard 경로 지도를 기전 연결의 길로 — 근거가 아니라 할 일 목록, db 에는 그대로 author → inspect → 도장
- [DEC-0106](../decisions/DEC-0106.md) 2026-12-07 PLAN-120 재검토 뒤 — 과학 먼저/나란히 · H-4 통합 run · H-11 고친 판만 v1 입력 · done_checks 는 실행 세션 밖에서
