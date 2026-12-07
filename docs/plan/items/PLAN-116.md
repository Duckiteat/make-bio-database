# PLAN-116 — 거버넌스 — 권한 분리 · 독립 검증 대조 조사

> 생성물 — 원본 `rebuild/state/plans.jsonl` · `rebuild/state/plan-log.jsonl` 에서 (`node rebuild/status.mjs --write`). 손으로 고치지 않는다 — 바꾸려면 `node rebuild/plan.mjs apply`. 계획: [구현 계획 — 검증 · 저장 · 적분 엔진 (작업 단위 목록)](../build.md) · [순서](../ORDER.md)

- **계획 · 부**: build 116 · 9부 — 작업 조율 (여러 모드 세션을 잇는 상위 작업)
- **작업**: **거버넌스 — 권한 분리 · 독립 검증 대조 조사** (DEC-0073 뒤에 일어난 일 2026-11-22) — 사용자 제안서(원문 보존 docs/reports/2026-11-22-governance-architecture-proposal.md): 직무 분리 · 최소 권한 · IV&V · RBAC+ABAC · PDP/PEP · 상태 기계(Deny/Hold 구분) · 사건 기록 · 동시성(fencing token) · L0–L3 위험 단계 · 공통 원인 실패와 독립성 다섯 요소 · 최종 승인 보고서(승인 대상 커밋 동일성, 승인 뒤 변경이면 무효). 먼저 Phase 1 만: 이미 있는 구조(문지기 gate.mjs · 권한 장부 permissions.jsonl · judicial/approval.js · supervise_approval.js · 전환 기록 · 감독 장부 PLAN-099 · 100 · 병합 = 사람 DEC-0069 · PLAN-113 · 승인 증거 판정 PLAN-102 · Governor CI 겹 PLAN-114)와 제안 항목을 대응표로, 항목마다 A 기존 구조로 됨 · B 확장 · C 새 구성요소, 우회 가능한 실행 경로 목록. 중복 구현 금지. 산출물은 조사 보고서 하나(구현은 별도 승인 뒤). DEC-0066 메타 편중 경보를 순서에서 고려
- **자리**: docs/reports/ (조사 보고서) — 구현이 승인되면 rebuild/gate.mjs · judicial/ · rebuild/rules/permissions.jsonl
- **끝나는 조건**: 대응표(A · B · C) · 우회 경로 목록 · 사용자 결정(무엇을 언제 구현할지) — 2026-11-23 DEC-0074: 1 단계 보고서의 G2–G4(Deny/Hold 사유 표 · 검수 독립성 계산 · 승인 보고서 읽기 명령) 구현과 시험까지, PLAN-104 의 선행
- **상태**: ◐ 진행 2026-11-23

## 결과 (날짜별)

- `2026-11-23` 커밋 전 기록: 2026-11-23 1 단계 보고서 docs/reports/2026-11-23-plan-116-phase1-governance-mapping.md — 제안서 13 항목: A 7 · B 5 · C 1(Auditor, 만들지 않기를 권함). 비교(제안서 · 앞선 결정 DEC-0064–0070 · 구현): 틀은 앞선 결정이 나음(Supervisor 비작성 · 판정은 코드 · 상태와 승인은 계산), 빈칸은 제안서가 나음(Deny/Hold 사유 · 독립성 다섯 요소 · 승인 보고서 12 칸 · 우회 대본 시험). 이름 겹침: 제안서 L0–L3 ↔ 권한 등급 L0–L6 → R0–R3 로 바꾸고 자리 등급에서 계산 권고. 우회 경로 아홉 — 무거운 것: 훅 없는 커밋 · 선언 없음은 알리기만(main 보호는 사용자 설정 V3) · 세션 중 브랜치 바꾸기(이 세션 영수증 violation 1 건 · 다시 열기는 아무것도 바꾸지 않음 — 2026-11-22 보고 정정). 권고 G1–G8 · 사용자 결정 U1–U6 (보고서 §5 · §6) — G1–G5 는 PLAN-112 뒤 · PLAN-104 앞
- `2026-11-23` 커밋 전 기록: 2026-11-23 G2–G4 구현 (DEC-0077): G2 원인 태그 일곱 → 거부 deny(ENGINE_DEFECT · COMPILER_DEFECT · EXEC_FAILURE) · 보류 hold(FINDING · DATA_GAP · DOMAIN_CONFLICT · NUMERICAL) — rebuild/supervise.mjs CAUSE_KIND, 사건 형식 그대로 · G3 검수 독립성 다섯 요소 계산(judicial/supervise_approval.js independence — 정보 접근 · 판단 근거는 영수증 명령 글에서 추정) · G4 승인 보고서 node rebuild/supervise.mjs report <SUP-…> (제안서 §8 12 칸 · 최종 권고는 규칙 recommend · 승인 아님). SUP-0001 에 돌린 결과: r2 독립성 limited — 권한 요소 ✗(author 와 inspect 의 쓰기 자리가 attestations/** 에서 겹침 — 모드 표의 사실, 바꾸지 않음 · 사용자 결정 대기) · 정보 접근 ○ · 판단 근거 ○(작성 패치 PMID 11 모두 검수 영수증이 가리킴) · 최종 권고 hold. 남은 것: G1 위험 단계 이름 · G5 우회 대본 시험 · G6–G8
- `2026-11-23` 커밋 전 기록: 2026-11-23 G3 권한: author(augment apply 신원 도장 · trend 추세 도장)와 inspect(accept 승인 도장 · trend)가 attestations/** 를 함께 씀 — 메모리 시험으로 author 의 승인 도장 위조 · 도장 지우기가 탐지되지 않음을 확인. 사용자 결정 DEC-0078: 도장 종류로 나눔(author verified · trend / inspect accept · 승인 도장은 추가만) · trend 는 author 만. develop 커밋 bc9bfad — 판정 registryPolicy(RULE-0542) · CI 강제 · 독립성 권한 요소가 내용 정책을 봄(정책이 없으면 그대로 limited). L6(모드표 stamps · 문지기 · 권한 장부 PERM-0024 · 0025 · 자기 검사 시험)은 승인 묶음 workspace/PLAN-116-G3-bundle.* (git apply --check 통과 · 지문 28d566583c1e…) — 사용자 커밋 대기, 그 전까지 SUP-0001 r2 권한 요소 ✗ 그대로. G5: 시나리오 A–E 대조 보고서 docs/reports/2026-11-23-plan-116-g5-bypass-scenarios.md — 탐지되지 않던 셋을 고침(DEC-0079): 검수 뒤 작성 넘김 · 독립성 unknown 은 hold(RULE-0543) · 감독 장부 · 전환 기록 덧붙이기만(CI, RULE-0544) · 시험 tests/bypass_scenarios.test.mjs. SUP-0001 최종 권고 hold — 검수 뒤 r3 author. 미해결: E3(전환 기록에 상위 작업 칸 — 형식 변경) · D4(PLAN-104 미구현) · 문지기의 장부 덧붙이기만 검사(다음 묶음). 남은 것: G1 · G6–G8
- `2026-11-23` 커밋 전 기록: · 2026-11-23 G3 승인 묶음 적용됨(사용자 커밋 01f5856 — 원격 대조: 묶음과 바이트 동일 · 권한 장부 두 줄 · data · 도장 변경 0). 모드표 stamps 가 서서 CI · 문지기가 모드별 도장 종류를 판정. SUP-0001 r2 독립성 limited → full(권한 ○, 정보 접근 · 판단 근거는 여전히 추정). 최종 권고는 hold 그대로 — 검수 뒤 r3 author(RULE-0543) — SUP-0001 다시 검수 · 취소는 사용자 결정 대기
- `2026-11-23` 커밋 전 기록: · 2026-11-23 E3 고침(DEC-0081 — 사용자 (가)): 전환 기록에 선택 칸 sup(상위 작업 번호) · 감독 장부의 넘김 · 제안 입력이 가리킨 전환 기록의 sup 가 다른 상위 작업이면 거부(RULE-0545, 변이 caught) · sup 없는 옛 기록은 판정하지 않고 승인 보고서 절차 감사에 '연결 확인 못 함' · 옛 기록 그대로. 남은 것: D4(PLAN-104 미구현) · 문지기의 장부 덧붙이기만 검사(L6) · G1 · G6–G8
- `2026-11-23` 커밋 전 기록: · 2026-11-23 G5 승인 묶음 2 적용됨(사용자 커밋 749fa2d) — 감독 장부 · 전환 기록 덧붙이기만이 CI 와 문지기 두 겹에서 같은 판정으로. 남은 것: G1 위험 단계 이름 · G6–G8
- `2026-11-23` 커밋 전 기록: · 2 차 입력(DEC-0088): 사용자 제안서 '상호 권한 · 책임 및 독립 신뢰 경계 아키텍처' 원문 docs/reports/2026-11-23-mutual-authority-trust-architecture-proposal.md · 통합가 첫 검토 docs/reports/2026-11-23-mutual-authority-trust-architecture-review-notes.md. 결정: AI 전용 GitHub 신원 방향 · 보안 핵심 먼저 · Hard Veto 와 중재자 정의를 지킬 수 있게. 다음: develop 설계 검토(13 장 여덟 항목 + 오케스트레이션 등 미논의 항목) → 사용자 결정 → 구현
- `2026-11-23` 커밋 전 기록: · 2026-11-23 DEC-0089: git push ask → allow(가 — deny 묶음 + 손 편집, 적용 전) · 보안 핵심(사람 클릭에 기대지 않는 구조)을 먼저 빠르게
- `2026-11-23` 커밋 전 기록: · 2026-11-23 DEC-0090: AI 봇 계정 1(Write) — 절차 docs/reports/2026-11-23-ai-bot-identity-setup.md (사람이 GitHub · claude.ai 에서)
- `2026-11-23` 커밋 전 기록: · 2026-11-23 DEC-0089 묶음 1 적용 확인: 사용자 커밋 d064809(Duckiteat) — .claude/settings.json 이 묶음(5c9b9532)+손 편집과 바이트 동일 · 권한 장부 PERM-0012 allow · 장부 검사 오류 0 · 권한 · 승인 · 보호 기준 시험 20 통과 · data · attestations 변경 0. 이 세션 다음 작업 프로세스에서 mcp__github__enable_pr_auto_merge 가 도구 목록에서 빠짐(deny 동작). 남은 것: Allow auto-merge 끄기(사용자 GitHub) · 묶음 2(독립 판정) · 봇 계정(DEC-0090)
- `2026-11-23` 커밋 전 기록: · 2026-11-23 GitHub Allow auto-merge 꺼짐(사용자 확인) — N12 는 Claude 설정 deny · 서버 설정 두 겹. DEC-0089 묶음 2 적용 확인: 사용자 커밋 a71393d(Duckiteat, 한 번에 적용 스크립트 — 전체 시험 통과 때만 커밋) — modes.json · storage-map.json · guard-matrix 시험 · .github/workflows/trust.yml 이 묶음(9a18ecb7)과 바이트 동일 · 보호 기준 · 독립 판정 · 권한 시험 14 통과 · develop 은 새 L6 셋을 못 씀 · data · attestations · 설정 변경 0. 첫 적용 시도의 실패는 생성 순서(부록 뒤 관리 파일) 와 pull 막힘 — 묶음 문제 아님. 남은 것: 이 브랜치를 main 에 병합(사람) 뒤 main 규칙 필수 검사에 independent-judge · 봇 계정(DEC-0090)
- `2026-11-24` 커밋 전 기록: · 2026-11-24 DEC-0091: 거버넌스만 먼저 main 으로 — P1 커밋을 뺀 새 브랜치 claude/governance-trust-core · 주장 층 시험 재료를 tests/fixtures 로
- `2026-11-24` 커밋 전 기록: · 2026-11-24 21 번 일(DEC-0093 · DEC-0094, develop 세션 브랜치 ccr-9574a8fa-d9r28z): 승인 묶음 넷(적용 전 — 사람이 적용 · 병합, 순서 workspace/21-security-bundles-README.md) ① DEC-0092 전환 기록 번호 = 일 묶음(seq "21a" · opened_by · close · 장부 전체 검사) ② N11 문지기 fail-closed(오류 = 쓰는 도구 막힘 · 훅 명령 || exit 2 는 손 편집 — 승인 도구는 훅 변경을 받지 않음) ③ CODEOWNERS = Duckiteat 전부 ④ DEC-0094 ci-zone 선언 없음 = AI, 사람 서명(GitHub 검증 + 커미터 Duckiteat)만 예외 · 새 규칙 RULE-0550. 작업 사본에 넷 모두 → 전체 시험 564 통과. 승인 증거를 GitHub 사실로는 설계만 → PLAN-117. 찾은 것: 서기가 전환 기록의 sup 칸을 받고도 저장하지 않았음(묶음 ① 에서 고침)
- `2026-11-24` 커밋 전 기록: · 2026-11-24 점검(사용자 질문 셋) → DEC-0095: 묶음 5(훅을 끄는 자리 settings.local.json · .claude/hooks 는 어느 모드도 못 씀) · 운영 규칙 넷 · 보고서 docs/reports/2026-11-24-security-bundles-check.md. 1–5 번 적용 사본 전체 시험 565 통과
- `2026-11-24` 커밋 전 기록: · 2026-11-24 체계 지도 docs/reports/2026-11-24-governance-system-map.md(보고서 25+1 편 · 네 영역 × 두 겹) · 오케스트레이터 설계 연구 docs/reports/2026-11-24-orchestrator-parallel-architecture-design.md — 남은 보안 셋(N11 · ci-zone · CODEOWNERS)은 PLAN-118 로

## 걸어온 길

- `2026-11-22` 커밋 전 기록 계획에 들어옴 (☐ 대기) — 사용자 결정(세션 답 2026-11-22 — develop 세션 시작 건의사항, '등록 후 PLAN-115 먼저'): 거버넌스 아키텍처 제안서를 원문 보존하고 새 작업으로 등록. 이 세션은 PLAN-115 설계 보고서만 — 이 작업은 뒤 세션
- `2026-11-23` 커밋 전 기록 결과 처음 적힘 — 사용자 요청(세션 답 2026-11-23 '그거 PLAN-116 1 단계 보고서로 저장해 주고, 내가 말한것도 싹 비교해서 머가 나은지 생각해보자') — 1 단계(지금 권한 구조 조사) 보고서
- `2026-11-23` 커밋 전 기록 '끝나는 조건' 칸이 바뀜 — 사용자 결정(세션 답 2026-11-23 '나는 구조가 지금 내손을 덜타야 더빨리 빠르게 쌓인다고 보거든. 왜냐면 지금 데이터 싹 갈게생겼는데 이걸 그냥 둘순없으니따' · 선택 '권고 순서로')

  <details><summary>이전 · 이후</summary>

이전: 대응표(A · B · C) · 우회 경로 목록 · 사용자 결정(무엇을 언제 구현할지)

이후: 대응표(A · B · C) · 우회 경로 목록 · 사용자 결정(무엇을 언제 구현할지) — 2026-11-23 DEC-0074: 1 단계 보고서의 G2–G4(Deny/Hold 사유 표 · 검수 독립성 계산 · 승인 보고서 읽기 명령) 구현과 시험까지, PLAN-104 의 선행

</details>
- `2026-11-23` 커밋 전 기록 상태 ☐ → ◐ 2026-11-23 — PLAN-116 G2–G4 구현 (DEC-0077)
- `2026-11-23` 커밋 전 기록 결과 덧붙음 — PLAN-116 G2–G4 구현 (DEC-0077)
- `2026-11-23` 커밋 전 기록 결과 덧붙음 — PLAN-116 G3 권한 개선 · G5 우회 시나리오 (DEC-0078 · DEC-0079)
- `2026-11-23` 커밋 전 기록 결과 덧붙음 — G3 승인 묶음 적용 확인 (사용자 커밋 01f5856)
- `2026-11-23` 커밋 전 기록 결과 덧붙음 — PLAN-116 G5 E3 구현 (DEC-0081)
- `2026-11-23` 커밋 전 기록 결과 덧붙음 — G5 승인 묶음 적용 확인 (사용자 커밋 749fa2d)
- `2026-11-23` 커밋 전 기록 결과 덧붙음 — 사용자 제안서(상호 권한 · 독립 신뢰 경계)를 PLAN-116 의 2 차 입력으로 받고, 통합가 권고 Q1–Q4 를 사용자가 따르기로 함 ("ㄱㄱㄱ")
- `2026-11-23` 커밋 전 기록 결과 덧붙음 — 사용자 결정 — git push 확인 창을 지금 없애고(가), 사람이 버튼을 누르지 않아도 안전한 구조(보안 핵심)를 먼저 · 빠르게
- `2026-11-23` 커밋 전 기록 결과 덧붙음 — 사용자 결정 — AI 전용 GitHub 신원은 봇 계정 1 개(Write) · 절차 문서
- `2026-11-23` 커밋 전 기록 결과 덧붙음 — DEC-0089 묶음 1 적용 확인 — 사용자 커밋 d064809
- `2026-11-23` 커밋 전 기록 결과 덧붙음 — DEC-0089 묶음 2 적용 확인 — 사용자 커밋 a71393d · Allow auto-merge 꺼짐(사용자 확인)
- `2026-11-24` 커밋 전 기록 결과 덧붙음 — 사용자 결정 — PR #18 을 그대로 병합하지 않고 거버넌스만 따로(나), 막히면 주장 층 시험을 자체 재료로(나-2)
- `2026-11-24` 커밋 전 기록 결과 덧붙음 — 21 번 일(DEC-0093) develop 세션 결과 — 승인 묶음 넷, 적용 전
- `2026-11-24` 커밋 전 기록 결과 덧붙음 — 사용자 결정 — 보안 묶음 점검 결과에 '규정에 맞게 적어'
- `2026-11-24` 커밋 전 기록 결과 덧붙음 — 사용자 결정 DEC-0096(처음 DEC-0093 으로 적음) · DEC-0097 — main(PR #25)과 번호가 겹쳐 다시 매겨 적용

## 닿는 결정

- [DEC-0074](../decisions/DEC-0074.md) 2026-11-23 사람 손을 덜 타는 구조 먼저 — 주장 층(115) → 승인 보조(116 G2–G4) → 자동 배정(104) → D000051 주장 층 시범(112, 자동 순환) · author P1 손 고침은 시범으로 흡수
- [DEC-0077](../decisions/DEC-0077.md) 2026-11-23 PLAN-116 G2–G4 만 — Deny/Hold 사유 표 · 검수 독립성 계산 · 승인 보고서 읽기 명령 (모두 계산, 장부에 새 칸 없음)
- [DEC-0078](../decisions/DEC-0078.md) 2026-11-23 도장 등록부 — 모드마다 낼 수 있는 도장 종류(author: verified · trend / inspect: accept) · 승인 도장은 누구도 지우거나 바꾸지 못함 · trend --write 는 author 만
- [DEC-0079](../decisions/DEC-0079.md) 2026-11-23 G5 — 검수 뒤 바뀐 대상 · 검수 영수증 없음은 보류 · 감독 장부와 전환 기록은 CI 에서 덧붙이기만 (탐지되지 않던 우회 셋)
- [DEC-0081](../decisions/DEC-0081.md) 2026-11-23 전환 기록에 선택 칸 sup(상위 작업 번호) — DEC-0065 ② '전환 형식 불변' 을 이 한 칸만큼 고침 · 감독 장부 넘김이 다른 상위 작업의 전환 기록을 가리키면 거부
- [DEC-0082](../decisions/DEC-0082.md) 2026-11-23 main 병합 방법은 (가) 시범 뒤 한꺼번에 — 병합 자체의 사전 승인은 아님 · 승인 묶음 2 적용 · 검증 뒤 PLAN-104 · PLAN-112 에서 P1 원문 보존과 데이터 판정 승인을 가름
- [DEC-0083](../decisions/DEC-0083.md) 2026-11-23 inspect 의 셸 위조 길을 등록부 정책으로 닫음(새 승인 도장의 승인자는 integrator 만) · PLAN-106 재검토 보고서 원문만 가져옴 · F1 은 PLAN-105 · 옛 human 도장 6 은 U2 그대로
- [DEC-0084](../decisions/DEC-0084.md) 2026-11-23 RULE-0546 재검토의 남은 틈: (a) R4 로컬 재검증이 새 by: human 승인 도장 거부(옛 6 은 지문 고정) · (b) R2 · (d) R5 는 L6 묶음 · (c) R1 영수증 없는 커밋도 CI 가 등록부 정책만은 봄 · (e) 보고서 원문만 가져옴
- [DEC-0085](../decisions/DEC-0085.md) 2026-11-23 도장 등록부 공격 경로 매트릭스로 조사 · 1 단계 결과: 검사 자체 무력화(⑤)는 독립적으로 막히지 않음 → D1 main 보호(사용자 GitHub 설정) · D4 문지기 내용 지문(묶음에 합침) 먼저, D2 · D3 는 D1 뒤
- [DEC-0086](../decisions/DEC-0086.md) 2026-11-23 D2: CI 구역 점검을 기준(main)의 판정 코드로도 돌림 — 이 커밋의 코드와 둘 다 통과해야
- [DEC-0087](../decisions/DEC-0087.md) 2026-11-23 D3: 도장 등록부 · CI 구역 점검의 판정 코드 8 파일을 보호 파일(L6 · guard:gate · 사람만)로
- [DEC-0088](../decisions/DEC-0088.md) 2026-11-23 상호 권한 · 독립 신뢰 경계 제안서를 PLAN-116 2 차 입력(최종 정의 후보)으로 — AI 전용 GitHub 신원 · 보안 핵심 먼저 · Hard Veto 와 중재자 정의를 지킬 수 있게
- [DEC-0089](../decisions/DEC-0089.md) 2026-11-23 git push 확인 창을 지금 없앰(가) · 사람 클릭에 기대지 않는 안전 구조(보안 핵심)를 먼저 빠르게
- [DEC-0090](../decisions/DEC-0090.md) 2026-11-23 AI 전용 GitHub 신원 = 봇 계정 1 개(협업자 Write) — 모든 Claude 세션이 씀, 승인 · 병합 · 설정 · 규칙 우회는 사람 계정만
- [DEC-0091](../decisions/DEC-0091.md) 2026-11-24 main 병합은 거버넌스만 먼저 — P1 데이터 커밋(178c43a)을 뺀 새 브랜치 · 주장 층 시험은 자체 시험 재료로
- [DEC-0092](../decisions/DEC-0092.md) 2026-11-24 전환 기록 번호를 일 묶음 단위로 — 같은 일은 같은 번호 + 글자(20a · 20b …), 사람이 완결을 찍으면 다음 번호
- [DEC-0093](../decisions/DEC-0093.md) 2026-11-24 main #20 의 보안 묶음 순서 · DEC-0092 세부 — seq "21a" 문자열 · 새 번호는 opened_by: DEC-… · 이 일은 새 번호 21
- [DEC-0094](../decisions/DEC-0094.md) 2026-11-24 CI 구역 점검 — 선언(영수증) 없는 커밋은 AI 로 봄, 예외는 GitHub 이 검증한 사람 계정 서명뿐
- [DEC-0095](../decisions/DEC-0095.md) 2026-11-24 훅을 끄는 자리(.claude/settings.local.json · .claude/hooks/**)는 어느 모드도 못 쓴다 · 운영 규칙 넷(PR 은 봇이 연다 · 마지막 커밋은 봇 · Merge commit · Codespaces 에서만 고침)
- [DEC-0097](../decisions/DEC-0097.md) 2026-11-24 보안 셋 섞기 — fail-closed · CODEOWNERS 는 이 브랜치의 적용분(d600490), ci-zone 은 DEC-0094(사람 서명 커밋만 사람)로 다시, 묶음 5(훅을 끄는 자리)는 이 브랜치에 맞춰 다시
- [DEC-0103](../decisions/DEC-0103.md) 2026-12-07 AI 판정자는 좁히기만 — 보류 · 재작업 · 거부 권고만, 통과 · 승인은 코드와 사람
