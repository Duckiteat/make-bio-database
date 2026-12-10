# 명령 · 판정 · 시험

> 생성물 — `node rebuild/status.mjs --write`(응답이 끝날 때 훅이 돌림). 손으로 고치지 않는다. 읽기 점검용이며 다른 코드가 읽지 않는다.

## dbtool 명령 (머리 주석에 적혔나)

| 명령 | 머리 주석 |
|---|---|
| `status` | 적힘 |
| `validate` | 적힘 |
| `merge` | 적힘 |
| `report` | 적힘 |
| `map` | 적힘 |
| `audit` | 적힘 |
| `vocab` | 적힘 |
| `context` | 적힘 |
| `mechanism` | 적힘 |
| `limitations` | 적힘 |
| `pattern` | 적힘 |
| `textbook` | 적힘 |
| `resolution` | 적힘 |
| `audit-run` | 적힘 |
| `simulate` | 적힘 |
| `augment` | 적힘 |
| `grade` | 적힘 |
| `origin` | **빠짐** |
| `assume` | **빠짐** |
| `dictionary` | **빠짐** |
| `assay` | **빠짐** |
| `register` | **빠짐** |
| `qualgraph` | **빠짐** |
| `claims` | **빠짐** |
| `retraction` | **빠짐** |
| `evidence` | **빠짐** |
| `verify-collection` | **빠짐** |
| `verify-run` | **빠짐** |
| `log` | **빠짐** |
| `attest` | 적힘 |
| `accept` | **빠짐** |
| `trend` | 적힘 |
| `compare` | 적힘 |
| `fate` | 적힘 |
| `observe` | 적힘 |
| `prompt` | 적힘 |
| `transition` | 적힘 |

## MCP 도구

| 서버 | 수 | 도구 |
|---|---|---|
| `mcp/clerk.mjs` | 10 | put_handoff · validate_patch · merge · augment_apply · register · assume_add · dictionary_add · accept · attest · write_derived |
| `mcp/fetch.mjs` | 7 | resolve_access · fetch_abstract · fetch_fulltext · resolve_doi · search_literature · uniprot_kinetics · brenda_kinetics |
| `mcp/query.mjs` | 12 | summary · map · context · mechanism · pattern · limitations · origin · assume_uses · qualgraph · retraction · inbox · verify_collection |
| `mcp/run.mjs` | 3 | run_fate · run_ensemble · run_rate |

## 판정 거부 자리 (E( — 규칙 번호 없이 문장만)

| 파일 | 자리 |
|---|---|
| `judicial/assumption_audit.js` | 22 |
| `judicial/contract.js` | 9 |
| `judicial/judicial.js` | 508 |
| `judicial/transition_audit.js` | 8 |

## 시험

| 파일 | 시험 |
|---|---|
| `tests/acceptance.test.mjs` | 10 |
| `tests/affected.test.mjs` | 3 |
| `tests/approval.test.mjs` | 14 |
| `tests/assay_circuit.test.mjs` | 14 |
| `tests/assay_quant.test.mjs` | 11 |
| `tests/assays.test.mjs` | 4 |
| `tests/assumptions.test.mjs` | 8 |
| `tests/authority.test.mjs` | 5 |
| `tests/bundle.test.mjs` | 5 |
| `tests/bypass_scenarios.test.mjs` | 5 |
| `tests/changes-draft.test.mjs` | 3 |
| `tests/ci_zone.test.mjs` | 5 |
| `tests/claim_graph.test.mjs` | 19 |
| `tests/claims.test.mjs` | 9 |
| `tests/clock.test.mjs` | 7 |
| `tests/collection_audit.test.mjs` | 13 |
| `tests/conservation.test.mjs` | 3 |
| `tests/consistency.test.mjs` | 4 |
| `tests/detmath.test.mjs` | 4 |
| `tests/dictionary.test.mjs` | 8 |
| `tests/dictionary_seal.test.mjs` | 4 |
| `tests/dose_slope.test.mjs` | 6 |
| `tests/enforcement_gaps.test.mjs` | 26 |
| `tests/engine_gap.test.mjs` | 6 |
| `tests/engine_reference.test.mjs` | 6 |
| `tests/gap_schema.test.mjs` | 3 |
| `tests/gate.test.mjs` | 10 |
| `tests/governance.test.mjs` | 24 |
| `tests/guard-matrix.test.mjs` | 4 |
| `tests/judicial_time.test.mjs` | 8 |
| `tests/kinetics_search.test.mjs` | 4 |
| `tests/mcp.test.mjs` | 12 |
| `tests/mcp_config.test.mjs` | 2 |
| `tests/mcp_run.test.mjs` | 5 |
| `tests/merge-check.test.mjs` | 7 |
| `tests/mhc.test.mjs` | 11 |
| `tests/observations.test.mjs` | 13 |
| `tests/permissions.test.mjs` | 2 |
| `tests/perturb.test.mjs` | 4 |
| `tests/plan-import-sources.test.mjs` | 2 |
| `tests/probe.test.mjs` | 10 |
| `tests/propensity.test.mjs` | 4 |
| `tests/protocol.test.mjs` | 3 |
| `tests/qual_compare.test.mjs` | 7 |
| `tests/qual_graph.test.mjs` | 8 |
| `tests/qualitative.test.mjs` | 9 |
| `tests/real_records.test.mjs` | 2 |
| `tests/rebuild.test.mjs` | 27 |
| `tests/registry_policy.test.mjs` | 7 |
| `tests/rejections.test.mjs` | 3 |
| `tests/reliability_criteria.test.mjs` | 12 |
| `tests/retraction_propagation.test.mjs` | 4 |
| `tests/rules.test.mjs` | 125 |
| `tests/runbook.test.mjs` | 5 |
| `tests/rust_engine.test.mjs` | 8 |
| `tests/stats.test.mjs` | 7 |
| `tests/stochastic.test.mjs` | 7 |
| `tests/stoichiometry.test.mjs` | 4 |
| `tests/substrate_axis.test.mjs` | 5 |
| `tests/supervise.test.mjs` | 8 |
| `tests/supervise_approval.test.mjs` | 7 |
| `tests/supervise_report.test.mjs` | 6 |
| `tests/telomere.test.mjs` | 7 |
| `tests/transitions.test.mjs` | 5 |
| `tests/trust_check.test.mjs` | 9 |
| `tests/values.test.mjs` | 4 |

거부 말뭉치: 28
